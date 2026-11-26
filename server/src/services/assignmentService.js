const mongoose = require('mongoose');
const path = require('path');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const Incident = require('../models/Incident');
const IncidentAudit = require('../models/IncidentAudit');
const User = require('../models/User');
const { generateAssignmentReferenceId } = require('../models/Assignment');
const { cleanupUploadedFiles } = require('../middleware/upload');
const {
  notifyWorkDispatched,
  notifyAssignmentAccepted,
  notifyWorkStarted,
  notifyResolutionSubmitted
} = require('./notificationService');

const DEPARTMENT_CANONICAL_ALIASES = {
  'electrical & lighting': 'electrical_lighting',
  'electrical & street lighting': 'electrical_lighting',
  'water supply & sewage': 'water_drainage',
  'water supply & drainage': 'water_drainage',
  'general administration': 'general_works',
  'general civic works': 'general_works'
};

const normalizeDepartmentKey = (dept) => {
  const clean = (dept || '').trim().toLowerCase();
  return DEPARTMENT_CANONICAL_ALIASES[clean] || clean;
};

const areDepartmentsCompatible = (deptA, deptB) => {
  return normalizeDepartmentKey(deptA) === normalizeDepartmentKey(deptB);
};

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
  const {
    department,
    assignedWorkerId,
    priority,
    instructions,
    scheduledDate,
    dueDate,
    crossDepartmentOverride,
    crossDepartmentReason
  } = data;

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

    if (worker.isActive === false) {
      const err = new Error(`Cannot dispatch assignment to deactivated or suspended worker ${worker.name}`);
      err.statusCode = 422;
      throw err;
    }
  }

  const assignedDepartment = (incident.assignedDepartment || department || '').trim();
  if (!assignedDepartment) {
    const err = new Error('Department is required to create an assignment');
    err.statusCode = 400;
    throw err;
  }

  // Department compatibility check between assigned worker and target department
  let isCrossDepartment = false;
  let normalizedOverrideReason = null;

  if (worker && worker.department) {
    if (!areDepartmentsCompatible(worker.department, assignedDepartment)) {
      isCrossDepartment = true;
      if (!crossDepartmentOverride) {
        const err = new Error(
          `Department mismatch: Worker '${worker.name}' belongs to '${worker.department}', but work order requires '${assignedDepartment}'. Cross-department dispatch requires an explicit override and operational reason (minimum 10 characters).`
        );
        err.statusCode = 422;
        throw err;
      }

      if (
        !crossDepartmentReason ||
        typeof crossDepartmentReason !== 'string' ||
        crossDepartmentReason.trim().length < 10
      ) {
        const err = new Error(
          'Cross-department dispatch requires an operational override reason of at least 10 characters'
        );
        err.statusCode = 400;
        throw err;
      }

      if (crossDepartmentReason.trim().length > 2000) {
        const err = new Error('Cross-department override reason cannot exceed 2000 characters');
        err.statusCode = 400;
        throw err;
      }

      normalizedOverrideReason = crossDepartmentReason.trim();
    }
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

  const auditReason = isCrossDepartment
    ? `Work order dispatched to ${worker.name} (Cross-department override: ${normalizedOverrideReason})`
    : `Work order dispatched to ${worker ? worker.name : assignedDepartment}`;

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
      dueDate: dueDate ? new Date(dueDate) : null,
      crossDepartmentOverride: isCrossDepartment,
      crossDepartmentReason: normalizedOverrideReason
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
            dueDate: assignmentDoc.dueDate,
            crossDepartmentOverride: assignmentDoc.crossDepartmentOverride,
            crossDepartmentReason: assignmentDoc.crossDepartmentReason
          },
          reason: auditReason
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
      dueDate: dueDate ? new Date(dueDate) : null,
      crossDepartmentOverride: isCrossDepartment,
      crossDepartmentReason: normalizedOverrideReason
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
          dueDate: assignmentDoc.dueDate,
          crossDepartmentOverride: assignmentDoc.crossDepartmentOverride,
          crossDepartmentReason: assignmentDoc.crossDepartmentReason
        },
        reason: auditReason
      });

      return assignmentDoc;
    } catch (err) {
      // Compensate / Rollback
      await Assignment.deleteOne({ _id: assignmentDoc._id });
      throw err;
    }
  };

  const createdAssignment = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notification to assigned field worker (non-blocking)
  try {
    await notifyWorkDispatched({
      assignment: createdAssignment,
      incident,
      worker,
      assignedBy: user
    });
  } catch (err) {
    console.error('[NotificationService] Work dispatched notification failed:', err.message);
  }

  return createdAssignment;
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

  // Trigger persisted notification to assigning supervisor (non-blocking)
  try {
    await notifyAssignmentAccepted({
      assignment: updatedAssignment,
      actor: user
    });
  } catch (err) {
    console.error('[NotificationService] Assignment accepted notification failed:', err.message);
  }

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

  // Trigger persisted notification to citizens linked to affected incident (non-blocking)
  try {
    await notifyWorkStarted({
      assignment: updatedAssignment,
      actor: user
    });
  } catch (err) {
    console.error('[NotificationService] Work started notification failed:', err.message);
  }

  return updatedAssignment;
};

/**
 * Field worker uploads draft Before / After evidence to an active assignment.
 * @param {string} assignmentId
 * @param {Object} data - { type: 'before'|'after', caption: string, files: Array }
 * @param {Object} user - Authenticated user (field_worker or admin)
 * @returns {Promise<Object>} { assignmentId, type, uploadedImages }
 */
const uploadDraftEvidence = async (assignmentId, data, user) => {
  const { type, caption, files } = data;

  try {
    if (user && user.isActive === false) {
      const err = new Error('Access denied. Account is inactive.');
      err.statusCode = 403;
      throw err;
    }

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

    // Authorization: Assigned worker or admin
    const workerId = user._id || user.id;
    const isAssignedWorker = assignment.assignedWorkerId && assignment.assignedWorkerId.toString() === workerId.toString();
    const isAdmin = user.role === 'admin';

    if (!isAssignedWorker && !isAdmin) {
      const err = new Error('Access denied. You can only upload evidence to assignments assigned to you.');
      err.statusCode = 403;
      throw err;
    }

    // State check: Must be in_progress or rework_required
    if (!['in_progress', 'rework_required'].includes(assignment.status)) {
      const err = new Error(`Cannot upload evidence for assignment with status '${assignment.status}'. Assignment must be 'in_progress' or 'rework_required'.`);
      err.statusCode = 409;
      throw err;
    }

    // Validate type
    if (!type || !['before', 'after'].includes(type.toLowerCase())) {
      const err = new Error("Evidence type must be either 'before' or 'after'");
      err.statusCode = 400;
      throw err;
    }

    const targetType = type.toLowerCase();
    const draftField = targetType === 'before' ? 'beforeImages' : 'afterImages';

    if (!files || !Array.isArray(files) || files.length === 0) {
      const err = new Error('At least one evidence image is required');
      err.statusCode = 400;
      throw err;
    }

    assignment.evidenceDraft = assignment.evidenceDraft || { beforeImages: [], afterImages: [] };
    const existingImages = assignment.evidenceDraft[draftField] || [];

    if (existingImages.length + files.length > 3) {
      const err = new Error(`Exceeded maximum limit of 3 ${targetType} images (currently ${existingImages.length}, attempting to add ${files.length})`);
      err.statusCode = 400;
      throw err;
    }

    // Determine current cycle for distinguishing evidence across rework cycles
    const previousResolution = await Resolution.findOne({
      assignmentId: assignment._id
    }).sort({ createdAt: -1 });
    const currentCycle = previousResolution ? (previousResolution.currentCycle + 1) : 1;

    const newEvidenceImages = files.map((file) => ({
      url: `/api/assignments/${assignmentId}/evidence/${file.filename}`,
      filename: file.filename,
      originalName: file.originalName || file.filename,
      mimeType: file.mimeType || 'image/webp',
      size: file.size || 0,
      dimensions: file.dimensions || { width: null, height: null },
      caption: caption ? String(caption).trim().substring(0, 500) : (file.caption || null),
      uploadedAt: new Date(),
      cycle: currentCycle
    }));

    assignment.evidenceDraft[draftField] = [...existingImages, ...newEvidenceImages];
    await assignment.save();

    return {
      assignmentId: assignment._id,
      type: targetType,
      uploadedImages: newEvidenceImages,
      evidenceDraft: assignment.evidenceDraft,
      uploadedCount: newEvidenceImages.length
    };
  } catch (error) {
    if (files && Array.isArray(files) && files.length > 0) {
      await cleanupUploadedFiles(files);
    }
    throw error;
  }
};

/**
 * Field worker submits completion and resolution evidence.
 * Atomically transfers draft evidence into Resolution.currentSubmission and clears evidenceDraft.
 * @param {string} assignmentId
 * @param {Object} data - { summary, beforeImages, afterImages }
 * @param {Object} user - Authenticated field_worker user
 * @returns {Promise<Object>} { assignment, resolution }
 */
const submitResolution = async (assignmentId, data, user) => {
  const { summary, beforeImages, afterImages } = data;

  if (user && user.isActive === false) {
    const err = new Error('Access denied. Account is inactive.');
    err.statusCode = 403;
    throw err;
  }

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

  // Prevent resubmission if assignment is already work_completed
  if (assignment.status === 'work_completed') {
    const err = new Error('Resolution has already been submitted for this assignment and is pending verification');
    err.statusCode = 409;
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

  // Prevent duplicate pending/verified resolution submissions
  const existingPendingResolution = await Resolution.findOne({
    assignmentId: assignment._id,
    verificationStatus: { $in: ['pending_supervisor', 'verified'] }
  });

  if (existingPendingResolution) {
    const err = new Error('A resolution has already been submitted for this assignment and is pending or verified');
    err.statusCode = 409;
    throw err;
  }

  // Check for previous rejected resolution to determine cycle
  const previousResolution = await Resolution.findOne({
    assignmentId: assignment._id
  }).sort({ createdAt: -1 });

  const currentCycle = previousResolution ? (previousResolution.currentCycle + 1) : 1;
  const historyToPreserve = previousResolution ? (previousResolution.submissionHistory || []) : [];

  // Collect all trusted evidence records for this assignment & resolution history
  const trustedEvidenceMap = new Map();
  const collectTrustedEvidence = (imagesList) => {
    if (!Array.isArray(imagesList)) return;
    for (const img of imagesList) {
      if (!img) continue;
      const fn = img.filename || (img.url ? path.basename(img.url.split('?')[0]) : null);
      if (fn) {
        trustedEvidenceMap.set(fn, img);
        if (img.url) {
          trustedEvidenceMap.set(img.url, img);
        }
      }
    }
  };

  collectTrustedEvidence(assignment.evidenceDraft?.beforeImages);
  collectTrustedEvidence(assignment.evidenceDraft?.afterImages);
  if (previousResolution) {
    collectTrustedEvidence(previousResolution.beforeImages);
    collectTrustedEvidence(previousResolution.afterImages);
    if (Array.isArray(previousResolution.submissionHistory)) {
      for (const hist of previousResolution.submissionHistory) {
        collectTrustedEvidence(hist.beforeImages);
        collectTrustedEvidence(hist.afterImages);
      }
    }
  }

  // Validate evidence references against substitution / cross-assignment access / traversal / unverified files
  const validateEvidenceReference = (img, label) => {
    if (!img) return;
    const url = typeof img === 'string' ? img : (img.url || '');
    if (!url) return;

    let decodedUrl = url;
    try {
      decodedUrl = decodeURIComponent(url);
    } catch (e) {
      const err = new Error(`Invalid ${label} evidence URL: Malformed URL encoding`);
      err.statusCode = 400;
      throw err;
    }

    if (
      decodedUrl.includes('..') ||
      decodedUrl.includes('\\') ||
      decodedUrl.includes('\0') ||
      url.includes('..') ||
      url.includes('\\')
    ) {
      const err = new Error(`Invalid ${label} evidence URL: Path traversal characters are not permitted`);
      err.statusCode = 400;
      throw err;
    }

    // If referencing draft assignment evidence endpoint, ensure it matches this assignment and exists in draft
    const assignmentMatch = decodedUrl.match(/\/api\/assignments\/([a-f0-9]{24})\/evidence\/([^/?#]+)/i);
    if (assignmentMatch) {
      if (assignmentMatch[1] !== assignment._id.toString()) {
        const err = new Error(`Forbidden: ${label} evidence reference does not belong to this assignment`);
        err.statusCode = 403;
        throw err;
      }

      const targetFilename = assignmentMatch[2];
      const trustedRecord =
        trustedEvidenceMap.get(targetFilename) ||
        trustedEvidenceMap.get(url) ||
        trustedEvidenceMap.get(decodedUrl);

      if (!trustedRecord) {
        const err = new Error(`Forbidden: ${label} evidence file '${targetFilename}' was not uploaded to this assignment`);
        err.statusCode = 403;
        throw err;
      }
    }

    // If referencing existing resolution images, ensure it belongs to previous resolution of this assignment
    const resolutionMatch = decodedUrl.match(/\/api\/resolutions\/([a-f0-9]{24})\/(images|evidence)\/([^/?#]+)/i);
    if (resolutionMatch) {
      if (!previousResolution || resolutionMatch[1] !== previousResolution._id.toString()) {
        const err = new Error(`Forbidden: ${label} evidence reference does not belong to this resolution`);
        err.statusCode = 403;
        throw err;
      }

      const targetFilename = resolutionMatch[3];
      const trustedRecord =
        trustedEvidenceMap.get(targetFilename) ||
        trustedEvidenceMap.get(url) ||
        trustedEvidenceMap.get(decodedUrl);

      if (!trustedRecord) {
        const err = new Error(`Forbidden: ${label} evidence file '${targetFilename}' was not found in resolution history`);
        err.statusCode = 403;
        throw err;
      }
    }
  };

  if (Array.isArray(beforeImages)) {
    beforeImages.forEach((img) => validateEvidenceReference(img, 'before'));
  }
  if (Array.isArray(afterImages)) {
    afterImages.forEach((img) => validateEvidenceReference(img, 'after'));
  }

  // Pre-determine target resolution ID so evidence image URLs reference canonical endpoint
  const targetResolutionId = previousResolution ? previousResolution._id : new mongoose.Types.ObjectId();

  // Determine evidence images: Payload images take precedence, fallback to draft
  const normalizeEvidenceImage = (img) => {
    if (!img) return null;
    const url = typeof img === 'string' ? img : (img.url || '');
    const filename =
      (typeof img === 'object' && img.filename) ||
      (url ? path.basename(url.split('?')[0]) : `evidence-${new mongoose.Types.ObjectId().toString()}.webp`);
    const trusted = trustedEvidenceMap.get(filename) || trustedEvidenceMap.get(url) || null;
    const finalFilename = (trusted && trusted.filename) || filename;

    return {
      url: `/api/resolutions/${targetResolutionId}/images/${finalFilename}`,
      filename: finalFilename,
      originalName: (trusted && trusted.originalName) || (typeof img === 'object' && img.originalName) || finalFilename,
      mimeType: (trusted && trusted.mimeType) || (typeof img === 'object' && img.mimeType) || 'image/webp',
      size: (trusted && trusted.size !== undefined && trusted.size !== null) ? trusted.size : ((typeof img === 'object' && img.size) || 0),
      dimensions: (trusted && trusted.dimensions) || (typeof img === 'object' && img.dimensions) || { width: null, height: null },
      caption: (typeof img === 'object' && img.caption) || (trusted && trusted.caption) || null,
      uploadedAt: (trusted && trusted.uploadedAt) || (typeof img === 'object' && img.uploadedAt) || new Date(),
      cycle: (typeof img === 'object' && img.cycle) || (trusted && trusted.cycle) || currentCycle
    };
  };

  let rawBefore = (Array.isArray(beforeImages) && beforeImages.length > 0)
    ? beforeImages
    : (assignment.evidenceDraft?.beforeImages || []);

  let rawAfter = (Array.isArray(afterImages) && afterImages.length > 0)
    ? afterImages
    : (assignment.evidenceDraft?.afterImages || []);

  // In rework cycle, if new before images were not re-uploaded, carry forward previous cycle's before evidence
  if ((!rawBefore || rawBefore.length === 0) && previousResolution?.beforeImages?.length > 0) {
    rawBefore = previousResolution.beforeImages;
  }

  const finalBeforeImages = rawBefore.map(normalizeEvidenceImage).filter(Boolean);
  const finalAfterImages = rawAfter.map(normalizeEvidenceImage).filter(Boolean);

  const isEvidenceWorkflowActive =
    beforeImages !== undefined ||
    afterImages !== undefined ||
    Boolean(
      assignment.evidenceDraft &&
      ((assignment.evidenceDraft.beforeImages && assignment.evidenceDraft.beforeImages.length > 0) ||
       (assignment.evidenceDraft.afterImages && assignment.evidenceDraft.afterImages.length > 0))
    );

  if (isEvidenceWorkflowActive && (finalBeforeImages.length === 0 || finalAfterImages.length === 0)) {
    const err = new Error('Both before and after evidence images are required to submit a resolution');
    err.statusCode = 400;
    throw err;
  }

  const completedAt = new Date();
  const oldStatus = assignment.status;
  const oldDraft = assignment.evidenceDraft ? JSON.parse(JSON.stringify(assignment.evidenceDraft)) : { beforeImages: [], afterImages: [] };

  const transactionalWork = async (session) => {
    let resolutionDoc;
    if (previousResolution) {
      // Re-use and update existing resolution record across rework cycles
      resolutionDoc = await Resolution.findByIdAndUpdate(
        previousResolution._id,
        {
          $set: {
            summary: summary.trim(),
            beforeImages: finalBeforeImages,
            afterImages: finalAfterImages,
            currentCycle,
            currentSubmission: {
              cycle: currentCycle,
              summary: summary.trim(),
              beforeImages: finalBeforeImages,
              afterImages: finalAfterImages,
              aiVerificationAssistance: {},
              submittedAt: completedAt
            },
            submissionHistory: historyToPreserve,
            verificationStatus: 'pending_supervisor',
            verifiedBy: null,
            verifiedAt: null,
            verificationNotes: null
          }
        },
        { returnDocument: 'after', session }
      );
    } else {
      resolutionDoc = new Resolution({
        _id: targetResolutionId,
        incidentId: assignment.incidentId,
        assignmentId: assignment._id,
        submittedBy: workerId,
        summary: summary.trim(),
        beforeImages: finalBeforeImages,
        afterImages: finalAfterImages,
        currentCycle,
        currentSubmission: {
          cycle: currentCycle,
          summary: summary.trim(),
          beforeImages: finalBeforeImages,
          afterImages: finalAfterImages,
          aiVerificationAssistance: {},
          submittedAt: completedAt
        },
        submissionHistory: [],
        verificationStatus: 'pending_supervisor',
        citizenFeedback: { status: 'pending' },
        closureStatus: 'open'
      });
      await resolutionDoc.save({ session });
    }

    const updatedAssignment = await Assignment.findByIdAndUpdate(
      assignment._id,
      {
        $set: {
          status: 'work_completed',
          completedAt,
          'evidenceDraft.beforeImages': [],
          'evidenceDraft.afterImages': []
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
            cycle: currentCycle,
            completedAt
          },
          reason: `Field worker ${user.name || user.email} submitted work completion and resolution evidence (Cycle ${currentCycle})`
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
    let resolutionDoc;
    if (previousResolution) {
      resolutionDoc = await Resolution.findByIdAndUpdate(
        previousResolution._id,
        {
          $set: {
            summary: summary.trim(),
            beforeImages: finalBeforeImages,
            afterImages: finalAfterImages,
            currentCycle,
            currentSubmission: {
              cycle: currentCycle,
              summary: summary.trim(),
              beforeImages: finalBeforeImages,
              afterImages: finalAfterImages,
              aiVerificationAssistance: {},
              submittedAt: completedAt
            },
            submissionHistory: historyToPreserve,
            verificationStatus: 'pending_supervisor',
            verifiedBy: null,
            verifiedAt: null,
            verificationNotes: null
          }
        },
        { returnDocument: 'after' }
      );
    } else {
      resolutionDoc = new Resolution({
        _id: targetResolutionId,
        incidentId: assignment.incidentId,
        assignmentId: assignment._id,
        submittedBy: workerId,
        summary: summary.trim(),
        beforeImages: finalBeforeImages,
        afterImages: finalAfterImages,
        currentCycle,
        currentSubmission: {
          cycle: currentCycle,
          summary: summary.trim(),
          beforeImages: finalBeforeImages,
          afterImages: finalAfterImages,
          aiVerificationAssistance: {},
          submittedAt: completedAt
        },
        submissionHistory: [],
        verificationStatus: 'pending_supervisor',
        citizenFeedback: { status: 'pending' },
        closureStatus: 'open'
      });
      await resolutionDoc.save();
    }

    try {
      const updatedAssignment = await Assignment.findByIdAndUpdate(
        assignment._id,
        {
          $set: {
            status: 'work_completed',
            completedAt,
            'evidenceDraft.beforeImages': [],
            'evidenceDraft.afterImages': []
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
          cycle: currentCycle,
          completedAt
        },
        reason: `Field worker ${user.name || user.email} submitted work completion and resolution evidence (Cycle ${currentCycle})`
      });

      return {
        assignment: updatedAssignment,
        resolution: resolutionDoc
      };
    } catch (err) {
      // Compensate: Delete newly created resolution (or revert updated resolution) and preserve draft
      if (!previousResolution) {
        await Resolution.deleteOne({ _id: resolutionDoc._id }).catch(() => {});
      }
      await Assignment.findByIdAndUpdate(
        assignment._id,
        {
          $set: {
            status: oldStatus,
            completedAt: assignment.completedAt || null,
            evidenceDraft: oldDraft
          }
        }
      ).catch(() => {});
      throw err;
    }
  };

  const result = await executeWithTransactionOrFallback(transactionalWork, fallbackWork);

  // Trigger persisted notification to assigning supervisor (non-blocking)
  try {
    await notifyResolutionSubmitted({
      assignment: result.assignment,
      resolution: result.resolution,
      actor: user
    });
  } catch (err) {
    console.error('[NotificationService] Resolution submitted notification failed:', err.message);
  }

  return result;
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
  uploadDraftEvidence,
  submitResolution,
  getIncidentAssignments
};
