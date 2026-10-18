const mongoose = require('mongoose');
const Resolution = require('../models/Resolution');
const Assignment = require('../models/Assignment');
const Incident = require('../models/Incident');
const IncidentAudit = require('../models/IncidentAudit');
const Report = require('../models/Report');
const aiService = require('./aiService');
const {
  notifyResolutionVerified,
  notifyResolutionRejected
} = require('./notificationService');


/**
 * Helper to run an operation inside a MongoDB transaction when supported,
 * falling back to a compensating execution pattern for standalone MongoDB instances.
 * @param {Function} transactionalFn - async (session) => result
 * @param {Function} fallbackFn - async () => result
 * @returns {Promise<any>}
 */
const executeWithTransactionOrFallback = async (transactionalFn, fallbackFn) => {
  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await transactionalFn(session);
    });
    return result;
  } catch (error) {
    if (typeof fallbackFn === 'function') {
      return await fallbackFn();
    }
    throw error;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
};

/**
 * Retrieves resolutions requiring human supervisor verification with pagination and filters.
 * Allowed: supervisor, authority, admin
 * @param {Object} filterParams - { department, priority }
 * @param {Object} pagination - { page, limit }
 * @returns {Promise<Object>} { resolutions, total, page, pages }
 */
const getPendingResolutions = async (filterParams = {}, pagination = {}) => {
  const query = {
    verificationStatus: 'pending_supervisor'
  };

  const page = Math.max(1, parseInt(pagination.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(pagination.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [resolutions, total] = await Promise.all([
    Resolution.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate({
        path: 'incidentId',
        select: 'referenceId title category priority status location.address location.coordinates assignedDepartment confirmedAt createdAt'
      })
      .populate({
        path: 'assignmentId',
        select: 'assignmentReferenceId department instructions priority scheduledDate dueDate acceptedAt startedAt completedAt'
      })
      .populate({
        path: 'submittedBy',
        select: 'name email role'
      })
      .lean(),
    Resolution.countDocuments(query)
  ]);

  // Optional in-memory filtering for joined fields if specified
  let filteredResolutions = resolutions;
  if (filterParams.department) {
    filteredResolutions = filteredResolutions.filter(
      (r) => r.assignmentId && r.assignmentId.department && r.assignmentId.department.toLowerCase() === filterParams.department.toLowerCase()
    );
  }
  if (filterParams.priority) {
    filteredResolutions = filteredResolutions.filter(
      (r) => r.incidentId && r.incidentId.priority && r.incidentId.priority.toLowerCase() === filterParams.priority.toLowerCase()
    );
  }

  return {
    resolutions: filteredResolutions,
    total: filterParams.department || filterParams.priority ? filteredResolutions.length : total,
    page,
    pages: Math.ceil((filterParams.department || filterParams.priority ? filteredResolutions.length : total) / limit) || 1
  };
};

/**
 * Retrieves a single resolution by ID with authorization and contextual data.
 * Allowed: supervisor, authority, admin, submitting field_worker
 * @param {string} resolutionId
 * @param {Object} user - Authenticated user
 * @returns {Promise<Object>} { resolution, incident, assignment, auditTrail }
 */
const getResolutionById = async (resolutionId, user) => {
  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const resolution = await Resolution.findById(resolutionId)
    .populate({
      path: 'incidentId',
      select: 'referenceId title category priority status location.address location.coordinates assignedDepartment confirmedAt resolvedAt createdAt'
    })
    .populate({
      path: 'assignmentId',
      select: 'assignmentReferenceId department instructions priority scheduledDate dueDate acceptedAt startedAt completedAt status'
    })
    .populate('submittedBy', 'name email role')
    .populate('verifiedBy', 'name email role')
    .lean();

  if (!resolution) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  // RBAC: Field workers can only view resolutions they submitted
  if (user.role === 'field_worker') {
    const submitterId = resolution.submittedBy ? resolution.submittedBy._id.toString() : null;
    if (submitterId !== (user._id || user.id).toString()) {
      const err = new Error('Access denied. You can only view resolutions submitted by you.');
      err.statusCode = 403;
      throw err;
    }
  }

  // RBAC: Citizens can only view resolutions for incidents linked to their own reports
  if (user.role === 'citizen') {
    const hasLinkedReport = await Report.exists({
      userId: user._id || user.id,
      incidentId: resolution.incidentId._id || resolution.incidentId
    });
    if (!hasLinkedReport) {
      const err = new Error('Access denied. You do not own a report linked to this resolution.');
      err.statusCode = 403;
      throw err;
    }
  }

  // Fetch relevant incident audit trail
  const auditTrail = await IncidentAudit.find({ incidentId: resolution.incidentId._id })
    .sort({ timestamp: -1 })
    .populate('actorId', 'name email role')
    .lean();

  return {
    resolution,
    incident: resolution.incidentId,
    assignment: resolution.assignmentId,
    auditTrail
  };
};

/**
 * Verifies a resolution and atomically marks the Incident as resolved.
 * Allowed: supervisor, authority, admin
 * @param {string} resolutionId
 * @param {Object} data - { verificationNotes }
 * @param {Object} user - Authenticated supervisor / authority / admin user
 * @returns {Promise<Object>} { resolution, incident }
 */
const verifyResolution = async (resolutionId, data = {}, user) => {
  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const { verificationNotes } = data;
  if (verificationNotes && typeof verificationNotes === 'string' && verificationNotes.trim().length > 2000) {
    const err = new Error('Verification notes cannot exceed 2000 characters');
    err.statusCode = 400;
    throw err;
  }

  // Pre-validate resolution, incident state, and assignment association
  const existingRes = await Resolution.findById(resolutionId);
  if (!existingRes) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  if (existingRes.verificationStatus !== 'pending_supervisor') {
    const err = new Error(`Resolution is not pending supervisor verification (current status: '${existingRes.verificationStatus}')`);
    err.statusCode = 409;
    throw err;
  }

  const existingIncident = await Incident.findById(existingRes.incidentId);
  if (!existingIncident) {
    const err = new Error(`Associated incident not found with ID: ${existingRes.incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  if (existingIncident.status === 'rejected') {
    const err = new Error("Cannot verify resolution for an incident with incompatible status 'rejected'");
    err.statusCode = 409;
    throw err;
  }

  const existingAssignment = await Assignment.findOne({
    _id: existingRes.assignmentId,
    incidentId: existingRes.incidentId
  });

  if (!existingAssignment) {
    const err = new Error('Associated assignment does not belong to the referenced incident');
    err.statusCode = 409;
    throw err;
  }

  const userIdStr = (user._id || user.id || '').toString();

  if (user && user.isActive === false) {
    const err = new Error('Access denied. Account is inactive.');
    err.statusCode = 403;
    throw err;
  }

  // Anti-self-verification: Workers cannot verify their own repairs
  const submitterIdStr = (existingRes.submittedBy?._id || existingRes.submittedBy || '').toString();
  const assignedWorkerIdStr = (existingAssignment.assignedWorkerId?._id || existingAssignment.assignedWorkerId || '').toString();
  const isSubmitter = Boolean(submitterIdStr && submitterIdStr === userIdStr);
  const isAssignedWorker = Boolean(assignedWorkerIdStr && assignedWorkerIdStr === userIdStr);

  if (isSubmitter || isAssignedWorker) {
    const err = new Error('Access denied. Workers cannot verify their own repairs. A different supervisor or administrator must verify this resolution.');
    err.statusCode = 403;
    throw err;
  }

  const verifiedAt = new Date();
  const notes = verificationNotes && typeof verificationNotes === 'string' ? verificationNotes.trim() : null;

  const transactionalWork = async (session) => {
    // Atomic conditional update on pending_supervisor to prevent concurrency race conditions
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'pending_supervisor'
      },
      {
        $set: {
          verificationStatus: 'verified',
          verifiedBy: user._id || user.id,
          verifiedAt,
          verificationNotes: notes
        }
      },
      { returnDocument: 'after', session }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already processed by another request');
      err.statusCode = 409;
      throw err;
    }

    const updatedIncident = await Incident.findOneAndUpdate(
      {
        _id: updatedResolution.incidentId,
        status: { $ne: 'rejected' }
      },
      {
        $set: {
          status: 'resolved',
          resolvedAt: verifiedAt
        }
      },
      { returnDocument: 'after', session }
    );

    if (!updatedIncident) {
      const err = new Error("Cannot verify resolution for an incident with incompatible status 'rejected'");
      err.statusCode = 409;
      throw err;
    }

    await IncidentAudit.create(
      [
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'resolution_verified',
          beforeState: {
            verificationStatus: 'pending_supervisor',
            incidentStatus: 'in_progress'
          },
          afterState: {
            resolutionId: updatedResolution._id,
            verificationStatus: 'verified',
            verifiedAt,
            verificationNotes: notes
          },
          reason: notes || 'Resolution verified by municipal supervisor'
        },
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'incident_resolved',
          beforeState: {
            status: 'in_progress'
          },
          afterState: {
            status: 'resolved',
            resolvedAt: verifiedAt
          },
          reason: 'Incident resolved following verified field resolution'
        }
      ],
      { session }
    );

    return {
      resolution: updatedResolution,
      incident: updatedIncident
    };
  };

  const fallbackWork = async () => {
    // Atomic conditional update on pending_supervisor
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'pending_supervisor'
      },
      {
        $set: {
          verificationStatus: 'verified',
          verifiedBy: user._id || user.id,
          verifiedAt,
          verificationNotes: notes
        }
      },
      { returnDocument: 'after' }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already processed by another request');
      err.statusCode = 409;
      throw err;
    }

    try {
      const updatedIncident = await Incident.findOneAndUpdate(
        {
          _id: updatedResolution.incidentId,
          status: { $ne: 'rejected' }
        },
        {
          $set: {
            status: 'resolved',
            resolvedAt: verifiedAt
          }
        },
        { returnDocument: 'after' }
      );

      if (!updatedIncident) {
        const err = new Error("Cannot verify resolution for an incident with incompatible status 'rejected'");
        err.statusCode = 409;
        throw err;
      }

      await IncidentAudit.create([
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'resolution_verified',
          beforeState: {
            verificationStatus: 'pending_supervisor',
            incidentStatus: 'in_progress'
          },
          afterState: {
            resolutionId: updatedResolution._id,
            verificationStatus: 'verified',
            verifiedAt,
            verificationNotes: notes
          },
          reason: notes || 'Resolution verified by municipal supervisor'
        },
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'incident_resolved',
          beforeState: {
            status: 'in_progress'
          },
          afterState: {
            status: 'resolved',
            resolvedAt: verifiedAt
          },
          reason: 'Incident resolved following verified field resolution'
        }
      ]);

      return {
        resolution: updatedResolution,
        incident: updatedIncident
      };
    } catch (err) {
      // Compensate / Rollback
      await Resolution.findByIdAndUpdate(resolutionId, {
        $set: {
          verificationStatus: 'pending_supervisor',
          verifiedBy: null,
          verifiedAt: null,
          verificationNotes: null
        }
      }).catch(() => {});

      if (err.statusCode !== 409) {
        await Incident.findByIdAndUpdate(updatedResolution.incidentId, {
          $set: {
            status: 'in_progress',
            resolvedAt: null
          }
        }).catch(() => {});
      }

      throw err;
    }
  };

  const result = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notifications to assigned worker and affected citizens (non-blocking)
  try {
    await notifyResolutionVerified({
      resolution: result.resolution,
      incident: result.incident,
      actor: user
    });
  } catch (err) {
    console.error('[NotificationService] Resolution verified notification failed:', err.message);
  }

  return result;
};

/**
 * Rejects a resolution and dispatches assignment back to field worker for rework.
 * Allowed: supervisor, authority, admin
 * @param {string} resolutionId
 * @param {Object} data - { reason }
 * @param {Object} user - Authenticated supervisor / authority / admin user
 * @returns {Promise<Object>} { resolution, assignment }
 */
const rejectResolution = async (resolutionId, data = {}, user) => {
  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const { reason } = data;
  if (!reason || typeof reason !== 'string' || !reason.trim()) {
    const err = new Error('Rejection reason is required');
    err.statusCode = 400;
    throw err;
  }

  if (reason.trim().length < 10) {
    const err = new Error('Rejection reason must be at least 10 characters long');
    err.statusCode = 400;
    throw err;
  }

  if (reason.trim().length > 2000) {
    const err = new Error('Rejection reason cannot exceed 2000 characters');
    err.statusCode = 400;
    throw err;
  }

  // Pre-validate resolution, incident state, and assignment association
  const existingRes = await Resolution.findById(resolutionId);
  if (!existingRes) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  if (existingRes.verificationStatus !== 'pending_supervisor') {
    const err = new Error(`Resolution is not pending supervisor verification (current status: '${existingRes.verificationStatus}')`);
    err.statusCode = 409;
    throw err;
  }

  const existingIncident = await Incident.findById(existingRes.incidentId);
  if (!existingIncident) {
    const err = new Error(`Associated incident not found with ID: ${existingRes.incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  if (existingIncident.status === 'rejected') {
    const err = new Error('Cannot reject resolution for a rejected incident');
    err.statusCode = 409;
    throw err;
  }

  const existingAssignment = await Assignment.findOne({
    _id: existingRes.assignmentId,
    incidentId: existingRes.incidentId
  });

  if (!existingAssignment) {
    const err = new Error('Associated assignment does not belong to the referenced incident');
    err.statusCode = 409;
    throw err;
  }

  const userIdStr = (user._id || user.id || '').toString();

  if (user && user.isActive === false) {
    const err = new Error('Access denied. Account is inactive.');
    err.statusCode = 403;
    throw err;
  }

  // Anti-self-decision: Workers cannot review or reject their own repairs
  const submitterIdStr = (existingRes.submittedBy?._id || existingRes.submittedBy || '').toString();
  const assignedWorkerIdStr = (existingAssignment.assignedWorkerId?._id || existingAssignment.assignedWorkerId || '').toString();
  const isSubmitter = Boolean(submitterIdStr && submitterIdStr === userIdStr);
  const isAssignedWorker = Boolean(assignedWorkerIdStr && assignedWorkerIdStr === userIdStr);

  if (isSubmitter || isAssignedWorker) {
    const err = new Error('Access denied. Workers cannot review or reject their own repairs. A different supervisor or administrator must review this resolution.');
    err.statusCode = 403;
    throw err;
  }

  const rejectedAt = new Date();
  const rejectionReason = reason.trim();

  const submissionToArchive = {
    cycle: existingRes.currentCycle || 1,
    summary: existingRes.currentSubmission?.summary || existingRes.summary || '',
    beforeImages: existingRes.currentSubmission?.beforeImages || existingRes.beforeImages || [],
    afterImages: existingRes.currentSubmission?.afterImages || existingRes.afterImages || [],
    aiVerificationAssistance: existingRes.currentSubmission?.aiVerificationAssistance || existingRes.aiVerificationAssistance || {},
    submittedAt: existingRes.currentSubmission?.submittedAt || existingRes.createdAt || rejectedAt,
    supervisorDecision: 'rejected_by_supervisor',
    rejectionReason,
    reviewedBy: user._id || user.id,
    reviewedAt: rejectedAt
  };

  const transactionalWork = async (session) => {
    // Atomic conditional update on pending_supervisor to prevent concurrency race conditions
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'pending_supervisor'
      },
      {
        $set: {
          verificationStatus: 'rejected_by_supervisor',
          verifiedBy: user._id || user.id,
          verifiedAt: rejectedAt,
          verificationNotes: rejectionReason
        },
        $push: {
          submissionHistory: submissionToArchive
        }
      },
      { returnDocument: 'after', session }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already processed by another request');
      err.statusCode = 409;
      throw err;
    }

    const updatedAssignment = await Assignment.findByIdAndUpdate(
      updatedResolution.assignmentId,
      {
        $set: {
          status: 'rework_required',
          'evidenceDraft.beforeImages': [],
          'evidenceDraft.afterImages': []
        }
      },
      { returnDocument: 'after', session }
    );

    await IncidentAudit.create(
      [
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'resolution_rejected',
          beforeState: {
            resolutionId: updatedResolution._id,
            verificationStatus: 'pending_supervisor',
            assignmentStatus: 'work_completed'
          },
          afterState: {
            resolutionId: updatedResolution._id,
            verificationStatus: 'rejected_by_supervisor',
            assignmentStatus: 'rework_required',
            reworkReason: rejectionReason
          },
          reason: `Resolution rejected by supervisor: ${rejectionReason}`
        }
      ],
      { session }
    );

    return {
      resolution: updatedResolution,
      assignment: updatedAssignment
    };
  };

  const fallbackWork = async () => {
    // Atomic conditional update on pending_supervisor
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'pending_supervisor'
      },
      {
        $set: {
          verificationStatus: 'rejected_by_supervisor',
          verifiedBy: user._id || user.id,
          verifiedAt: rejectedAt,
          verificationNotes: rejectionReason
        },
        $push: {
          submissionHistory: submissionToArchive
        }
      },
      { returnDocument: 'after' }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already processed by another request');
      err.statusCode = 409;
      throw err;
    }

    try {
      const updatedAssignment = await Assignment.findByIdAndUpdate(
        updatedResolution.assignmentId,
        {
          $set: {
            status: 'rework_required',
            'evidenceDraft.beforeImages': [],
            'evidenceDraft.afterImages': []
          }
        },
        { returnDocument: 'after' }
      );

      await IncidentAudit.create({
        incidentId: updatedResolution.incidentId,
        actorId: user._id || user.id,
        actorRole: user.role,
        action: 'resolution_rejected',
        beforeState: {
          resolutionId: updatedResolution._id,
          verificationStatus: 'pending_supervisor',
          assignmentStatus: 'work_completed'
        },
        afterState: {
          resolutionId: updatedResolution._id,
          verificationStatus: 'rejected_by_supervisor',
          assignmentStatus: 'rework_required',
          reworkReason: rejectionReason
        },
        reason: `Resolution rejected by supervisor: ${rejectionReason}`
      });

      return {
        resolution: updatedResolution,
        assignment: updatedAssignment
      };
    } catch (err) {
      // Compensate / Rollback
      await Resolution.findByIdAndUpdate(resolutionId, {
        $set: {
          verificationStatus: 'pending_supervisor',
          verifiedBy: null,
          verifiedAt: null,
          verificationNotes: null
        },
        $pop: {
          submissionHistory: 1
        }
      }).catch(() => {});

      await Assignment.findByIdAndUpdate(updatedResolution.assignmentId, {
        $set: {
          status: 'work_completed'
        }
      }).catch(() => {});

      throw err;
    }
  };

  const result = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notification to assigned worker with supervisor's rework reason (non-blocking)
  try {
    await notifyResolutionRejected({
      resolution: result.resolution,
      assignment: result.assignment,
      reason: rejectionReason,
      actor: user
    });
  } catch (err) {
    console.error('[NotificationService] Resolution rejected notification failed:', err.message);
  }

  return result;
};

/**
 * Runs multimodal Vision AI perception to comparatively assess Before and After resolution evidence.
 * Allowed: supervisor, authority, admin
 * @param {string} resolutionId
 * @param {Object} user - Authenticated supervisor / authority / admin user
 * @returns {Promise<Object>} { resolution, aiVerificationAssistance, isDegraded }
 */
const analyzeResolutionVision = async (resolutionId, user) => {
  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const resolution = await Resolution.findById(resolutionId);
  if (!resolution) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  if (resolution.verificationStatus !== 'pending_supervisor') {
    const err = new Error(`Cannot run Vision analysis for resolution with status '${resolution.verificationStatus}'. Must be 'pending_supervisor'.`);
    err.statusCode = 409;
    throw err;
  }

  const incident = await Incident.findById(resolution.incidentId);
  if (!incident) {
    const err = new Error(`Associated incident not found with ID: ${resolution.incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  let visionAnalysis;
  try {
    visionAnalysis = await aiService.compareResolutionEvidence(resolution, incident);
  } catch (visionError) {
    // Graceful degradation: Mark failed/degraded without blocking supervisor workflow
    const degradedAnalysis = {
      status: visionError.statusCode === 504 ? 'failed' : 'degraded',
      summary: null,
      detectedIssue: null,
      detectedFix: null,
      isPlausibleFix: null,
      confidence: 0.0,
      quality: {
        usability: 'DEGRADED',
        isBlurry: false,
        isLowLight: false,
        isObstructed: false,
        qualityNotes: 'Vision analysis unavailable or timed out'
      },
      relevance: 'AMBIGUOUS',
      contradictionDetected: false,
      contradictionReason: null,
      uncertaintyNotes: visionError.message,
      model: 'fallback-degraded',
      promptVersion: 'm4c5-resolution-v1',
      analyzedAt: new Date(),
      errorMessage: visionError.message
    };

    resolution.aiVerificationAssistance = degradedAnalysis;
    if (resolution.currentSubmission) {
      resolution.currentSubmission.aiVerificationAssistance = degradedAnalysis;
    }
    await resolution.save();

    return {
      resolution,
      aiVerificationAssistance: degradedAnalysis,
      isDegraded: true
    };
  }

  const structuredAnalysis = {
    status: visionAnalysis.status || 'completed',
    summary: visionAnalysis.summary,
    detectedIssue: visionAnalysis.detected_issue !== undefined ? visionAnalysis.detected_issue : (visionAnalysis.detectedIssue || null),
    detectedFix: visionAnalysis.detected_fix !== undefined ? visionAnalysis.detected_fix : (visionAnalysis.detectedFix || null),
    isPlausibleFix: visionAnalysis.is_plausible_fix !== undefined ? visionAnalysis.is_plausible_fix : (visionAnalysis.isPlausibleFix !== undefined ? visionAnalysis.isPlausibleFix : null),
    confidence: visionAnalysis.confidence !== undefined ? visionAnalysis.confidence : 0,
    quality: {
      usability: visionAnalysis.quality?.usability || 'USABLE',
      isBlurry: Boolean(visionAnalysis.quality?.is_blurry !== undefined ? visionAnalysis.quality?.is_blurry : visionAnalysis.quality?.isBlurry),
      isLowLight: Boolean(visionAnalysis.quality?.is_low_light !== undefined ? visionAnalysis.quality?.is_low_light : visionAnalysis.quality?.isLowLight),
      isObstructed: Boolean(visionAnalysis.quality?.is_obstructed !== undefined ? visionAnalysis.quality?.is_obstructed : visionAnalysis.quality?.isObstructed),
      qualityNotes: visionAnalysis.quality?.quality_notes !== undefined ? visionAnalysis.quality?.quality_notes : (visionAnalysis.quality?.qualityNotes || null)
    },
    relevance: visionAnalysis.relevance || 'RELEVANT',
    contradictionDetected: Boolean(visionAnalysis.contradiction_detected !== undefined ? visionAnalysis.contradiction_detected : visionAnalysis.contradictionDetected),
    contradictionReason: visionAnalysis.contradiction_reason !== undefined ? visionAnalysis.contradiction_reason : (visionAnalysis.contradictionReason || null),
    uncertaintyNotes: visionAnalysis.uncertainty_notes !== undefined ? visionAnalysis.uncertainty_notes : (visionAnalysis.uncertaintyNotes || null),
    model: visionAnalysis.model || 'llava:7b',
    promptVersion: visionAnalysis.prompt_version || visionAnalysis.promptVersion || 'm4c5-resolution-v1',
    analyzedAt: visionAnalysis.analyzed_at ? new Date(visionAnalysis.analyzed_at) : (visionAnalysis.analyzedAt ? new Date(visionAnalysis.analyzedAt) : new Date()),
    errorMessage: null
  };

  resolution.aiVerificationAssistance = structuredAnalysis;
  if (resolution.currentSubmission) {
    resolution.currentSubmission.aiVerificationAssistance = structuredAnalysis;
  }

  await resolution.save();

  await IncidentAudit.create({
    incidentId: resolution.incidentId,
    actorId: user._id || user.id,
    actorRole: user.role,
    action: 'resolution_analysis_completed',
    beforeState: { resolutionId: resolution._id },
    afterState: {
      isPlausibleFix: structuredAnalysis.isPlausibleFix,
      confidence: structuredAnalysis.confidence
    },
    reason: `Vision AI advisory assessment completed with confidence ${structuredAnalysis.confidence}`
  }).catch(() => {});

  return {
    resolution,
    aiVerificationAssistance: structuredAnalysis,
    isDegraded: false
  };
};

/**
 * Retrieves the current/active resolution for a given report.
 * Allowed: citizen report owner, supervisor, authority, admin
 * @param {string} reportId
 * @param {Object} user - Authenticated user
 * @returns {Promise<Object>} { resolution, incident }
 */
const getResolutionForReport = async (reportId, user) => {
  if (!reportId || !mongoose.Types.ObjectId.isValid(reportId)) {
    const err = new Error('Invalid report ID format');
    err.statusCode = 400;
    throw err;
  }

  const report = await Report.findById(reportId);
  if (!report) {
    const err = new Error(`Report not found with ID: ${reportId}`);
    err.statusCode = 404;
    throw err;
  }

  // Authorization: citizen must own the report, staff can access
  if (user.role === 'citizen') {
    const ownerId = report.userId ? report.userId.toString() : null;
    if (ownerId !== (user._id || user.id).toString()) {
      const err = new Error('Access denied. You do not have permission to view resolutions for this report.');
      err.statusCode = 403;
      throw err;
    }
  }

  if (!report.incidentId) {
    return {
      resolution: null,
      incident: null,
      message: 'Report is not linked to any municipal incident'
    };
  }

  const incident = await Incident.findById(report.incidentId)
    .select('referenceId title category status priority location assignedDepartment resolvedAt createdAt')
    .lean();

  if (!incident) {
    return {
      resolution: null,
      incident: null,
      message: 'Linked incident not found'
    };
  }

  // Find the latest resolution for this incident
  const resolution = await Resolution.findOne({ incidentId: report.incidentId })
    .sort({ createdAt: -1 })
    .populate('submittedBy', 'name email role')
    .populate('verifiedBy', 'name email role')
    .lean();

  return {
    resolution: resolution || null,
    incident
  };
};

/**
 * Confirms a verified resolution and officially marks it as closed.
 * Allowed: citizen who owns a report linked to the incident
 * @param {string} resolutionId
 * @param {Object} data - { feedbackRating, comments }
 * @param {Object} user - Authenticated citizen user
 * @returns {Promise<Object>} { resolution, incident }
 */
const confirmResolution = async (resolutionId, data = {}, user) => {
  if (!user || user.role !== 'citizen') {
    const err = new Error('Access denied. Only citizens who submitted a report for this incident can confirm the resolution.');
    err.statusCode = 403;
    throw err;
  }

  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const { feedbackRating, comments } = data;

  if (feedbackRating !== undefined && feedbackRating !== null) {
    const parsedRating = Number(feedbackRating);
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      const err = new Error('Feedback rating must be an integer between 1 and 5');
      err.statusCode = 400;
      throw err;
    }
  }

  if (comments !== undefined && comments !== null) {
    if (typeof comments !== 'string') {
      const err = new Error('Comments must be a string');
      err.statusCode = 400;
      throw err;
    }
    if (comments.trim().length > 2000) {
      const err = new Error('Comments cannot exceed 2000 characters');
      err.statusCode = 400;
      throw err;
    }
  }

  const existingRes = await Resolution.findById(resolutionId);
  if (!existingRes) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  // Verify citizen ownership: Citizen must own at least one report linked to the resolution's incident
  const hasLinkedReport = await Report.exists({
    userId: user._id || user.id,
    incidentId: existingRes.incidentId
  });

  if (!hasLinkedReport) {
    const err = new Error('Access denied. You do not own a report associated with this resolution incident.');
    err.statusCode = 403;
    throw err;
  }

  // State preconditions
  if (existingRes.verificationStatus !== 'verified') {
    const err = new Error(`Resolution cannot be confirmed while in '${existingRes.verificationStatus}' status. Must be 'verified'.`);
    err.statusCode = 409;
    throw err;
  }

  if (existingRes.closureStatus !== 'open') {
    const err = new Error(`Resolution is already closed (closure status: '${existingRes.closureStatus}')`);
    err.statusCode = 409;
    throw err;
  }

  if (existingRes.citizenFeedback?.status !== 'pending') {
    const err = new Error(`Citizen feedback has already been submitted with status '${existingRes.citizenFeedback?.status}'`);
    err.statusCode = 409;
    throw err;
  }

  const existingIncident = await Incident.findById(existingRes.incidentId);
  if (!existingIncident) {
    const err = new Error(`Associated incident not found with ID: ${existingRes.incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  if (existingIncident.status !== 'resolved') {
    const err = new Error(`Associated incident is in '${existingIncident.status}' status. Incident must be 'resolved' for citizen confirmation.`);
    err.statusCode = 409;
    throw err;
  }

  const confirmedAt = new Date();
  const validRating = feedbackRating !== undefined && feedbackRating !== null ? Number(feedbackRating) : null;
  const validComments = comments && typeof comments === 'string' ? comments.trim() : null;

  const transactionalWork = async (session) => {
    // Atomic conditional update on verified + closureStatus open + citizenFeedback pending
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'verified',
        closureStatus: 'open',
        'citizenFeedback.status': 'pending'
      },
      {
        $set: {
          'citizenFeedback.status': 'confirmed',
          'citizenFeedback.respondedBy': user._id || user.id,
          'citizenFeedback.respondedAt': confirmedAt,
          'citizenFeedback.feedbackRating': validRating,
          closureStatus: 'closed'
        }
      },
      { returnDocument: 'after', session }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already confirmed or closed by another request');
      err.statusCode = 409;
      throw err;
    }

    await IncidentAudit.create(
      [
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'citizen_confirmed',
          beforeState: {
            closureStatus: 'open',
            citizenFeedbackStatus: 'pending'
          },
          afterState: {
            closureStatus: 'closed',
            citizenFeedbackStatus: 'confirmed',
            feedbackRating: validRating,
            confirmedAt
          },
          reason: validComments || 'Citizen confirmed verified field resolution'
        },
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'resolution_closed',
          beforeState: {
            closureStatus: 'open'
          },
          afterState: {
            closureStatus: 'closed',
            closedAt: confirmedAt
          },
          reason: 'Resolution closed following citizen confirmation'
        }
      ],
      { session }
    );

    return {
      resolution: updatedResolution,
      incident: existingIncident
    };
  };

  const fallbackWork = async () => {
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'verified',
        closureStatus: 'open',
        'citizenFeedback.status': 'pending'
      },
      {
        $set: {
          'citizenFeedback.status': 'confirmed',
          'citizenFeedback.respondedBy': user._id || user.id,
          'citizenFeedback.respondedAt': confirmedAt,
          'citizenFeedback.feedbackRating': validRating,
          closureStatus: 'closed'
        }
      },
      { returnDocument: 'after' }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already confirmed or closed by another request');
      err.statusCode = 409;
      throw err;
    }

    await IncidentAudit.create([
      {
        incidentId: updatedResolution.incidentId,
        actorId: user._id || user.id,
        actorRole: user.role,
        action: 'citizen_confirmed',
        beforeState: {
          closureStatus: 'open',
          citizenFeedbackStatus: 'pending'
        },
        afterState: {
          closureStatus: 'closed',
          citizenFeedbackStatus: 'confirmed',
          feedbackRating: validRating,
          confirmedAt
        },
        reason: validComments || 'Citizen confirmed verified field resolution'
      },
      {
        incidentId: updatedResolution.incidentId,
        actorId: user._id || user.id,
        actorRole: user.role,
        action: 'resolution_closed',
        beforeState: {
          closureStatus: 'open'
        },
        afterState: {
          closureStatus: 'closed',
          closedAt: confirmedAt
        },
        reason: 'Resolution closed following citizen confirmation'
      }
    ]);

    return {
      resolution: updatedResolution,
      incident: existingIncident
    };
  };

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

/**
 * Disputes a verified resolution and transitions Incident from 'resolved' back to 'investigating'.
 * Allowed: citizen who owns a report linked to the incident
 * @param {string} resolutionId
 * @param {Object} data - { disputeReason }
 * @param {Object} user - Authenticated citizen user
 * @returns {Promise<Object>} { resolution, incident }
 */
const disputeResolution = async (resolutionId, data = {}, user) => {
  if (!user || user.role !== 'citizen') {
    const err = new Error('Access denied. Only citizens who submitted a report for this incident can dispute the resolution.');
    err.statusCode = 403;
    throw err;
  }

  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const { disputeReason } = data;

  if (!disputeReason || typeof disputeReason !== 'string' || !disputeReason.trim()) {
    const err = new Error('Dispute reason is required');
    err.statusCode = 400;
    throw err;
  }

  const trimmedReason = disputeReason.trim();
  if (trimmedReason.length < 10) {
    const err = new Error('Dispute reason must be at least 10 characters long');
    err.statusCode = 400;
    throw err;
  }

  if (trimmedReason.length > 2000) {
    const err = new Error('Dispute reason cannot exceed 2000 characters');
    err.statusCode = 400;
    throw err;
  }

  const existingRes = await Resolution.findById(resolutionId);
  if (!existingRes) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  // Verify citizen ownership: Citizen must own at least one report linked to the resolution's incident
  const hasLinkedReport = await Report.exists({
    userId: user._id || user.id,
    incidentId: existingRes.incidentId
  });

  if (!hasLinkedReport) {
    const err = new Error('Access denied. You do not own a report associated with this resolution incident.');
    err.statusCode = 403;
    throw err;
  }

  // State preconditions
  if (existingRes.verificationStatus !== 'verified') {
    const err = new Error(`Resolution cannot be disputed while in '${existingRes.verificationStatus}' status. Must be 'verified'.`);
    err.statusCode = 409;
    throw err;
  }

  if (existingRes.closureStatus !== 'open') {
    const err = new Error(`Resolution is already closed (closure status: '${existingRes.closureStatus}')`);
    err.statusCode = 409;
    throw err;
  }

  if (existingRes.citizenFeedback?.status !== 'pending') {
    const err = new Error(`Citizen feedback has already been submitted with status '${existingRes.citizenFeedback?.status}'`);
    err.statusCode = 409;
    throw err;
  }

  const existingIncident = await Incident.findById(existingRes.incidentId);
  if (!existingIncident) {
    const err = new Error(`Associated incident not found with ID: ${existingRes.incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  if (existingIncident.status !== 'resolved') {
    const err = new Error(`Associated incident is in '${existingIncident.status}' status. Incident must be 'resolved' for citizen dispute.`);
    err.statusCode = 409;
    throw err;
  }

  const disputedAt = new Date();

  const transactionalWork = async (session) => {
    // Atomic conditional update on verified + closureStatus open + citizenFeedback pending
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'verified',
        closureStatus: 'open',
        'citizenFeedback.status': 'pending'
      },
      {
        $set: {
          'citizenFeedback.status': 'disputed',
          'citizenFeedback.respondedBy': user._id || user.id,
          'citizenFeedback.respondedAt': disputedAt,
          'citizenFeedback.disputeReason': trimmedReason
        }
      },
      { returnDocument: 'after', session }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already processed by another request');
      err.statusCode = 409;
      throw err;
    }

    const updatedIncident = await Incident.findOneAndUpdate(
      {
        _id: updatedResolution.incidentId,
        status: 'resolved'
      },
      {
        $set: {
          status: 'investigating'
        }
      },
      { returnDocument: 'after', session }
    );

    if (!updatedIncident) {
      const err = new Error("Cannot dispute resolution because incident is no longer in 'resolved' status");
      err.statusCode = 409;
      throw err;
    }

    await IncidentAudit.create(
      [
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'citizen_disputed',
          beforeState: {
            incidentStatus: 'resolved',
            closureStatus: 'open',
            citizenFeedbackStatus: 'pending'
          },
          afterState: {
            incidentStatus: 'investigating',
            closureStatus: 'open',
            citizenFeedbackStatus: 'disputed',
            disputeReason: trimmedReason,
            disputedAt
          },
          reason: `Resolution disputed by citizen: ${trimmedReason}`
        }
      ],
      { session }
    );

    return {
      resolution: updatedResolution,
      incident: updatedIncident
    };
  };

  const fallbackWork = async () => {
    const updatedResolution = await Resolution.findOneAndUpdate(
      {
        _id: resolutionId,
        verificationStatus: 'verified',
        closureStatus: 'open',
        'citizenFeedback.status': 'pending'
      },
      {
        $set: {
          'citizenFeedback.status': 'disputed',
          'citizenFeedback.respondedBy': user._id || user.id,
          'citizenFeedback.respondedAt': disputedAt,
          'citizenFeedback.disputeReason': trimmedReason
        }
      },
      { returnDocument: 'after' }
    );

    if (!updatedResolution) {
      const err = new Error('Resolution was already processed by another request');
      err.statusCode = 409;
      throw err;
    }

    try {
      const updatedIncident = await Incident.findOneAndUpdate(
        {
          _id: updatedResolution.incidentId,
          status: 'resolved'
        },
        {
          $set: {
            status: 'investigating'
          }
        },
        { returnDocument: 'after' }
      );

      if (!updatedIncident) {
        const err = new Error("Cannot dispute resolution because incident is no longer in 'resolved' status");
        err.statusCode = 409;
        throw err;
      }

      await IncidentAudit.create([
        {
          incidentId: updatedResolution.incidentId,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'citizen_disputed',
          beforeState: {
            incidentStatus: 'resolved',
            closureStatus: 'open',
            citizenFeedbackStatus: 'pending'
          },
          afterState: {
            incidentStatus: 'investigating',
            closureStatus: 'open',
            citizenFeedbackStatus: 'disputed',
            disputeReason: trimmedReason,
            disputedAt
          },
          reason: `Resolution disputed by citizen: ${trimmedReason}`
        }
      ]);

      return {
        resolution: updatedResolution,
        incident: updatedIncident
      };
    } catch (err) {
      // Rollback
      await Resolution.findByIdAndUpdate(resolutionId, {
        $set: {
          'citizenFeedback.status': 'pending',
          'citizenFeedback.respondedBy': null,
          'citizenFeedback.respondedAt': null,
          'citizenFeedback.disputeReason': null
        }
      }).catch(() => {});

      throw err;
    }
  };

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

module.exports = {
  getPendingResolutions,
  getResolutionById,
  getResolutionForReport,
  verifyResolution,
  rejectResolution,
  analyzeResolutionVision,
  confirmResolution,
  disputeResolution
};
