const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const Incident = require('../models/Incident');
const IncidentAudit = require('../models/IncidentAudit');
const User = require('../models/User');
const { generateAssignmentReferenceId } = require('../models/Assignment');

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
 * Creates a work assignment for an incident.
 * @param {string} incidentId
 * @param {Object} data - { department, assignedWorkerId, priority, instructions, scheduledDate, dueDate }
 * @param {Object} user - Authenticated authority / supervisor / admin user
 * @returns {Promise<Object>} Created assignment document
 */
const createAssignment = async (incidentId, data, user) => {
  const { department, assignedWorkerId, priority, instructions, scheduledDate, dueDate } = data;

  if (!incidentId || !mongoose.Types.ObjectId.isValid(incidentId)) {
    const err = new Error('Invalid or missing incident ID');
    err.statusCode = 400;
    throw err;
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) {
    const err = new Error(`Incident not found with ID: ${incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  if (incident.status === 'rejected') {
    const err = new Error('Cannot dispatch assignment for a rejected incident');
    err.statusCode = 409;
    throw err;
  }

  // If assignedWorkerId is provided, validate that user exists and has role 'field_worker'
  let worker = null;
  if (assignedWorkerId) {
    if (!mongoose.Types.ObjectId.isValid(assignedWorkerId)) {
      const err = new Error('Invalid assignedWorkerId format');
      err.statusCode = 400;
      throw err;
    }

    worker = await User.findById(assignedWorkerId);
    if (!worker) {
      const err = new Error(`Worker user not found with ID: ${assignedWorkerId}`);
      err.statusCode = 404;
      throw err;
    }

    if (worker.role !== 'field_worker') {
      const err = new Error(`User ${worker.name} (${assignedWorkerId}) has role '${worker.role}', but must have role 'field_worker' for assignment`);
      err.statusCode = 422;
      throw err;
    }
  }

  const assignedDepartment = department || incident.assignedDepartment;
  if (!assignedDepartment) {
    const err = new Error('Department is required to create an assignment');
    err.statusCode = 400;
    throw err;
  }

  if (!instructions || typeof instructions !== 'string' || !instructions.trim()) {
    const err = new Error('Instructions are required to create an assignment');
    err.statusCode = 400;
    throw err;
  }

  if (instructions.trim().length > 2000) {
    const err = new Error('Instructions cannot exceed 2000 characters');
    err.statusCode = 400;
    throw err;
  }

  // Prevent duplicate active assignments on the same incident
  const activeAssignment = await Assignment.findOne({
    incidentId: incident._id,
    status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] }
  });

  if (activeAssignment) {
    const err = new Error(`Incident ${incident.referenceId} already has an active assignment (${activeAssignment.assignmentReferenceId}) with status '${activeAssignment.status}'`);
    err.statusCode = 409;
    throw err;
  }

  const assignmentReferenceId = await generateAssignmentReferenceId();

  const transactionalWork = async (session) => {
    const assignmentDoc = new Assignment({
      assignmentReferenceId,
      incidentId: incident._id,
      department: assignedDepartment,
      assignedWorkerId: worker ? worker._id : null,
      assignedBy: user._id || user.id,
      priority: priority || incident.priority || 'medium',
      status: 'assigned',
      instructions: instructions.trim(),
      scheduledDate: scheduledDate ? new Date(scheduledDate) : null,
      dueDate: dueDate ? new Date(dueDate) : null
    });

    await assignmentDoc.save({ session });

    await Incident.updateOne(
      { _id: incident._id },
      { $set: { activeAssignmentId: assignmentDoc._id, assignedDepartment: assignedDepartment } },
      { session }
    );

    await IncidentAudit.create(
      [
        {
          incidentId: incident._id,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'assignment_created',
          afterState: {
            assignmentReferenceId: assignmentDoc.assignmentReferenceId,
            department: assignmentDoc.department,
            assignedWorkerId: assignmentDoc.assignedWorkerId,
            priority: assignmentDoc.priority,
            status: assignmentDoc.status,
            dueDate: assignmentDoc.dueDate
          },
          reason: `Work order dispatched to ${worker ? worker.name : assignedDepartment}`
        }
      ],
      { session }
    );

    return assignmentDoc;
  };

  const fallbackWork = async () => {
    const assignmentDoc = new Assignment({
      assignmentReferenceId,
      incidentId: incident._id,
      department: assignedDepartment,
      assignedWorkerId: worker ? worker._id : null,
      assignedBy: user._id || user.id,
      priority: priority || incident.priority || 'medium',
      status: 'assigned',
      instructions: instructions.trim(),
      scheduledDate: scheduledDate ? new Date(scheduledDate) : null,
      dueDate: dueDate ? new Date(dueDate) : null
    });

    await assignmentDoc.save();

    try {
      await Incident.updateOne(
        { _id: incident._id },
        { $set: { activeAssignmentId: assignmentDoc._id, assignedDepartment: assignedDepartment } }
      );

      await IncidentAudit.create({
        incidentId: incident._id,
        actorId: user._id || user.id,
        actorRole: user.role,
        action: 'assignment_created',
        afterState: {
          assignmentReferenceId: assignmentDoc.assignmentReferenceId,
          department: assignmentDoc.department,
          assignedWorkerId: assignmentDoc.assignedWorkerId,
          priority: assignmentDoc.priority,
          status: assignmentDoc.status,
          dueDate: assignmentDoc.dueDate
        },
        reason: `Work order dispatched to ${worker ? worker.name : assignedDepartment}`
      });

      return assignmentDoc;
    } catch (err) {
      // Compensate / Rollback
      await Assignment.deleteOne({ _id: assignmentDoc._id });
      throw err;
    }
  };

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

/**
 * Retrieves assignments assigned to the logged-in field worker (least-privilege projection).
 * @param {Object} user - Authenticated field_worker user
 * @param {Object} filterParams - { status, priority }
 * @param {Object} pagination - { page, limit }
 * @returns {Promise<Object>} { assignments, total, page, pages }
 */
const getWorkerAssignments = async (user, filterParams = {}, pagination = {}) => {
  const query = {
    assignedWorkerId: user._id || user.id
  };

  if (filterParams.status) {
    query.status = filterParams.status;
  }
  if (filterParams.priority) {
    query.priority = filterParams.priority;
  }

  const page = Math.max(1, parseInt(pagination.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(pagination.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [assignments, total] = await Promise.all([
    Assignment.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate({
        path: 'incidentId',
        select: 'referenceId title category priority location.address location.coordinates confirmedAt createdAt'
      })
      .populate({
        path: 'assignedBy',
        select: 'name email role'
      })
      .lean(),
    Assignment.countDocuments(query)
  ]);

  return {
    assignments,
    total,
    page,
    pages: Math.ceil(total / limit)
  };
};

/**
 * Retrieves a single assignment by ID with authorization checks.
 * @param {string} assignmentId
 * @param {Object} user - Authenticated user
 * @returns {Promise<Object>}
 */
const getAssignmentById = async (assignmentId, user) => {
  if (!assignmentId || !mongoose.Types.ObjectId.isValid(assignmentId)) {
    const err = new Error('Invalid assignment ID');
    err.statusCode = 400;
    throw err;
  }

  const assignment = await Assignment.findById(assignmentId)
    .populate({
      path: 'incidentId',
      select: 'referenceId title category priority status location.address location.coordinates confirmedAt createdAt'
    })
    .populate('assignedWorkerId', 'name email role')
    .populate('assignedBy', 'name email role')
    .lean();

  if (!assignment) {
    const err = new Error(`Assignment not found with ID: ${assignmentId}`);
    err.statusCode = 404;
    throw err;
  }

  // RBAC: Field workers can ONLY view assignments assigned to them
  if (user.role === 'field_worker') {
    const assignedWorkerIdStr = assignment.assignedWorkerId ? assignment.assignedWorkerId._id.toString() : null;
    if (assignedWorkerIdStr !== (user._id || user.id).toString()) {
      const err = new Error('Access denied. You can only view assignments assigned to you.');
      err.statusCode = 403;
      throw err;
    }
  }

  // Check if resolution exists
  const resolution = await Resolution.findOne({ assignmentId: assignment._id })
    .populate('submittedBy', 'name email role')
    .populate('verifiedBy', 'name email role')
    .lean();

  return {
    assignment,
    resolution: resolution || null
  };
};

/**
 * Field worker accepts an assignment (assigned -> accepted).
 * @param {string} assignmentId
 * @param {Object} user - Authenticated field_worker user
 * @returns {Promise<Object>} Updated assignment document
 */
const acceptAssignment = async (assignmentId, user) => {
  if (!assignmentId || !mongoose.Types.ObjectId.isValid(assignmentId)) {
    const err = new Error('Invalid assignment ID');
    err.statusCode = 400;
    throw err;
  }

  const assignment = await Assignment.findById(assignmentId);
  if (!assignment) {
    const err = new Error(`Assignment not found with ID: ${assignmentId}`);
    err.statusCode = 404;
    throw err;
  }

  // Authorization: Only the assigned worker can accept
  const workerId = user._id || user.id;
  if (!assignment.assignedWorkerId || assignment.assignedWorkerId.toString() !== workerId.toString()) {
    const err = new Error('Access denied. You can only accept assignments assigned to you.');
    err.statusCode = 403;
    throw err;
  }

  // Status transition validation: only 'assigned' -> 'accepted'
  if (assignment.status !== 'assigned') {
    const err = new Error(`Cannot accept assignment with status '${assignment.status}'. Only assignments in 'assigned' status can be accepted.`);
    err.statusCode = 409;
    throw err;
  }

  const acceptedAt = new Date();
  const updatedAssignment = await Assignment.findByIdAndUpdate(
    assignment._id,
    {
      $set: {
        status: 'accepted',
        acceptedAt
      }
    },
    { returnDocument: 'after' }
  );

  await IncidentAudit.create({
    incidentId: assignment.incidentId,
    actorId: workerId,
    actorRole: user.role,
    action: 'assignment_accepted',
    beforeState: { status: 'assigned' },
    afterState: { status: 'accepted', acceptedAt },
    reason: `Field worker ${user.name || user.email} accepted assignment ${assignment.assignmentReferenceId}`
  });

  return updatedAssignment;
};

/**
 * Field worker starts an assignment (accepted -> in_progress).
 * @param {string} assignmentId
 * @param {Object} user - Authenticated field_worker user
 * @returns {Promise<Object>} Updated assignment document
 */
const startAssignment = async (assignmentId, user) => {
  if (!assignmentId || !mongoose.Types.ObjectId.isValid(assignmentId)) {
    const err = new Error('Invalid assignment ID');
    err.statusCode = 400;
    throw err;
  }

  const assignment = await Assignment.findById(assignmentId);
  if (!assignment) {
    const err = new Error(`Assignment not found with ID: ${assignmentId}`);
    err.statusCode = 404;
    throw err;
  }

  // Authorization: Only the assigned worker can start
  const workerId = user._id || user.id;
  if (!assignment.assignedWorkerId || assignment.assignedWorkerId.toString() !== workerId.toString()) {
    const err = new Error('Access denied. You can only start assignments assigned to you.');
    err.statusCode = 403;
    throw err;
  }

  // Valid transition statuses: 'accepted' or 'rework_required' -> 'in_progress'
  if (!['accepted', 'rework_required'].includes(assignment.status)) {
    const err = new Error(`Cannot start assignment with status '${assignment.status}'. Only assignments in 'accepted' or 'rework_required' status can be started.`);
    err.statusCode = 409;
    throw err;
  }

  const startedAt = new Date();
  const oldStatus = assignment.status;

  const updatedAssignment = await Assignment.findByIdAndUpdate(
    assignment._id,
    {
      $set: {
        status: 'in_progress',
        startedAt
      }
    },
    { returnDocument: 'after' }
  );

  await IncidentAudit.create({
    incidentId: assignment.incidentId,
    actorId: workerId,
    actorRole: user.role,
    action: 'assignment_started',
    beforeState: { status: oldStatus },
    afterState: { status: 'in_progress', startedAt },
    reason: `Field worker ${user.name || user.email} started work on assignment ${assignment.assignmentReferenceId}`
  });

  return updatedAssignment;
};

/**
 * Field worker submits completion and resolution evidence.
 * @param {string} assignmentId
 * @param {Object} data - { summary, beforeImages, afterImages }
 * @param {Object} user - Authenticated field_worker user
 * @returns {Promise<Object>} { assignment, resolution }
 */
const submitResolution = async (assignmentId, data, user) => {
  const { summary, beforeImages, afterImages } = data;

  if (!assignmentId || !mongoose.Types.ObjectId.isValid(assignmentId)) {
    const err = new Error('Invalid assignment ID');
    err.statusCode = 400;
    throw err;
  }

  const assignment = await Assignment.findById(assignmentId);
  if (!assignment) {
    const err = new Error(`Assignment not found with ID: ${assignmentId}`);
    err.statusCode = 404;
    throw err;
  }

  // Authorization: Only the assigned worker can submit completion
  const workerId = user._id || user.id;
  if (!assignment.assignedWorkerId || assignment.assignedWorkerId.toString() !== workerId.toString()) {
    const err = new Error('Access denied. You can only submit resolution for assignments assigned to you.');
    err.statusCode = 403;
    throw err;
  }

  // Valid status for completion: must be 'in_progress' (or 'rework_required', 'accepted')
  if (!['in_progress', 'rework_required', 'accepted'].includes(assignment.status)) {
    const err = new Error(`Cannot submit resolution for assignment with status '${assignment.status}'. Work must be active or in-progress.`);
    err.statusCode = 409;
    throw err;
  }

  if (!summary || typeof summary !== 'string' || !summary.trim()) {
    const err = new Error('Resolution summary is required');
    err.statusCode = 400;
    throw err;
  }

  if (summary.trim().length > 2000) {
    const err = new Error('Summary cannot exceed 2000 characters');
    err.statusCode = 400;
    throw err;
  }

  // Prevent duplicate resolution submissions
  const existingResolution = await Resolution.findOne({
    assignmentId: assignment._id,
    verificationStatus: { $in: ['pending_supervisor', 'verified'] }
  });

  if (existingResolution) {
    const err = new Error('A resolution has already been submitted for this assignment and is pending or verified');
    err.statusCode = 409;
    throw err;
  }

  const completedAt = new Date();
  const oldStatus = assignment.status;

  const transactionalWork = async (session) => {
    const resolutionDoc = new Resolution({
      incidentId: assignment.incidentId,
      assignmentId: assignment._id,
      submittedBy: workerId,
      summary: summary.trim(),
      beforeImages: Array.isArray(beforeImages) ? beforeImages : [],
      afterImages: Array.isArray(afterImages) ? afterImages : [],
      verificationStatus: 'pending_supervisor',
      citizenFeedback: { status: 'pending' },
      closureStatus: 'open'
    });

    await resolutionDoc.save({ session });

    const updatedAssignment = await Assignment.findByIdAndUpdate(
      assignment._id,
      {
        $set: {
          status: 'work_completed',
          completedAt
        }
      },
      { returnDocument: 'after', session }
    );

    await IncidentAudit.create(
      [
        {
          incidentId: assignment.incidentId,
          actorId: workerId,
          actorRole: user.role,
          action: 'work_submitted',
          beforeState: { status: oldStatus },
          afterState: {
            assignmentStatus: 'work_completed',
            resolutionId: resolutionDoc._id,
            verificationStatus: 'pending_supervisor',
            completedAt
          },
          reason: `Field worker ${user.name || user.email} submitted work completion and resolution evidence`
        }
      ],
      { session }
    );

    return {
      assignment: updatedAssignment,
      resolution: resolutionDoc
    };
  };

  const fallbackWork = async () => {
    const resolutionDoc = new Resolution({
      incidentId: assignment.incidentId,
      assignmentId: assignment._id,
      submittedBy: workerId,
      summary: summary.trim(),
      beforeImages: Array.isArray(beforeImages) ? beforeImages : [],
      afterImages: Array.isArray(afterImages) ? afterImages : [],
      verificationStatus: 'pending_supervisor',
      citizenFeedback: { status: 'pending' },
      closureStatus: 'open'
    });

    await resolutionDoc.save();

    try {
      const updatedAssignment = await Assignment.findByIdAndUpdate(
        assignment._id,
        {
          $set: {
            status: 'work_completed',
            completedAt
          }
        },
        { returnDocument: 'after' }
      );

      await IncidentAudit.create({
        incidentId: assignment.incidentId,
        actorId: workerId,
        actorRole: user.role,
        action: 'work_submitted',
        beforeState: { status: oldStatus },
        afterState: {
          assignmentStatus: 'work_completed',
          resolutionId: resolutionDoc._id,
          verificationStatus: 'pending_supervisor',
          completedAt
        },
        reason: `Field worker ${user.name || user.email} submitted work completion and resolution evidence`
      });

      return {
        assignment: updatedAssignment,
        resolution: resolutionDoc
      };
    } catch (err) {
      // Compensate: Delete created resolution and revert assignment state
      await Resolution.deleteOne({ _id: resolutionDoc._id }).catch(() => {});
      await Assignment.findByIdAndUpdate(
        assignment._id,
        {
          $set: {
            status: oldStatus,
            completedAt: assignment.completedAt || null
          }
        }
      ).catch(() => {});
      throw err;
    }
  };

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

/**
 * Retrieves all assignments for a specific incident.
 * @param {string} incidentId
 * @returns {Promise<Array>}
 */
const getIncidentAssignments = async (incidentId) => {
  if (!incidentId || !mongoose.Types.ObjectId.isValid(incidentId)) {
    const err = new Error('Invalid incident ID');
    err.statusCode = 400;
    throw err;
  }

  const assignments = await Assignment.find({ incidentId })
    .sort({ createdAt: -1 })
    .populate('assignedWorkerId', 'name email role')
    .populate('assignedBy', 'name email role')
    .lean();

  // Attach resolutions if available
  const assignmentIds = assignments.map((a) => a._id);
  const resolutions = await Resolution.find({ assignmentId: { $in: assignmentIds } })
    .populate('submittedBy', 'name email role')
    .populate('verifiedBy', 'name email role')
    .lean();

  const resolutionMap = new Map(resolutions.map((r) => [r.assignmentId.toString(), r]));

  return assignments.map((a) => ({
    ...a,
    resolution: resolutionMap.get(a._id.toString()) || null
  }));
};

module.exports = {
  createAssignment,
  getWorkerAssignments,
  getAssignmentById,
  acceptAssignment,
  startAssignment,
  submitResolution,
  getIncidentAssignments
};
