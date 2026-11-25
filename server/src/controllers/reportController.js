const mongoose = require('mongoose');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const Report = require('../models/Report');
const Resolution = require('../models/Resolution');
const { generateReferenceId } = require('../utils/referenceIdGenerator');
const { deriveCitizenLifecycle } = require('../utils/lifecycleProjection');
const aiService = require('../services/aiService');
const { cleanupUploadedFiles } = require('../middleware/upload');
const storageService = require('../services/storage');

// Process-local lock tracker for active AI analysis jobs
const activeAnalyses = new Set();
// Stale lock recovery threshold: 95 seconds (matches comprehensive request ceiling)
const STALE_LOCK_MS = 95 * 1000;

/**
 * @desc    Submit a new civic report
 * @route   POST /api/reports
 * @access  Private (Authenticated User)
 */
const createReport = async (req, res, next) => {
  try {
    const { title, description, category, location, aiMetadata } = req.body;

    const referenceId = generateReferenceId();
    const reportId = new mongoose.Types.ObjectId();

    // Process coordinates for GeoJSON if provided
    let geo = { type: 'Point', coordinates: [0, 0] };
    if (
      location &&
      location.coordinates &&
      typeof location.coordinates.longitude === 'number' &&
      typeof location.coordinates.latitude === 'number'
    ) {
      geo = {
        type: 'Point',
        coordinates: [location.coordinates.longitude, location.coordinates.latitude]
      };
    }

    // Process uploaded evidence images
    let images = [];
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      images = req.files.map((file) => ({
        url: `/api/reports/${reportId}/images/${file.filename}`,
        originalName: file.originalName || file.originalname,
        mimeType: file.mimetype || 'image/webp',
        size: file.size
      }));
    } else if (req.body.images) {
      try {
        images = Array.isArray(req.body.images)
          ? req.body.images
          : typeof req.body.images === 'string'
          ? JSON.parse(req.body.images)
          : [];
      } catch (e) {
        images = [];
      }
    }

    const report = await Report.create({
      _id: reportId,
      userId: req.user._id,
      referenceId,
      title,
      description,
      category,
      location: {
        address: location.address,
        coordinates: {
          latitude: location?.coordinates?.latitude || null,
          longitude: location?.coordinates?.longitude || null
        },
        geo
      },
      images,
      aiMetadata: aiMetadata || { status: 'not_analyzed' }
    });

    res.status(201).json({
      success: true,
      message: 'Report submitted successfully',
      data: {
        report
      }
    });
  } catch (error) {
    if (req.files && req.files.length > 0) {
      await cleanupUploadedFiles(req.files);
    }
    next(error);
  }
};

/**
 * @desc    Get reports for authenticated user (or all reports for authority/admin)
 * @route   GET /api/reports
 * @access  Private (Authenticated User)
 */
const getUserReports = async (req, res, next) => {
  try {
    let query = {};

    // Citizens only see their own reports
    if (req.user.role === 'citizen') {
      query.userId = req.user._id;
    } else {
      // Authority / Admin can filter by category or status if query params provided
      if (req.query.category) {
        query.category = req.query.category;
      }
      if (req.query.status) {
        query.status = req.query.status;
      }
    }

    const reports = await Report.find(query)
      .sort({ createdAt: -1 })
      .populate('userId', 'name email role')
      .populate({
        path: 'incidentId',
        select: 'referenceId title status priority assignedDepartment activeAssignmentId confirmedAt resolvedAt rejectedAt',
        populate: {
          path: 'activeAssignmentId',
          select: 'assignmentReferenceId department status priority assignedWorkerId scheduledDate dueDate completedAt',
          populate: {
            path: 'assignedWorkerId',
            select: 'name email role'
          }
        }
      });

    // Batch query latest resolution for linked incidents
    const incidentIds = reports
      .map((r) => r.incidentId?._id || r.incidentId)
      .filter((id) => id && mongoose.Types.ObjectId.isValid(id));

    let resolutionMap = new Map();
    if (incidentIds.length > 0) {
      const resolutions = await Resolution.find({ incidentId: { $in: incidentIds } })
        .sort({ createdAt: -1 })
        .lean();
      for (const resDoc of resolutions) {
        const key = resDoc.incidentId.toString();
        if (!resolutionMap.has(key)) {
          resolutionMap.set(key, resDoc);
        }
      }
    }

    const reportsWithLifecycle = reports.map((r) => {
      const inc = r.incidentId;
      const incId = inc?._id ? inc._id.toString() : inc?.toString();
      const latestRes = incId ? resolutionMap.get(incId) || null : null;
      const rObj = r.toObject ? r.toObject({ virtuals: true }) : { ...r };
      rObj.citizenLifecycle = deriveCitizenLifecycle(
        rObj,
        inc,
        inc?.activeAssignmentId,
        latestRes
      );
      return rObj;
    });

    res.status(200).json({
      success: true,
      count: reportsWithLifecycle.length,
      data: {
        reports: reportsWithLifecycle
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single report by ID with ownership check and stale lock reconciliation
 * @route   GET /api/reports/:id
 * @access  Private (Authenticated User)
 */
const getReportById = async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id)
      .populate('userId', 'name email role')
      .populate({
        path: 'incidentId',
        select: 'referenceId title status priority assignedDepartment activeAssignmentId confirmedAt resolvedAt rejectedAt',
        populate: {
          path: 'activeAssignmentId',
          select: 'assignmentReferenceId department status priority assignedWorkerId scheduledDate dueDate completedAt',
          populate: {
            path: 'assignedWorkerId',
            select: 'name email role'
          }
        }
      });

    if (!report) {
      return res.status(404).json({
        success: false,
        error: `Report not found with id ${req.params.id}`
      });
    }

    // Pre-wake AI microservice in the background while user views the report
    if (typeof aiService.warmAiService === 'function') {
      aiService.warmAiService();
    }

    // Security Ownership Check: Citizen can only access their own report
    if (
      req.user.role === 'citizen' &&
      report.userId._id.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to view this report.'
      });
    }

    // Stale lock reconciliation: If an analysis was abandoned or crashed > 95s ago, reclaim lock
    if (
      report.aiMetadata?.status === 'processing' &&
      report.aiMetadata?.processingStartedAt &&
      (Date.now() - new Date(report.aiMetadata.processingStartedAt).getTime() > STALE_LOCK_MS)
    ) {
      console.warn(`[ReportController] Reconciling stale processing lock for report ${report._id}`);
      report.aiMetadata.status = 'failed';
      report.aiMetadata.errorMessage = 'Analysis timed out or was interrupted; lock has been released';
      await report.save();
    }

    let latestResolution = null;
    if (report.incidentId) {
      const incidentId = report.incidentId._id || report.incidentId;
      latestResolution = await Resolution.findOne({ incidentId })
        .sort({ createdAt: -1 })
        .lean();
    }

    const reportObj = report.toObject ? report.toObject({ virtuals: true }) : { ...report };
    reportObj.citizenLifecycle = deriveCitizenLifecycle(
      reportObj,
      report.incidentId,
      report.incidentId?.activeAssignmentId,
      latestResolution
    );

    res.status(200).json({
      success: true,
      data: {
        report: reportObj
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Serve authenticated citizen report image with authorization check and path traversal defense
 * @route   GET /api/reports/:id/images/:filename or GET /api/reports/:reportId/images/:filename
 * @access  Private (Owner or Authority/Admin)
 */
const getReportImage = async (req, res, next) => {
  try {
    const reportId = req.params.reportId || req.params.id;
    const { filename } = req.params;

    // Defense against path traversal: verify filename is safe and basename matches
    const safeFilename = path.basename(filename);
    if (!safeFilename || safeFilename !== filename || safeFilename.includes('..')) {
      return res.status(400).json({
        success: false,
        error: 'Invalid filename or path traversal detected'
      });
    }

    // Strict character validation
    if (!/^[a-zA-Z0-9._-]+$/.test(safeFilename)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid filename format'
      });
    }

    const report = await Report.findById(reportId);
    if (!report) {
      return res.status(404).json({
        success: false,
        error: 'Report not found'
      });
    }

    // Authorization: report owner OR authorized municipal officer / admin
    const isOwner = report.userId.toString() === req.user._id.toString();
    const isAuthorizedStaff = ['admin', 'authority'].includes(req.user.role);
    if (!isOwner && !isAuthorizedStaff) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to access this image.'
      });
    }

    // Verify the requested file actually belongs to this report
    const imageMatch = (report.images || []).find((img) => {
      if (!img.url) return false;
      return path.basename(img.url) === safeFilename;
    });

    if (!imageMatch) {
      return res.status(404).json({
        success: false,
        error: 'Image not associated with this report'
      });
    }

    const fileData = await storageService.getFileStream({
      category: 'reports',
      filename: safeFilename
    });

    if (!fileData) {
      return res.status(404).json({
        success: false,
        error: 'Image file not found'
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
 * @desc    Serve legacy Phase 3 report images with mandatory authentication and report RBAC
 * @route   GET /uploads/reports/:filename
 * @access  Private (Owner or Authority/Admin)
 */
const getLegacyReportImage = async (req, res, next) => {
  try {
    const { filename } = req.params;

    // Defense against path traversal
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

    // Locate the report containing this exact legacy image URL
    const report = await Report.findOne({
      'images.url': `/uploads/reports/${safeFilename}`
    });

    if (!report) {
      return res.status(404).json({
        success: false,
        error: 'Legacy image not found or not associated with any report'
      });
    }

    // Authorization: report owner OR authorized municipal officer / admin
    const isOwner = report.userId.toString() === req.user._id.toString();
    const isAuthorizedStaff = ['admin', 'authority'].includes(req.user.role);
    if (!isOwner && !isAuthorizedStaff) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to access this image.'
      });
    }

    const fileData = await storageService.getFileStream({
      category: 'reports',
      filename: safeFilename
    });

    if (!fileData) {
      return res.status(404).json({
        success: false,
        error: 'Image file not found'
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
 * @desc    Analyze report with AI (CivicFix, Vision, or Comprehensive)
 *          Hardened with process-local + atomic Mongo concurrency lock,
 *          lifecycle pairing with analysisRunId, and stale metadata invalidation.
 * @route   POST /api/reports/:id/analyze
 * @access  Private (Authenticated User - Owner or Authority/Admin)
 */
const analyzeReport = async (req, res, next) => {
  const reportId = req.params.id;

  try {
    // 1. Process-local active analysis protection
    if (activeAnalyses.has(reportId.toString())) {
      return res.status(409).json({
        success: false,
        error: 'Analysis already in progress for this report'
      });
    }

    // 2. Preliminary existence and ownership verification
    const existingReport = await Report.findById(reportId);
    if (!existingReport) {
      return res.status(404).json({
        success: false,
        error: `Report not found with id ${reportId}`
      });
    }

    // Security Ownership Check: Citizen can only analyze their own report
    if (
      req.user.role === 'citizen' &&
      existingReport.userId.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to analyze this report.'
      });
    }

    const analysisType = req.body?.analysisType || 'civicfix';
    const now = new Date();
    const staleThreshold = new Date(Date.now() - STALE_LOCK_MS);
    const runId = crypto.randomUUID();

    // 3. Mongo-backed atomic lock & stale lock reclamation
    const report = await Report.findOneAndUpdate(
      {
        _id: reportId,
        $or: [
          { 'aiMetadata.status': { $ne: 'processing' } },
          { 'aiMetadata.status': 'processing', 'aiMetadata.processingStartedAt': { $lt: staleThreshold } }
        ]
      },
      {
        $set: {
          'aiMetadata.status': 'processing',
          'aiMetadata.processingStartedAt': now,
          'aiMetadata.analysisRunId': runId,
          'aiMetadata.analysisMode': analysisType,
          'aiMetadata.errorMessage': null
        }
      },
      { returnDocument: 'after' }
    );

    if (!report) {
      return res.status(409).json({
        success: false,
        error: 'Analysis already in progress for this report'
      });
    }

    // Lock successfully acquired locally and in MongoDB
    activeAnalyses.add(reportId.toString());

    try {
      // --------------------------------------------------------------------------
      // Vision AI Analysis Flow (Vision-only)
      // --------------------------------------------------------------------------
      if (analysisType === 'vision') {
        if (!report.images || report.images.length === 0) {
          report.aiMetadata.status = 'failed';
          report.aiMetadata.errorMessage = 'Report contains no image evidence for Vision AI analysis';
          await report.save();

          return res.status(400).json({
            success: false,
            error: 'Report contains no image evidence for Vision AI analysis'
          });
        }

        report.aiMetadata.vision = report.aiMetadata.vision || {};
        report.aiMetadata.vision.status = 'processing';
        report.aiMetadata.vision.runId = runId;
        await report.save();

        try {
          const visionAnalysis = await aiService.analyzeReportVision(report);

          report.aiMetadata.vision = {
            runId,
            status: 'completed',
            isStale: false,
            summary: visionAnalysis.summary,
            relevance: visionAnalysis.relevance,
            detectedIssue: visionAnalysis.detected_issue,
            suggestedCategory: visionAnalysis.suggested_category,
            categoryMatchesReport: visionAnalysis.category_matches_report,
            contradictionDetected: Boolean(visionAnalysis.contradiction_detected),
            contradictionReason: visionAnalysis.contradiction_reason,
            attributes: (visionAnalysis.attributes || []).map((a) => ({
              name: a.name,
              value: a.value,
              confidence: a.confidence
            })),
            quality: {
              usability: visionAnalysis.quality?.usability || 'USABLE',
              isBlurry: Boolean(visionAnalysis.quality?.is_blurry),
              isLowLight: Boolean(visionAnalysis.quality?.is_low_light),
              isObstructed: Boolean(visionAnalysis.quality?.is_obstructed),
              qualityNotes: visionAnalysis.quality?.quality_notes || null
            },
            confidence: visionAnalysis.confidence,
            uncertaintyNotes: visionAnalysis.uncertainty_notes || null,
            model: visionAnalysis.model,
            promptVersion: visionAnalysis.prompt_version,
            analyzedAt: visionAnalysis.analyzed_at ? new Date(visionAnalysis.analyzed_at) : new Date(),
            errorMessage: null
          };

          // Mark previously existing CivicFix metadata as stale
          if (report.aiMetadata.civicfix && report.aiMetadata.civicfix.recommendation) {
            report.aiMetadata.civicfix.isStale = true;
          }

          report.aiMetadata.status = 'completed';
          report.aiMetadata.analyzedAt = new Date();
          report.aiMetadata.errorMessage = null;

          await report.save();

          return res.status(200).json({
            success: true,
            message: 'Vision AI analysis completed successfully',
            data: {
              report
            }
          });
        } catch (visionError) {
          const sanitizedErr = visionError.sanitizedMessage || visionError.message || 'Vision AI analysis failed';
          const hadPreviousAnalysis = Boolean(report.aiMetadata.vision && report.aiMetadata.vision.summary);
          report.aiMetadata.vision = report.aiMetadata.vision || {};
          report.aiMetadata.vision.status = 'failed';
          report.aiMetadata.vision.runId = runId;
          report.aiMetadata.vision.isStale = hadPreviousAnalysis;
          report.aiMetadata.vision.failureCategory = visionError.failureCategory || 'transient_service_error';
          report.aiMetadata.vision.isRetryable = visionError.isRetryable !== undefined ? visionError.isRetryable : true;
          report.aiMetadata.vision.errorMessage = sanitizedErr;
          if (report.aiMetadata.civicfix && report.aiMetadata.civicfix.recommendation) {
            report.aiMetadata.status = 'partial_success';
            report.aiMetadata.errorMessage = sanitizedErr;
            await report.save();

            return res.status(200).json({
              success: true,
              status: 'partial_success',
              message: 'Vision AI analysis unavailable; retained valid CivicFix analysis',
              data: {
                report
              }
            });
          }

          report.aiMetadata.status = 'failed';
          report.aiMetadata.errorMessage = sanitizedErr;
          await report.save();

          const statusCode = visionError.statusCode || 503;
          return res.status(statusCode).json({
            success: false,
            status: 'failed',
            error: 'Vision AI Analysis Failed',
            details: sanitizedErr,
            data: {
              report
            }
          });
        }
      }

      // --------------------------------------------------------------------------
      // Comprehensive Analysis Flow (Vision Perception + Normalization + CivicFix)
      // --------------------------------------------------------------------------
      if (analysisType === 'comprehensive') {
        let visionAnalysis = null;
        let visualEvidenceMode = 'text_only';
        let visionAttempted = false;
        let visionFailed = false;

        if (report.images && report.images.length > 0) {
          visionAttempted = true;
          report.aiMetadata.vision = report.aiMetadata.vision || {};
          report.aiMetadata.vision.status = 'processing';
          report.aiMetadata.vision.runId = runId;
          await report.save();

          try {
            visionAnalysis = await aiService.analyzeReportVision(report);
            report.aiMetadata.vision = {
              runId,
              status: 'completed',
              isStale: false,
              summary: visionAnalysis.summary,
              relevance: visionAnalysis.relevance,
              detectedIssue: visionAnalysis.detected_issue,
              suggestedCategory: visionAnalysis.suggested_category,
              categoryMatchesReport: visionAnalysis.category_matches_report,
              contradictionDetected: Boolean(visionAnalysis.contradiction_detected),
              contradictionReason: visionAnalysis.contradiction_reason,
              attributes: (visionAnalysis.attributes || []).map((a) => ({
                name: a.name,
                value: a.value,
                confidence: a.confidence
              })),
              quality: {
                usability: visionAnalysis.quality?.usability || 'USABLE',
                isBlurry: Boolean(visionAnalysis.quality?.is_blurry),
                isLowLight: Boolean(visionAnalysis.quality?.is_low_light),
                isObstructed: Boolean(visionAnalysis.quality?.is_obstructed),
                qualityNotes: visionAnalysis.quality?.quality_notes || null
              },
              confidence: visionAnalysis.confidence,
              uncertaintyNotes: visionAnalysis.uncertainty_notes || null,
              model: visionAnalysis.model,
              promptVersion: visionAnalysis.prompt_version,
              analyzedAt: visionAnalysis.analyzed_at ? new Date(visionAnalysis.analyzed_at) : new Date(),
              errorMessage: null
            };
            visualEvidenceMode = 'consumed';
            await report.save();
          } catch (visionError) {
            visionFailed = true;
            // Graceful degradation: log warning, mark vision failed, degrade to text-only CivicFix!
            const sanitizedErr = visionError.sanitizedMessage || visionError.message || 'Vision AI analysis failed';
            console.warn('[ReportController] Vision analysis failed in comprehensive mode, degrading to text-only:', visionError.message);
            const hadPreviousAnalysis = Boolean(report.aiMetadata.vision && report.aiMetadata.vision.summary);
            report.aiMetadata.vision = report.aiMetadata.vision || {};
            report.aiMetadata.vision.status = 'failed';
            report.aiMetadata.vision.runId = runId;
            report.aiMetadata.vision.isStale = hadPreviousAnalysis;
            report.aiMetadata.vision.failureCategory = visionError.failureCategory || 'transient_service_error';
            report.aiMetadata.vision.isRetryable = visionError.isRetryable !== undefined ? visionError.isRetryable : true;
            report.aiMetadata.vision.errorMessage = sanitizedErr;
            await report.save();
            visionAnalysis = null;
            visualEvidenceMode = 'degraded_text_only';
          }
        }

        try {
          const aiResponse = await aiService.analyzeReportWithCivicFix(report, visionAnalysis);
          const { analysis: civicfix, classification } = aiResponse;

          const overallStatus = visionFailed ? 'partial_success' : 'completed';
          report.aiMetadata.status = overallStatus;
          report.aiMetadata.classification = {
            category: classification.category,
            confidence: classification.confidence,
            normalizedDescription: classification.normalizedDescription,
            attributes: classification.attributes || {},
            model: classification.model,
            promptVersion: classification.promptVersion
          };

          report.aiMetadata.civicfix = {
            isStale: false,
            recommendation: civicfix.recommendation,
            finalReason: civicfix.final_reason,
            category: civicfix.category,
            complaintUnderstanding: {
              categoryHint: civicfix.complaint_understanding?.category_hint,
              summary: civicfix.complaint_understanding?.complaint_summary,
              location: civicfix.complaint_understanding?.location_information,
              issue: civicfix.complaint_understanding?.issue_information,
              previousComplaintMentioned: Boolean(civicfix.complaint_understanding?.previous_complaint_mentioned),
              previousComplaintUnresolved: Boolean(civicfix.complaint_understanding?.previous_complaint_unresolved),
              missingInformation: civicfix.complaint_understanding?.missing_information || [],
              ambiguityDetected: Boolean(civicfix.complaint_understanding?.ambiguity_detected),
              unsupportedClaimDetected: Boolean(civicfix.complaint_understanding?.unsupported_claim_detected)
            },
            boundary: {
              status: civicfix.boundary?.boundary_status,
              action: civicfix.boundary?.action,
              reason: civicfix.boundary?.reason,
              allowRag: Boolean(civicfix.boundary?.allow_rag)
            },
            retrieval: civicfix.retrieval ? {
              workflowDocument: civicfix.retrieval.workflow_document,
              score: civicfix.retrieval.score
            } : null,
            evidenceAssessment: civicfix.evidence_assessment ? {
              sufficiency: civicfix.evidence_assessment.evidence_sufficiency,
              missingInformation: civicfix.evidence_assessment.missing_information || [],
              conflictingInformation: civicfix.evidence_assessment.conflicting_information || [],
              evidenceSupported: Boolean(civicfix.evidence_assessment.evidence_supported),
              rationale: civicfix.evidence_assessment.rationale
            } : null,
            evidenceGuard: civicfix.evidence_guard ? {
              applied: Boolean(civicfix.evidence_guard.applied),
              reason: civicfix.evidence_guard.reason,
              originalSufficiency: civicfix.evidence_guard.original_sufficiency,
              finalSufficiency: civicfix.evidence_guard.final_sufficiency
            } : null,
            decision: civicfix.decision ? {
              action: civicfix.decision.action,
              rationale: civicfix.decision.rationale
            } : null,
            decisionGuard: civicfix.decision_guard ? {
              applied: Boolean(civicfix.decision_guard.applied),
              reason: civicfix.decision_guard.reason,
              originalAction: civicfix.decision_guard.original_action,
              finalAction: civicfix.decision_guard.final_action
            } : null,
            taxonomyMapping: {
              civicfixCategory: civicfix.taxonomy_mapping?.civicfix_category,
              civicSenseCategory: civicfix.taxonomy_mapping?.civicsense_category,
              isExactMatch: Boolean(civicfix.taxonomy_mapping?.is_exact_match)
            },
            executionMetadata: {
              runId,
              visualEvidenceMode,
              model: civicfix.execution_metadata?.model,
              pipelineVersion: civicfix.execution_metadata?.pipeline_version || '1.0.0',
              latencyMs: civicfix.execution_metadata?.latency_ms,
              analyzedAt: civicfix.execution_metadata?.analyzed_at ? new Date(civicfix.execution_metadata.analyzed_at) : new Date()
            }
          };

          report.aiMetadata.analyzedAt = new Date();
          report.aiMetadata.errorMessage = visionFailed ? (report.aiMetadata.vision?.errorMessage || 'Vision perception unavailable') : null;
          await report.save();

          const message = visionFailed
            ? 'Comprehensive AI analysis completed with partial success (Vision analysis unavailable; CivicFix policy analysis completed)'
            : 'Comprehensive AI analysis completed successfully';

          return res.status(200).json({
            success: true,
            status: overallStatus,
            message,
            data: {
              report
            }
          });
        } catch (civicfixError) {
          const visionSucceeded = Boolean(visionAnalysis && report.aiMetadata.vision?.status === 'completed');

          if (visionSucceeded) {
            report.aiMetadata.status = 'partial_success';
            report.aiMetadata.errorMessage = civicfixError.message || 'CivicFix policy analysis unavailable';
            report.aiMetadata.analyzedAt = new Date();
            await report.save();

            return res.status(200).json({
              success: true,
              status: 'partial_success',
              message: 'Comprehensive AI analysis completed with partial success (Vision analysis completed; CivicFix reasoning unavailable)',
              data: {
                report
              }
            });
          }

          report.aiMetadata.status = 'failed';
          report.aiMetadata.errorMessage = civicfixError.message || 'CivicFix analysis failed';
          await report.save();

          const statusCode = civicfixError.statusCode || 503;
          return res.status(statusCode).json({
            success: false,
            status: 'failed',
            error: visionAttempted
              ? 'Comprehensive AI Analysis Failed: Both Vision Perception and CivicFix reasoning failed'
              : 'Comprehensive AI Analysis Failed in CivicFix Reasoning',
            details: civicfixError.message,
            data: {
              report
            }
          });
        }
      }

      // --------------------------------------------------------------------------
      // Default: CivicFix Intelligence Analysis Flow (Text-Only)
      // --------------------------------------------------------------------------
      try {
        const aiResponse = await aiService.analyzeReportWithCivicFix(report);
        const { analysis: civicfix, classification } = aiResponse;

        report.aiMetadata.status = 'completed';

        report.aiMetadata.classification = {
          category: classification.category,
          confidence: classification.confidence,
          normalizedDescription: classification.normalizedDescription,
          attributes: classification.attributes || {},
          model: classification.model,
          promptVersion: classification.promptVersion
        };

        report.aiMetadata.civicfix = {
          isStale: false,
          recommendation: civicfix.recommendation,
          finalReason: civicfix.final_reason,
          category: civicfix.category,
          complaintUnderstanding: {
            categoryHint: civicfix.complaint_understanding?.category_hint,
            summary: civicfix.complaint_understanding?.complaint_summary,
            location: civicfix.complaint_understanding?.location_information,
            issue: civicfix.complaint_understanding?.issue_information,
            previousComplaintMentioned: Boolean(civicfix.complaint_understanding?.previous_complaint_mentioned),
            previousComplaintUnresolved: Boolean(civicfix.complaint_understanding?.previous_complaint_unresolved),
            missingInformation: civicfix.complaint_understanding?.missing_information || [],
            ambiguityDetected: Boolean(civicfix.complaint_understanding?.ambiguity_detected),
            unsupportedClaimDetected: Boolean(civicfix.complaint_understanding?.unsupported_claim_detected)
          },
          boundary: {
            status: civicfix.boundary?.boundary_status,
            action: civicfix.boundary?.action,
            reason: civicfix.boundary?.reason,
            allowRag: Boolean(civicfix.boundary?.allow_rag)
          },
          retrieval: civicfix.retrieval ? {
            workflowDocument: civicfix.retrieval.workflow_document,
            score: civicfix.retrieval.score
          } : null,
          evidenceAssessment: civicfix.evidence_assessment ? {
            sufficiency: civicfix.evidence_assessment.evidence_sufficiency,
            missingInformation: civicfix.evidence_assessment.missing_information || [],
            conflictingInformation: civicfix.evidence_assessment.conflicting_information || [],
            evidenceSupported: Boolean(civicfix.evidence_assessment.evidence_supported),
            rationale: civicfix.evidence_assessment.rationale
          } : null,
          evidenceGuard: civicfix.evidence_guard ? {
            applied: Boolean(civicfix.evidence_guard.applied),
            reason: civicfix.evidence_guard.reason,
            originalSufficiency: civicfix.evidence_guard.original_sufficiency,
            finalSufficiency: civicfix.evidence_guard.final_sufficiency
          } : null,
          decision: civicfix.decision ? {
            action: civicfix.decision.action,
            rationale: civicfix.decision.rationale
          } : null,
          decisionGuard: civicfix.decision_guard ? {
            applied: Boolean(civicfix.decision_guard.applied),
            reason: civicfix.decision_guard.reason,
            originalAction: civicfix.decision_guard.original_action,
            finalAction: civicfix.decision_guard.final_action
          } : null,
          taxonomyMapping: {
            civicfixCategory: civicfix.taxonomy_mapping?.civicfix_category,
            civicSenseCategory: civicfix.taxonomy_mapping?.civicsense_category,
            isExactMatch: Boolean(civicfix.taxonomy_mapping?.is_exact_match)
          },
          executionMetadata: {
            runId,
            visualEvidenceMode: 'text_only',
            model: civicfix.execution_metadata?.model,
            pipelineVersion: civicfix.execution_metadata?.pipeline_version || '1.0.0',
            latencyMs: civicfix.execution_metadata?.latency_ms,
            analyzedAt: civicfix.execution_metadata?.analyzed_at ? new Date(civicfix.execution_metadata.analyzed_at) : new Date()
          }
        };

        // Invalidate previous Vision metadata as stale since this was a pure text-only run
        if (report.aiMetadata.vision && report.aiMetadata.vision.summary) {
          report.aiMetadata.vision.isStale = true;
        }

        report.aiMetadata.analyzedAt = new Date();
        report.aiMetadata.errorMessage = null;

        await report.save();

        return res.status(200).json({
          success: true,
          message: 'Report AI analysis completed successfully',
          data: {
            report
          }
        });
      } catch (aiError) {
        if (report.aiMetadata.vision && report.aiMetadata.vision.status === 'completed') {
          report.aiMetadata.status = 'partial_success';
          report.aiMetadata.errorMessage = aiError.message || 'CivicFix analysis failed';
          await report.save();

          return res.status(200).json({
            success: true,
            status: 'partial_success',
            message: 'CivicFix analysis unavailable; retained valid Vision analysis',
            data: {
              report
            }
          });
        }

        report.aiMetadata.status = 'failed';
        report.aiMetadata.errorMessage = aiError.message || 'AI Classification failed';
        await report.save();

        const statusCode = aiError.statusCode || 503;
        return res.status(statusCode).json({
          success: false,
          status: 'failed',
          error: 'AI Analysis Failed',
          details: aiError.message,
          data: {
            report
          }
        });
      }
    } finally {
      // Always release process-local lock
      activeAnalyses.delete(reportId.toString());
    }
  } catch (error) {
    activeAnalyses.delete(reportId.toString());
    next(error);
  }
};

module.exports = {
  createReport,
  getUserReports,
  getReportById,
  getReportImage,
  getLegacyReportImage,
  analyzeReport
};
