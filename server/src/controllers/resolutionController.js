const path = require('path');
const fs = require('fs');
const Resolution = require('../models/Resolution');
const Report = require('../models/Report');
const Assignment = require('../models/Assignment');
const resolutionService = require('../services/resolutionService');
const storageService = require('../services/storage');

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
 * POST /api/resolutions/:id/confirmation-otp
 * Requests a repair confirmation OTP code for the citizen.
 * Allowed: citizen only
 */
const requestConfirmationOtp = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await resolutionService.requestConfirmationOtp(id, req.user);

    res.status(200).json({
      success: result.success,
      code: result.code,
      message: result.message,
      data: {
        resendAvailableAt: result.resendAvailableAt,
        isDevMode: result.isDevMode,
        ...(result.devOtpCode !== undefined ? { devOtpCode: result.devOtpCode } : {}),
        confirmationCode: result.confirmationCode,
        fallbackAllowed: result.fallbackAllowed,
        deliveryChannel: result.deliveryChannel,
        smsDelivered: result.smsDelivered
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
    const { feedbackRating, comments, otpCode } = req.body;

    const result = await resolutionService.confirmResolution(
      id,
      { feedbackRating, comments, otpCode },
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
 * POST /api/resolutions/:id/worker-confirm
 * Assigned field worker confirms resolution using citizen-presented verification code.
 * Allowed: field_worker only
 */
const confirmResolutionWithWorker = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { comments, otpCode } = req.body;

    const result = await resolutionService.confirmResolutionWithWorker(
      id,
      { comments, otpCode },
      req.user
    );

    res.status(200).json({
      success: true,
      message: 'Resolution confirmed and closed using citizen verification code',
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

    const evidenceImages = (req.files || []).map((file) => ({
      url: `/api/resolutions/${id}/evidence/${file.filename}`,
      filename: file.filename,
      originalName: file.originalName || file.filename,
      mimeType: file.mimetype || 'image/webp',
      size: file.size || 0,
      uploadedAt: new Date()
    }));

    const result = await resolutionService.disputeResolution(
      id,
      { disputeReason, evidenceImages },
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
 * POST /api/resolutions/:id/reopen
 * Citizen requests controlled reopening of a closed resolution for recurring or unaddressed issues.
 * Allowed: citizen only
 */
const reopenResolution = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reopenReason, disputeReason, reason } = req.body;

    const evidenceImages = (req.files || []).map((file) => ({
      url: `/api/resolutions/${id}/evidence/${file.filename}`,
      filename: file.filename,
      originalName: file.originalName || file.filename,
      mimeType: file.mimetype || 'image/webp',
      size: file.size || 0,
      uploadedAt: new Date()
    }));

    const result = await resolutionService.reopenResolution(
      id,
      {
        reopenReason: reopenReason || disputeReason || reason,
        evidenceImages
      },
      req.user
    );

    res.status(200).json({
      success: true,
      message: 'Incident reopened successfully and returned to municipal investigation',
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

    // RBAC: Submitting worker, assigned worker, municipal supervisor/authority/admin, or citizen with linked report
    const isSubmitter = resolution.submittedBy && resolution.submittedBy.toString() === req.user._id.toString();
    const isStaff = ['supervisor', 'authority', 'admin'].includes(req.user.role);
    let isAssignedWorker = false;

    if (req.user.role === 'field_worker' && resolution.assignmentId) {
      const assignment = await Assignment.findById(resolution.assignmentId);
      if (assignment && assignment.assignedWorkerId && assignment.assignedWorkerId.toString() === req.user._id.toString()) {
        isAssignedWorker = true;
      }
    }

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

    if (!isSubmitter && !isAssignedWorker && !isStaff && !isAuthorizedCitizen) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to access this resolution evidence.'
      });
    }

    // Verify filename exists in currentSubmission, submissionHistory, reopeningEvidence, or root arrays
    const currentBefore = resolution.currentSubmission?.beforeImages || resolution.beforeImages || [];
    const currentAfter = resolution.currentSubmission?.afterImages || resolution.afterImages || [];
    const historicalImages = (resolution.submissionHistory || []).flatMap((h) => [
      ...(h.beforeImages || []),
      ...(h.afterImages || [])
    ]);
    const reopeningEvidence = resolution.citizenFeedback?.reopeningEvidence || [];

    const allImages = [...currentBefore, ...currentAfter, ...historicalImages, ...reopeningEvidence];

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

    let fileData = await storageService.getFileStream({
      category: 'resolutions',
      filename: safeFilename
    });

    if (!fileData) {
      fileData = await storageService.getFileStream({
        category: 'reports',
        filename: safeFilename
      });
    }

    if (!fileData) {
      return res.status(404).json({
        success: false,
        error: 'Resolution image file not found'
      });
    }

    res.setHeader('Content-Type', fileData.mimeType || 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=86400, no-transform');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (fileData.size) {
      res.setHeader('Content-Length', fileData.size);
    }

    return fileData.stream.pipe(res);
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
  confirmResolutionWithWorker,
  disputeResolution,
  requestConfirmationOtp,
  reopenResolution,
  getResolutionImage,
  analyzeVision
};

