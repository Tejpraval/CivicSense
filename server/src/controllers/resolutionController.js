const resolutionService = require('../services/resolutionService');

/**
 * GET /api/resolutions/pending
 * Retrieves resolutions waiting for supervisor verification.
 * Allowed: supervisor, authority, admin
 */
const getPendingResolutions = async (req, res, next) => {
  try {
    const { department, priority, page, limit } = req.query;

    const result = await resolutionService.getPendingResolutions(
      { department, priority },
      { page, limit }
    );

    res.status(200).json({
      success: true,
      data: result.resolutions,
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
 * GET /api/resolutions/:id
 * Retrieves a single resolution with incident, assignment, and audit trail.
 * Allowed: supervisor, authority, admin, submitting field_worker
 */
const getResolutionById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await resolutionService.getResolutionById(id, req.user);

    res.status(200).json({
      success: true,
      data: {
        resolution: result.resolution,
        incident: result.incident,
        assignment: result.assignment,
        auditTrail: result.auditTrail
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/resolutions/:id/verify
 * Supervisor / Authority verifies completed resolution and marks Incident as resolved.
 * Allowed: supervisor, authority, admin
 */
const verifyResolution = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { verificationNotes } = req.body;

    const result = await resolutionService.verifyResolution(
      id,
      { verificationNotes },
      req.user
    );

    res.status(200).json({
      success: true,
      message: 'Resolution verified successfully and incident marked as resolved',
      data: {
        resolution: result.resolution,
        incident: result.incident
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/resolutions/:id/reject
 * Supervisor / Authority rejects resolution and dispatches assignment back for rework.
 * Allowed: supervisor, authority, admin
 */
const rejectResolution = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const result = await resolutionService.rejectResolution(
      id,
      { reason },
      req.user
    );

    res.status(200).json({
      success: true,
      message: 'Resolution rejected and assignment dispatched for rework',
      data: {
        resolution: result.resolution,
        assignment: result.assignment
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPendingResolutions,
  getResolutionById,
  verifyResolution,
  rejectResolution
};
