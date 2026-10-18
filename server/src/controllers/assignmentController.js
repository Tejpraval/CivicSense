const path = require('path');
const fs = require('fs');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const Report = require('../models/Report');
const User = require('../models/User');
const assignmentService = require('../services/assignmentService');
const storageService = require('../services/storage');


/**
 * POST /api/incidents/:id/assignments
 * Dispatches a new work order assignment for an incident.
 * Allowed: authority, supervisor, admin
 */
const createAssignment = async (req, res, next) => {
  try {
    const incidentId = req.params.id || req.params.incidentId;
    const {
      department,
      assignedWorkerId,
      priority,
      instructions,
      scheduledDate,
      dueDate,
      crossDepartmentOverride,
      crossDepartmentReason
    } = req.body;

    const assignment = await assignmentService.createAssignment(
      incidentId,
      {
        department,
        assignedWorkerId,
        priority,
        instructions,
        scheduledDate,
        dueDate,
        crossDepartmentOverride,
        crossDepartmentReason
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

/**
 * POST /api/assignments/:id/evidence
 * Uploads draft Before or After photographic evidence for an active assignment.
 * Allowed: field_worker (assigned worker only), admin
 */
const uploadEvidence = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { type, caption } = req.body;

    const result = await assignmentService.uploadDraftEvidence(
      id,
      { type, caption, files: req.files || [] },
      req.user
    );

    res.status(201).json({
      success: true,
      data: result,
      message: 'Evidence uploaded successfully'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/assignments/:id/evidence/:filename
 * Serves authenticated draft resolution evidence image.
 * Allowed: field_worker (assigned worker only), supervisor, authority, admin
 */
const getDraftEvidenceImage = async (req, res, next) => {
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

    const assignment = await Assignment.findById(id);
    if (!assignment) {
      return res.status(404).json({
        success: false,
        error: 'Assignment not found'
      });
    }

    // 1. Check draft evidence on assignment first
    const draftBefore = assignment.evidenceDraft?.beforeImages || [];
    const draftAfter = assignment.evidenceDraft?.afterImages || [];
    const allDraftImages = [...draftBefore, ...draftAfter];

    const matchingDraftImage = allDraftImages.find((img) => {
      if (img.filename === safeFilename) return true;
      if (img.url && path.basename(img.url.split('?')[0]) === safeFilename) return true;
      return false;
    });

    if (matchingDraftImage) {
      // Draft RBAC: Assigned field worker or municipal staff only (citizens NEVER access in-progress draft evidence)
      const isAssigned = assignment.assignedWorkerId && assignment.assignedWorkerId.toString() === req.user._id.toString();
      const isStaff = ['supervisor', 'authority', 'admin'].includes(req.user.role);

      if (!isAssigned && !isStaff) {
        return res.status(403).json({
          success: false,
          error: 'Access denied. You do not have permission to access this draft evidence.'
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
          error: 'Evidence image file not found'
        });
      }

      res.setHeader('Content-Type', fileData.mimeType || 'image/webp');
      res.setHeader('Cache-Control', 'private, max-age=86400, no-transform');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (fileData.size) {
        res.setHeader('Content-Length', fileData.size);
      }

      return fileData.stream.pipe(res);
    }

    // 2. Compatibility fallback: If draft has been cleared/submitted, check associated submitted Resolution
    const resolution = await Resolution.findOne({ assignmentId: assignment._id }).sort({ createdAt: -1 });
    if (!resolution) {
      return res.status(404).json({
        success: false,
        error: 'Draft evidence image not found or draft has already been submitted/cleared'
      });
    }

    // Verify filename belongs to this resolution
    const currentBefore = resolution.currentSubmission?.beforeImages || resolution.beforeImages || [];
    const currentAfter = resolution.currentSubmission?.afterImages || resolution.afterImages || [];
    const historicalImages = (resolution.submissionHistory || []).flatMap((h) => [
      ...(h.beforeImages || []),
      ...(h.afterImages || [])
    ]);
    const reopeningEvidence = resolution.citizenFeedback?.reopeningEvidence || [];
    const allResolutionImages = [...currentBefore, ...currentAfter, ...historicalImages, ...reopeningEvidence];

    const matchingResolutionImage = allResolutionImages.find((img) => {
      if (img.filename === safeFilename) return true;
      if (img.url && path.basename(img.url.split('?')[0]) === safeFilename) return true;
      return false;
    });

    if (!matchingResolutionImage) {
      return res.status(404).json({
        success: false,
        error: 'Image not associated with this assignment or resolution'
      });
    }

    // RBAC for submitted resolution image:
    // Submitting field worker, assigned field worker, supervisor, authority, admin, or citizen with linked report
    const isSubmitter = resolution.submittedBy && resolution.submittedBy.toString() === req.user._id.toString();
    const isAssigned = assignment.assignedWorkerId && assignment.assignedWorkerId.toString() === req.user._id.toString();
    const isStaff = ['supervisor', 'authority', 'admin'].includes(req.user.role);
    let isAuthorizedCitizen = false;

    if (req.user.role === 'citizen') {
      const hasLinkedReport = await Report.exists({
        userId: req.user._id || req.user.id,
        incidentId: resolution.incidentId || assignment.incidentId
      });
      if (hasLinkedReport) {
        isAuthorizedCitizen = true;
      }
    }

    if (!isSubmitter && !isAssigned && !isStaff && !isAuthorizedCitizen) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to access this resolution evidence.'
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
        error: 'Resolution evidence image file not found'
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
 * GET /api/assignments/workers
 * Retrieves active field workers for work order assignment.
 * Allowed: authority, supervisor, admin
 */
const getFieldWorkers = async (req, res, next) => {
  try {
    const workers = await User.find({ role: 'field_worker', isActive: { $ne: false } })
      .select('_id name email role workerId department isActive approvalStatus createdAt')
      .sort({ name: 1 })
      .lean();

    res.status(200).json({
      success: true,
      data: workers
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
  getFieldWorkers,
  acceptAssignment,
  startAssignment,
  submitResolution,
  uploadEvidence,
  getDraftEvidenceImage
};
