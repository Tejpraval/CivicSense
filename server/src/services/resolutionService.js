const mongoose = require('mongoose');
const Resolution = require('../models/Resolution');
const Assignment = require('../models/Assignment');
const Incident = require('../models/Incident');
const IncidentAudit = require('../models/IncidentAudit');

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

  // Citizens are forbidden
  if (user.role === 'citizen') {
    const err = new Error('Access denied. Citizen access to supervisor verification is prohibited.');
    err.statusCode = 403;
    throw err;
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

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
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

  const rejectedAt = new Date();
  const rejectionReason = reason.trim();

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
          status: 'rework_required'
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
            status: 'rework_required'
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

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

module.exports = {
  getPendingResolutions,
  getResolutionById,
  verifyResolution,
  rejectResolution
};
