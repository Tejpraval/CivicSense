const mongoose = require('mongoose');
const Resolution = require('../models/Resolution');
const Assignment = require('../models/Assignment');
const Incident = require('../models/Incident');
const IncidentAudit = require('../models/IncidentAudit');
const Report = require('../models/Report');
const aiService = require('./aiService');
const {
  notifyResolutionVerified,
  notifyResolutionRejected,
  notifyCitizenConfirmed,
  notifyCitizenDisputed
} = require('./notificationService');
const otpService = require('./otpService');
const Otp = require('../models/Otp');
const {
  encryptRepairConfirmationCode,
  decryptRepairConfirmationCode
} = require('../utils/cryptoUtils');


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
/**
 * Populates decrypted confirmationCode on the resolution object ONLY for the authorized citizen
 * who owns a report linked to the incident when the resolution is verified and open.
 * Completely strips internal encryption payload before returning to ANY user role.
 * Ensures field workers, supervisors, authorities, and unrelated citizens NEVER receive the code.
 * @param {Object} resolution
 * @param {Object} user - Authenticated user
 * @returns {Promise<Object>} Cleaned resolution object
 */
const populateCitizenConfirmationCode = async (resolution, user) => {
  if (!resolution) return resolution;

  const isCitizen = user && user.role === 'citizen';
  const isVerifiedAndOpen =
    resolution.verificationStatus === 'verified' &&
    resolution.closureStatus === 'open';

  if (isCitizen && isVerifiedAndOpen) {
    let code = null;
    const encryptedPayload = resolution.repairConfirmation?.codeEncrypted;
    const expiresAt = resolution.repairConfirmation?.expiresAt;

    if (encryptedPayload && (!expiresAt || new Date(expiresAt) > new Date())) {
      code = decryptRepairConfirmationCode(encryptedPayload);
    }

    const citizenIdent = (user.mobileNumber || user.email || '').trim().toLowerCase();
    if (code && citizenIdent) {
      const activeOtp = await Otp.findOne({
        identifier: citizenIdent,
        purpose: 'repair_confirmation',
        consumed: false,
        expiresAt: { $gt: new Date() }
      });
      if (!activeOtp) {
        code = null;
      }
    }

    // If no active valid code exists yet, dynamically generate and activate one on demand
    if (!code && citizenIdent) {
      try {
        let rawCode = null;
        let exp = null;
        try {
          const otpRes = await otpService.sendOtp(citizenIdent, 'repair_confirmation');
          rawCode = otpRes.rawOtp;
          exp = otpRes.expiresAt;
        } catch (otpErr) {
          if (otpErr.statusCode === 503 && otpErr.rawOtp) {
            rawCode = otpErr.rawOtp;
            exp = otpErr.expiresAt;
          }
        }

        if (rawCode) {
          code = rawCode;
          const codeEncrypted = encryptRepairConfirmationCode(rawCode);
          const repairConfirmation = {
            codeEncrypted,
            generatedAt: new Date(),
            expiresAt: exp || new Date(Date.now() + 48 * 60 * 60 * 1000)
          };
          await Resolution.findByIdAndUpdate(resolution._id, {
            $set: { repairConfirmation }
          });
        }
      } catch {
        // Fallback gracefully if rate limit or network error
      }
    }

    if (code) {
      resolution.confirmationCode = code;
    }
  }

  // Security: ALWAYS strip internal encryption details so ciphertext is never exposed
  if (resolution.repairConfirmation) {
    delete resolution.repairConfirmation;
  }
  // Ensure non-citizens and closed resolutions never have confirmationCode
  if (!isCitizen || !isVerifiedAndOpen) {
    delete resolution.confirmationCode;
  }

  return resolution;
};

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

  // Sanitize and populate confirmation code if authorized citizen
  const cleanResolution = await populateCitizenConfirmationCode(resolution, user);

  // Fetch relevant incident audit trail
  const auditTrail = await IncidentAudit.find({ incidentId: resolution.incidentId._id })
    .sort({ timestamp: -1 })
    .populate('actorId', 'name email role')
    .lean();

  return {
    resolution: cleanResolution,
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

  // Auto-generate and securely persist on-site repair confirmation code for reporting citizen(s)
  try {
    const linkedReports = await Report.find({ incidentId: result.resolution.incidentId }).populate('userId');
    const reportingCitizens = linkedReports
      .map((r) => r.userId)
      .filter(Boolean);

    if (reportingCitizens.length > 0) {
      const primaryCitizen = reportingCitizens[0];
      const primaryIdent = (primaryCitizen.mobileNumber || primaryCitizen.email || '').trim().toLowerCase();
      if (primaryIdent) {
        let rawCode = null;
        let expiresAt = null;
        try {
          const otpRes = await otpService.sendOtp(primaryIdent, 'repair_confirmation');
          rawCode = otpRes.rawOtp;
          expiresAt = otpRes.expiresAt;
        } catch (otpErr) {
          if (otpErr.statusCode === 503 && otpErr.rawOtp) {
            rawCode = otpErr.rawOtp;
            expiresAt = otpErr.expiresAt;
          }
        }

        if (rawCode) {
          const codeEncrypted = encryptRepairConfirmationCode(rawCode);
          const repairConfirmation = {
            codeEncrypted,
            generatedAt: new Date(),
            expiresAt: expiresAt || new Date(Date.now() + 48 * 60 * 60 * 1000)
          };
          await Resolution.findByIdAndUpdate(result.resolution._id, {
            $set: { repairConfirmation }
          });
          result.resolution.repairConfirmation = repairConfirmation;

          // If there are additional linked citizens on this incident, create linked OTP records
          for (let i = 1; i < reportingCitizens.length; i++) {
            const altIdent = (reportingCitizens[i].mobileNumber || reportingCitizens[i].email || '').trim().toLowerCase();
            if (altIdent && altIdent !== primaryIdent) {
              await otpService.createLinkedOtpForIdentifier(altIdent, rawCode, 'repair_confirmation', expiresAt).catch(() => {});
            }
          }
        }
      }
    }
  } catch (err) {
    console.error('Failed to auto-generate repair confirmation code during verification:', err.message);
  }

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
  let resolution = await Resolution.findOne({ incidentId: report.incidentId })
    .sort({ createdAt: -1 })
    .populate('submittedBy', 'name email role')
    .populate('verifiedBy', 'name email role')
    .lean();

  if (resolution) {
    resolution = await populateCitizenConfirmationCode(resolution, user);
  }

  return {
    resolution: resolution || null,
    incident
  };
};

/**
 * Generates and dispatches a repair confirmation OTP to the citizen.
 * Strictly uses purpose: 'repair_confirmation' (completely isolated from worker verification).
 * Allowed: citizen who owns a report linked to the incident
 * @param {string} resolutionId
 * @param {Object} user - Authenticated citizen user
 * @returns {Promise<Object>}
 */
const requestConfirmationOtp = async (resolutionId, user) => {
  if (!user || user.role !== 'citizen') {
    const err = new Error('Access denied. Only citizens can request repair confirmation verification codes.');
    err.statusCode = 403;
    throw err;
  }

  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const existingRes = await Resolution.findById(resolutionId);
  if (!existingRes) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  const hasLinkedReport = await Report.exists({
    userId: user._id || user.id,
    incidentId: existingRes.incidentId
  });

  if (!hasLinkedReport) {
    const err = new Error('Access denied. You do not own a report associated with this resolution incident.');
    err.statusCode = 403;
    throw err;
  }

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

  const identifier = user.mobileNumber || user.email;
  if (!identifier || typeof identifier !== 'string' || !identifier.trim()) {
    const err = new Error('Citizen account requires a registered mobile number or email address for verification code delivery.');
    err.statusCode = 400;
    throw err;
  }

  try {
    const otpResult = await otpService.sendOtp(identifier, 'repair_confirmation');
    const rawCode = otpResult.rawOtp || (otpResult.isDevMode ? otpResult.devOtpCode : null);

    if (rawCode) {
      const codeEncrypted = encryptRepairConfirmationCode(rawCode);
      await Resolution.findByIdAndUpdate(resolutionId, {
        $set: {
          repairConfirmation: {
            codeEncrypted,
            generatedAt: new Date(),
            expiresAt: otpResult.expiresAt || new Date(Date.now() + 48 * 60 * 60 * 1000)
          }
        }
      });
    }

    const isSimulated = Boolean(otpResult.isDevMode || otpResult.isDemoMode);
    return {
      success: true,
      code: 'CODE_READY',
      message: otpResult.message || 'Verification code generated for on-site inspection.',
      resendAvailableAt: otpResult.resendAvailableAt,
      isDevMode: isSimulated,
      isDemoMode: isSimulated,
      confirmationCode: rawCode,
      ...(isSimulated ? { devOtpCode: rawCode } : {}),
      fallbackAllowed: true,
      deliveryChannel: user.mobileNumber ? 'sms' : 'email',
      smsDelivered: true
    };
  } catch (otpErr) {
    if (otpErr.statusCode === 503) {
      const rawCode = otpErr.rawOtp;
      if (rawCode) {
        const codeEncrypted = encryptRepairConfirmationCode(rawCode);
        await Resolution.findByIdAndUpdate(resolutionId, {
          $set: {
            repairConfirmation: {
              codeEncrypted,
              generatedAt: new Date(),
              expiresAt: otpErr.expiresAt || new Date(Date.now() + 48 * 60 * 60 * 1000)
            }
          }
        });
      }

      return {
        success: false,
        code: 'SMS_UNAVAILABLE',
        message: 'SMS delivery service is currently unavailable. Your on-site repair confirmation code is displayed in your portal, or you may confirm directly.',
        fallbackAllowed: true,
        deliveryChannel: 'portal',
        smsDelivered: false,
        isDevMode: false,
        isDemoMode: false,
        confirmationCode: rawCode || null,
        resendAvailableAt: otpErr.resendAvailableAt
      };
    }
    throw otpErr;
  }
};

/**
 * Confirms a verified resolution and officially marks it as closed.
 * Allowed: citizen who owns a report linked to the incident
 * @param {string} resolutionId
 * @param {Object} data - { feedbackRating, comments, otpCode }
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

  const { feedbackRating, comments, otpCode } = data;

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

  let confirmationMethod = 'direct_authenticated';

  // Handle OTP verification if code supplied, or direct authenticated session if omitted
  if (otpCode !== undefined && otpCode !== null && String(otpCode).trim() !== '') {
    const identifier = user.mobileNumber || user.email;
    if (!identifier) {
      const err = new Error('User profile lacks a valid mobile or email identifier for OTP verification');
      err.statusCode = 400;
      throw err;
    }
    await otpService.verifyOtp(identifier, String(otpCode).trim(), 'repair_confirmation');
    confirmationMethod = (otpService.isDevOtpEnabled() || otpService.isDeployedDemoOtpEnabled()) ? 'demo_otp' : 'otp_verified';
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
          'citizenFeedback.comments': validComments,
          'citizenFeedback.confirmationMethod': confirmationMethod,
          closureStatus: 'closed',
          'repairConfirmation.codeEncrypted': null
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
            confirmationMethod,
            confirmedAt
          },
          reason:
            validComments ||
            (user.role === 'field_worker'
              ? 'Confirmed by assigned field worker with citizen-presented verification code'
              : 'Citizen confirmed verified field resolution')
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
          reason:
            user.role === 'field_worker'
              ? 'Resolution closed following worker presentation of citizen verification code'
              : 'Resolution closed following citizen confirmation'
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
          'citizenFeedback.comments': validComments,
          'citizenFeedback.confirmationMethod': confirmationMethod,
          closureStatus: 'closed',
          'repairConfirmation.codeEncrypted': null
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
          confirmationMethod,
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

  const result = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notifications to supervisor and assigned worker (non-blocking)
  try {
    await notifyCitizenConfirmed({
      resolution: result.resolution,
      incident: result.incident,
      actor: user,
      rating: validRating,
      comments: validComments
    });
  } catch (err) {
    console.error('[NotificationService] Resolution confirmed notification failed:', err.message);
  }

  return result;
};

/**
 * Confirms a verified resolution on-site by assigned field worker presenting citizen's verification code.
 * Allowed: assigned field worker only
 * @param {string} resolutionId
 * @param {Object} data - { otpCode, comments }
 * @param {Object} user - Authenticated field_worker user
 * @returns {Promise<Object>} { resolution, incident }
 */
const confirmResolutionWithWorker = async (resolutionId, data = {}, user) => {
  if (!user || user.role !== 'field_worker') {
    const err = new Error('Access denied. Only the assigned field worker can submit worker repair confirmation.');
    err.statusCode = 403;
    throw err;
  }

  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const { otpCode, comments } = data;

  if (!otpCode || !String(otpCode).trim()) {
    const err = new Error('Verification code provided by citizen is required for field worker confirmation.');
    err.statusCode = 400;
    throw err;
  }

  const existingRes = await Resolution.findById(resolutionId);
  if (!existingRes) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  // Verify that the worker is the assigned worker for this resolution's assignment
  const existingAssignment = await Assignment.findById(existingRes.assignmentId);
  const assignedWorkerIdStr = (existingAssignment?.assignedWorkerId?._id || existingAssignment?.assignedWorkerId || '').toString();
  const userIdStr = (user._id || user.id || '').toString();

  if (!existingAssignment || assignedWorkerIdStr !== userIdStr) {
    const err = new Error('Access denied. Only the assigned field worker can submit citizen confirmation code.');
    err.statusCode = 403;
    throw err;
  }

  // Find linked citizen contact identifiers
  const linkedReports = await Report.find({ incidentId: existingRes.incidentId }).populate('userId');
  const citizenIdentifiers = linkedReports
    .map((r) => r.userId?.mobileNumber || r.userId?.email)
    .filter(Boolean);

  if (citizenIdentifiers.length === 0) {
    const err = new Error('No valid citizen contact found for this incident.');
    err.statusCode = 400;
    throw err;
  }

  let verified = false;
  let lastError = null;
  for (const ident of citizenIdentifiers) {
    try {
      await otpService.verifyOtp(ident, String(otpCode).trim(), 'repair_confirmation');
      verified = true;
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!verified) {
    throw lastError || new Error('Invalid citizen confirmation code');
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
  const validComments = comments && typeof comments === 'string' ? comments.trim() : null;

  const transactionalWork = async (session) => {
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
          'citizenFeedback.comments': validComments,
          'citizenFeedback.confirmationMethod': 'worker_presented_code',
          closureStatus: 'closed',
          'repairConfirmation.codeEncrypted': null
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
            confirmationMethod: 'worker_presented_code',
            confirmedAt
          },
          reason: validComments || 'Confirmed by assigned field worker with citizen-presented verification code'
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
          reason: 'Resolution closed following worker presentation of citizen verification code'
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
          'citizenFeedback.comments': validComments,
          'citizenFeedback.confirmationMethod': 'worker_presented_code',
          closureStatus: 'closed',
          'repairConfirmation.codeEncrypted': null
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
          confirmationMethod: 'worker_presented_code',
          confirmedAt
        },
        reason: validComments || 'Confirmed by assigned field worker with citizen-presented verification code'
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
        reason: 'Resolution closed following worker presentation of citizen verification code'
      }
    ]);

    return {
      resolution: updatedResolution,
      incident: existingIncident
    };
  };

  const result = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notifications (non-blocking)
  try {
    await notifyCitizenConfirmed({
      resolution: result.resolution,
      incident: result.incident,
      actor: user,
      comments: validComments
    });
  } catch (err) {
    console.error('[NotificationService] Resolution confirmed notification failed:', err.message);
  }

  return result;
};

/**
 * Disputes a verified resolution and transitions Incident from 'resolved' back to 'investigating'.
 * Allowed: citizen who owns a report linked to the incident
 * @param {string} resolutionId
 * @param {Object} data - { disputeReason, evidenceImages }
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
  const evidenceImages = Array.isArray(data.evidenceImages) ? data.evidenceImages : [];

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
          'citizenFeedback.disputeReason': trimmedReason,
          'citizenFeedback.reopeningEvidence': evidenceImages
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
          status: 'investigating',
          activeAssignmentId: null,
          lastReopenedAt: disputedAt,
          lastReopenedBy: user._id || user.id,
          reopenReason: trimmedReason
        },
        $inc: { reopenCount: 1 }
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
            reopenCount: updatedIncident.reopenCount,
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
          'citizenFeedback.disputeReason': trimmedReason,
          'citizenFeedback.reopeningEvidence': evidenceImages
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
            status: 'investigating',
            activeAssignmentId: null,
            lastReopenedAt: disputedAt,
            lastReopenedBy: user._id || user.id,
            reopenReason: trimmedReason
          },
          $inc: { reopenCount: 1 }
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
            reopenCount: updatedIncident.reopenCount,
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
          'citizenFeedback.disputeReason': null,
          'citizenFeedback.reopeningEvidence': []
        }
      }).catch(() => {});

      throw err;
    }
  };

  const result = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notifications (non-blocking)
  try {
    await notifyCitizenDisputed({
      resolution: result.resolution,
      incident: result.incident,
      actor: user,
      reason: trimmedReason,
      isReopen: false
    });
  } catch (err) {
    console.error('[NotificationService] Dispute notification failed:', err.message);
  }

  return result;
};

/**
 * Reopens a previously verified and closed resolution for recurring or unaddressed issues.
 * Rate limited to max 3 reopenings per incident. Transitions incident back to 'investigating'.
 * Allowed: citizen who owns a report linked to the incident
 * @param {string} resolutionId
 * @param {Object} data - { reopenReason, evidenceImages }
 * @param {Object} user - Authenticated citizen user
 * @returns {Promise<Object>} { resolution, incident }
 */
const reopenResolution = async (resolutionId, data = {}, user) => {
  if (!user || user.role !== 'citizen') {
    const err = new Error('Access denied. Only citizens who submitted a report for this incident can request reopening.');
    err.statusCode = 403;
    throw err;
  }

  if (!resolutionId || !mongoose.Types.ObjectId.isValid(resolutionId)) {
    const err = new Error('Invalid resolution ID format');
    err.statusCode = 400;
    throw err;
  }

  const reason = data.reopenReason || data.disputeReason || data.reason;
  if (!reason || typeof reason !== 'string' || !reason.trim()) {
    const err = new Error('Reopening reason is required');
    err.statusCode = 400;
    throw err;
  }

  const trimmedReason = reason.trim();
  if (trimmedReason.length < 10) {
    const err = new Error('Reopening reason must be at least 10 characters long');
    err.statusCode = 400;
    throw err;
  }

  if (trimmedReason.length > 2000) {
    const err = new Error('Reopening reason cannot exceed 2000 characters');
    err.statusCode = 400;
    throw err;
  }

  const existingRes = await Resolution.findById(resolutionId);
  if (!existingRes) {
    const err = new Error(`Resolution not found with ID: ${resolutionId}`);
    err.statusCode = 404;
    throw err;
  }

  const hasLinkedReport = await Report.exists({
    userId: user._id || user.id,
    incidentId: existingRes.incidentId
  });

  if (!hasLinkedReport) {
    const err = new Error('Access denied. You do not own a report associated with this resolution incident.');
    err.statusCode = 403;
    throw err;
  }

  if (existingRes.verificationStatus !== 'verified') {
    const err = new Error(`Cannot reopen resolution with verification status '${existingRes.verificationStatus}'. Must be 'verified'.`);
    err.statusCode = 409;
    throw err;
  }

  if (existingRes.closureStatus !== 'closed' && existingRes.citizenFeedback?.status !== 'confirmed') {
    const err = new Error('Cannot reopen an open resolution. If the resolution is open, submit a dispute instead.');
    err.statusCode = 409;
    throw err;
  }

  const existingIncident = await Incident.findById(existingRes.incidentId);
  if (!existingIncident) {
    const err = new Error(`Associated incident not found with ID: ${existingRes.incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  // Rate limiting / circuit breaker: maximum 3 reopenings
  const currentReopenCount = existingIncident.reopenCount || 0;
  if (currentReopenCount >= 3) {
    const err = new Error('Maximum reopening limit reached (3). For recurring concerns, please contact municipal authorities directly or file a new report.');
    err.statusCode = 409;
    throw err;
  }

  if (existingIncident.status === 'investigating' || existingIncident.status === 'in_progress') {
    const err = new Error(`Incident is already active in '${existingIncident.status}' status and undergoing review.`);
    err.statusCode = 409;
    throw err;
  }

  const reopenedAt = new Date();
  const evidenceImages = Array.isArray(data.evidenceImages) ? data.evidenceImages : [];

  const transactionalWork = async (session) => {
    // Atomic update to prevent concurrent duplicate reopenings
    const updatedIncident = await Incident.findOneAndUpdate(
      {
        _id: existingIncident._id,
        status: { $in: ['resolved', 'open'] },
        reopenCount: { $lt: 3 }
      },
      {
        $set: {
          status: 'investigating',
          activeAssignmentId: null,
          lastReopenedAt: reopenedAt,
          lastReopenedBy: user._id || user.id,
          reopenReason: trimmedReason
        },
        $inc: { reopenCount: 1 }
      },
      { returnDocument: 'after', session }
    );

    if (!updatedIncident) {
      const err = new Error('Incident cannot be reopened because its state has changed or maximum limit was reached');
      err.statusCode = 409;
      throw err;
    }

    const resolutionUpdate = {
      $set: {
        'citizenFeedback.status': 'reopened',
        'citizenFeedback.disputeReason': trimmedReason,
        'citizenFeedback.respondedBy': user._id || user.id,
        'citizenFeedback.respondedAt': reopenedAt
      }
    };

    if (evidenceImages.length > 0) {
      resolutionUpdate.$push = {
        'citizenFeedback.reopeningEvidence': { $each: evidenceImages }
      };
    }

    const updatedResolution = await Resolution.findByIdAndUpdate(
      resolutionId,
      resolutionUpdate,
      { returnDocument: 'after', session }
    );

    await IncidentAudit.create(
      [
        {
          incidentId: updatedIncident._id,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'incident_reopened',
          beforeState: {
            incidentStatus: existingIncident.status,
            closureStatus: existingRes.closureStatus,
            reopenCount: currentReopenCount
          },
          afterState: {
            incidentStatus: 'investigating',
            closureStatus: existingRes.closureStatus,
            reopenCount: updatedIncident.reopenCount,
            reopenReason: trimmedReason
          },
          reason: `Incident reopened by citizen: ${trimmedReason}`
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
    const updatedIncident = await Incident.findOneAndUpdate(
      {
        _id: existingIncident._id,
        status: { $in: ['resolved', 'open'] },
        reopenCount: { $lt: 3 }
      },
      {
        $set: {
          status: 'investigating',
          activeAssignmentId: null,
          lastReopenedAt: reopenedAt,
          lastReopenedBy: user._id || user.id,
          reopenReason: trimmedReason
        },
        $inc: { reopenCount: 1 }
      },
      { returnDocument: 'after' }
    );

    if (!updatedIncident) {
      const err = new Error('Incident cannot be reopened because its state has changed or maximum limit was reached');
      err.statusCode = 409;
      throw err;
    }

    try {
      const resolutionUpdate = {
        $set: {
          'citizenFeedback.status': 'reopened',
          'citizenFeedback.disputeReason': trimmedReason,
          'citizenFeedback.respondedBy': user._id || user.id,
          'citizenFeedback.respondedAt': reopenedAt
        }
      };

      if (evidenceImages.length > 0) {
        resolutionUpdate.$push = {
          'citizenFeedback.reopeningEvidence': { $each: evidenceImages }
        };
      }

      const updatedResolution = await Resolution.findByIdAndUpdate(
        resolutionId,
        resolutionUpdate,
        { returnDocument: 'after' }
      );

      await IncidentAudit.create({
        incidentId: updatedIncident._id,
        actorId: user._id || user.id,
        actorRole: user.role,
        action: 'incident_reopened',
        beforeState: {
          incidentStatus: existingIncident.status,
          closureStatus: existingRes.closureStatus,
          reopenCount: currentReopenCount
        },
        afterState: {
          incidentStatus: 'investigating',
          closureStatus: existingRes.closureStatus,
          reopenCount: updatedIncident.reopenCount,
          reopenReason: trimmedReason
        },
        reason: `Incident reopened by citizen: ${trimmedReason}`
      });

      return {
        resolution: updatedResolution,
        incident: updatedIncident
      };
    } catch (err) {
      // Rollback incident state
      await Incident.findByIdAndUpdate(existingIncident._id, {
        $set: {
          status: existingIncident.status,
          lastReopenedAt: existingIncident.lastReopenedAt,
          lastReopenedBy: existingIncident.lastReopenedBy,
          reopenReason: existingIncident.reopenReason,
          reopenCount: currentReopenCount
        }
      }).catch(() => {});
      throw err;
    }
  };

  const result = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notifications
  try {
    await notifyCitizenDisputed({
      resolution: result.resolution,
      incident: result.incident,
      actor: user,
      reason: trimmedReason,
      isReopen: true
    });
  } catch (err) {
    console.error('[NotificationService] Reopen notification failed:', err.message);
  }

  return result;
};

module.exports = {
  getPendingResolutions,
  getResolutionById,
  getResolutionForReport,
  verifyResolution,
  rejectResolution,
  analyzeResolutionVision,
  confirmResolution,
  confirmResolutionWithWorker,
  disputeResolution,
  requestConfirmationOtp,
  reopenResolution
};

