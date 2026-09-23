const incidentService = require('../services/incidentService');

/**
 * GET /api/incidents/candidates/:reportId
 * Retrieves spatial/temporal candidate reports and ranks them with AI similarity scoring
 */
const getCandidates = async (req, res, next) => {
  try {
    const { reportId } = req.params;
    const { maxDistanceMeters, maxAgeDays, limit, minScoreThreshold } = req.query;

    const result = await incidentService.getCandidatesForReport(reportId, {
      maxDistanceMeters,
      maxAgeDays,
      limit,
      minScoreThreshold
    });

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents
 * Creates a new Incident from a primary citizen report (Human-in-the-loop action)
 */
const createIncident = async (req, res, next) => {
  try {
    const {
      primaryReportId,
      title,
      category,
      priority,
      assignedDepartment,
      address,
      coordinates
    } = req.body;

    const incident = await incidentService.createIncident(
      {
        primaryReportId,
        title,
        category,
        priority,
        assignedDepartment,
        address,
        coordinates
      },
      req.user
    );

    res.status(201).json({
      success: true,
      data: incident,
      message: 'Incident created successfully'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/incidents
 * Lists incidents with filtering and pagination
 */
const getIncidents = async (req, res, next) => {
  try {
    const { status, category, priority, referenceId, page, limit } = req.query;

    const result = await incidentService.getIncidents(
      { status, category, priority, referenceId },
      { page, limit }
    );

    res.status(200).json({
      success: true,
      data: result.incidents,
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
 * GET /api/incidents/:id
 * Retrieves an incident by ID with linked reports and audit trail
 */
const getIncidentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await incidentService.getIncidentById(id);

    res.status(200).json({
      success: true,
      data: result.incident,
      auditTrail: result.auditTrail
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents/:id/link
 * Links a citizen report to an incident
 */
const linkReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reportId, reason } = req.body;

    if (!reportId) {
      return res.status(400).json({
        success: false,
        error: 'reportId is required in request body'
      });
    }

    const updatedIncident = await incidentService.linkReportToIncident(id, reportId, req.user, reason);

    res.status(200).json({
      success: true,
      data: updatedIncident,
      message: `Report ${reportId} linked to incident ${id} successfully`
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents/:id/unlink
 * Unlinks a citizen report from an incident
 */
const unlinkReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reportId, reason } = req.body;

    if (!reportId) {
      return res.status(400).json({
        success: false,
        error: 'reportId is required in request body'
      });
    }

    const updatedIncident = await incidentService.unlinkReportFromIncident(id, reportId, req.user, reason);

    res.status(200).json({
      success: true,
      data: updatedIncident,
      message: `Report ${reportId} unlinked from incident ${id} successfully`
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/incidents/:id/status
 * Updates incident status (preserves Report independence)
 */
const updateStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;

    if (!status) {
      return res.status(400).json({
        success: false,
        error: 'status is required in request body'
      });
    }

    const updatedIncident = await incidentService.updateIncidentStatus(id, status, req.user, reason);

    res.status(200).json({
      success: true,
      data: updatedIncident,
      message: `Incident status updated to ${status}`
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/incidents/:id/priority
 * Updates incident priority
 */
const updatePriority = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { priority, reason } = req.body;

    if (!priority) {
      return res.status(400).json({
        success: false,
        error: 'priority is required in request body'
      });
    }

    const updatedIncident = await incidentService.updateIncidentPriority(id, priority, req.user, reason);

    res.status(200).json({
      success: true,
      data: updatedIncident,
      message: `Incident priority updated to ${priority}`
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCandidates,
  createIncident,
  getIncidents,
  getIncidentById,
  linkReport,
  unlinkReport,
  updateStatus,
  updatePriority
};
