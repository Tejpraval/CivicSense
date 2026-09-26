const path = require('path');
const fs = require('fs');
const Resolution = require('../models/Resolution');
const Report = require('../models/Report');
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
 * Allowed: supervisor, authority, admin, submitting field_worker, citizen with linked report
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
 * GET /api/resolutions/report/:reportId
 * Retrieves the active resolution for a given report.
 * Allowed: authenticated citizen owner, supervisor, authority, admin
 */
const getResolutionForReport = async (req, res, next) => {
  try {
    const { reportId } = req.params;
    const result = await resolutionService.getResolutionForReport(reportId, req.user);

    res.status(200).json({
      success: true,
      data: {
        resolution: result.resolution,
        incident: result.incident,
        message: result.message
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

/**
 * POST /api/resolutions/:id/confirm
 * Citizen confirms verified resolution and closes it.
 * Allowed: citizen only
 */
const confirmResolution = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { feedbackRating, comments } = req.body;

    const result = await resolutionService.confirmResolution(
      id,
      { feedbackRating, comments },
      req.user
    );

    res.status(200).json({
      success: true,
      message: 'Resolution confirmed successfully and officially closed',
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
 * POST /api/resolutions/:id/dispute
 * Citizen disputes verified resolution, returning incident to investigating.
 * Allowed: citizen only
 */
const disputeResolution = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { disputeReason } = req.body;

    const result = await resolutionService.disputeResolution(
      id,
      { disputeReason },
      req.user
    );

    res.status(200).json({
      success: true,
      message: 'Resolution disputed and incident returned to investigation',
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
 * GET /api/resolutions/:id/images/:filename
 * Serves authenticated submitted and historical resolution evidence images.
 * Allowed: submitting field_worker, supervisor, authority, admin, citizen with linked report
 */
const getResolutionImage = async (req, res, next) => {
  try {
    const { id, filename } = req.params;

    // Path traversal defense
    const safeFilename = path.basename(filename);
    if (!safeFilename || safeFilename !== filename || safeFilename.includes('..')) {
      return res.status(400).json({
        success: false,
        error: 'Invalid filename or path traversal detected'
      });
    }

    if (!/^[a-zA-Z0-9._-]+$/.test(safeFilename)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid filename format'
      });
    }

    const resolution = await Resolution.findById(id);
    if (!resolution) {
      return res.status(404).json({
        success: false,
        error: 'Resolution not found'
      });
    }

    // RBAC: Submitting worker, municipal supervisor/authority/admin, or citizen with linked report
    const isSubmitter = resolution.submittedBy && resolution.submittedBy.toString() === req.user._id.toString();
    const isStaff = ['supervisor', 'authority', 'admin'].includes(req.user.role);
    let isAuthorizedCitizen = false;

    if (req.user.role === 'citizen') {
      const hasLinkedReport = await Report.exists({
        userId: req.user._id || req.user.id,
        incidentId: resolution.incidentId
      });
      if (hasLinkedReport) {
        isAuthorizedCitizen = true;
      }
    }

    if (!isSubmitter && !isStaff && !isAuthorizedCitizen) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to access this resolution evidence.'
      });
    }

    // Verify filename exists in currentSubmission or submissionHistory or root arrays
    const currentBefore = resolution.currentSubmission?.beforeImages || resolution.beforeImages || [];
    const currentAfter = resolution.currentSubmission?.afterImages || resolution.afterImages || [];
    const historicalImages = (resolution.submissionHistory || []).flatMap((h) => [
      ...(h.beforeImages || []),
      ...(h.afterImages || [])
    ]);

    const allImages = [...currentBefore, ...currentAfter, ...historicalImages];

    const matchingImage = allImages.find((img) => {
      if (img.filename === safeFilename) return true;
      if (img.url && path.basename(img.url) === safeFilename) return true;
      return false;
    });

    if (!matchingImage) {
      return res.status(404).json({
        success: false,
        error: 'Image not associated with this resolution'
      });
    }

    const privateDir = path.resolve(__dirname, '../../uploads/private/resolutions');
    const filePath = path.resolve(privateDir, safeFilename);

    if (!filePath.startsWith(privateDir)) {
      return res.status(400).json({
        success: false,
        error: 'Path traversal attempt detected'
      });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        error: 'Resolution image file not found on disk'
      });
    }

    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=86400, no-transform');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return res.sendFile(filePath);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/resolutions/:id/analyze-vision
 * Triggers multimodal Vision AI advisory assessment on resolution Before/After evidence.
 * Allowed: supervisor, authority, admin
 */
const analyzeVision = async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await resolutionService.analyzeResolutionVision(id, req.user);

    res.status(200).json({
      success: true,
      message: result.isDegraded
        ? 'Vision analysis completed with degraded status'
        : 'Vision advisory analysis completed successfully',
      data: {
        resolutionId: result.resolution._id,
        aiVerificationAssistance: result.aiVerificationAssistance
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPendingResolutions,
  getResolutionById,
  getResolutionForReport,
  verifyResolution,
  rejectResolution,
  confirmResolution,
  disputeResolution,
  getResolutionImage,
  analyzeVision
};
