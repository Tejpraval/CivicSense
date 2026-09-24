const assignmentService = require('../services/assignmentService');

/**
 * POST /api/incidents/:id/assignments
 * Dispatches a new work order assignment for an incident.
 * Allowed: authority, supervisor, admin
 */
const createAssignment = async (req, res, next) => {
  try {
    const incidentId = req.params.id || req.params.incidentId;
    const { department, assignedWorkerId, priority, instructions, scheduledDate, dueDate } = req.body;

    const assignment = await assignmentService.createAssignment(
      incidentId,
      {
        department,
        assignedWorkerId,
        priority,
        instructions,
        scheduledDate,
        dueDate
      },
      req.user
    );

    res.status(201).json({
      success: true,
      data: assignment,
      message: 'Assignment created successfully'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/incidents/:id/assignments
 * Lists all assignments for a specific incident.
 * Allowed: authority, supervisor, admin
 */
const getIncidentAssignments = async (req, res, next) => {
  try {
    const incidentId = req.params.id || req.params.incidentId;
    const assignments = await assignmentService.getIncidentAssignments(incidentId);

    res.status(200).json({
      success: true,
      data: assignments
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/assignments/my-tasks
 * Retrieves tasks assigned to the authenticated field worker.
 * Allowed: field_worker
 */
const getMyTasks = async (req, res, next) => {
  try {
    const { status, priority, page, limit } = req.query;

    const result = await assignmentService.getWorkerAssignments(
      req.user,
      { status, priority },
      { page, limit }
    );

    res.status(200).json({
      success: true,
      data: result.assignments,
      pagination: {
        total: result.total,
        page: result.page,
        pages: result.pages
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/assignments/:id
 * Retrieves a single assignment details and resolution status.
 * Allowed: field_worker (assigned only), authority, supervisor, admin
 */
const getAssignmentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await assignmentService.getAssignmentById(id, req.user);

    res.status(200).json({
      success: true,
      data: result.assignment,
      resolution: result.resolution
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/assignments/:id/accept
 * Field worker accepts work order (assigned -> accepted).
 * Allowed: field_worker (assigned worker only)
 */
const acceptAssignment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updatedAssignment = await assignmentService.acceptAssignment(id, req.user);

    res.status(200).json({
      success: true,
      data: updatedAssignment,
      message: 'Assignment accepted'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/assignments/:id/start
 * Field worker starts on-site work execution (accepted -> in_progress).
 * Allowed: field_worker (assigned worker only)
 */
const startAssignment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updatedAssignment = await assignmentService.startAssignment(id, req.user);

    res.status(200).json({
      success: true,
      data: updatedAssignment,
      message: 'Assignment started'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/assignments/:id/resolution
 * Field worker submits work completion and resolution evidence.
 * Allowed: field_worker (assigned worker only)
 */
const submitResolution = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { summary, beforeImages, afterImages } = req.body;

    const result = await assignmentService.submitResolution(
      id,
      { summary, beforeImages, afterImages },
      req.user
    );

    res.status(201).json({
      success: true,
      data: result,
      message: 'Work completed and resolution submitted for verification'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createAssignment,
  getIncidentAssignments,
  getMyTasks,
  getAssignmentById,
  acceptAssignment,
  startAssignment,
  submitResolution
};
