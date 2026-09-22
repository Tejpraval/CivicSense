const Report = require('../models/Report');
const { generateReferenceId } = require('../utils/referenceIdGenerator');
const aiService = require('../services/aiService');
const { cleanupUploadedFiles } = require('../middleware/upload');

/**
 * @desc    Submit a new civic report
 * @route   POST /api/reports
 * @access  Private (Authenticated User)
 */
const createReport = async (req, res, next) => {
  try {
    const { title, description, category, location, aiMetadata } = req.body;

    const referenceId = generateReferenceId();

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
        url: `/uploads/reports/${file.filename}`,
        originalName: file.originalname,
        mimeType: file.mimetype,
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
      .populate('userId', 'name email role');

    res.status(200).json({
      success: true,
      count: reports.length,
      data: {
        reports
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single report by ID with ownership check
 * @route   GET /api/reports/:id
 * @access  Private (Authenticated User)
 */
const getReportById = async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id).populate('userId', 'name email role');

    if (!report) {
      return res.status(404).json({
        success: false,
        error: `Report not found with id ${req.params.id}`
      });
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

    res.status(200).json({
      success: true,
      data: {
        report
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Analyze report text using Python FastAPI AI Service
 * @route   POST /api/reports/:id/analyze
 * @access  Private (Authenticated User - Owner or Authority/Admin)
 */
const analyzeReport = async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id);

    if (!report) {
      return res.status(404).json({
        success: false,
        error: `Report not found with id ${req.params.id}`
      });
    }

    // Security Ownership Check: Citizen can only analyze their own report
    if (
      req.user.role === 'citizen' &&
      report.userId.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        error: 'Access denied. You do not have permission to analyze this report.'
      });
    }

    const analysisType = req.body?.analysisType || 'civicfix';


    // --------------------------------------------------------------------------
    // Vision AI Analysis Flow
    // --------------------------------------------------------------------------
    if (analysisType === 'vision') {
      if (!report.images || report.images.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Report contains no image evidence for Vision AI analysis'
        });
      }

      report.aiMetadata = report.aiMetadata || {};
      report.aiMetadata.vision = report.aiMetadata.vision || {};
      report.aiMetadata.vision.status = 'processing';
      await report.save();

      try {
        const visionAnalysis = await aiService.analyzeReportVision(report);

        report.aiMetadata.vision = {
          status: 'completed',
          summary: visionAnalysis.summary,
          relevance: visionAnalysis.relevance,
          detectedIssue: visionAnalysis.detected_issue,
          suggestedCategory: visionAnalysis.suggested_category,
          categoryMatchesReport: visionAnalysis.category_matches_report,
          contradictionDetected: Boolean(visionAnalysis.contradiction_detected),
          contradictionReason: visionAnalysis.contradiction_reason,
          attributes: (visionAnalysis.attributes || []).map(a => ({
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

        if (report.aiMetadata.status !== 'completed') {
          report.aiMetadata.status = 'completed';
        }
        report.aiMetadata.analyzedAt = new Date();

        await report.save();

        return res.status(200).json({
          success: true,
          message: 'Vision AI analysis completed successfully',
          data: {
            report
          }
        });
      } catch (visionError) {
        report.aiMetadata.vision = report.aiMetadata.vision || {};
        report.aiMetadata.vision.status = 'failed';
        report.aiMetadata.vision.errorMessage = visionError.message || 'Vision AI analysis failed';
        await report.save();

        const statusCode = visionError.statusCode || 503;
        return res.status(statusCode).json({
          success: false,
          error: 'Vision AI Analysis Failed',
          details: visionError.message,
          data: {
            report
          }
        });
      }
    }

    // --------------------------------------------------------------------------
    // Comprehensive Analysis Flow (Vision Perception + Trust Normalization + CivicFix)
    // --------------------------------------------------------------------------
    if (analysisType === 'comprehensive') {
      report.aiMetadata = report.aiMetadata || {};
      report.aiMetadata.status = 'processing';

      let visionAnalysis = null;
      if (report.images && report.images.length > 0) {
        report.aiMetadata.vision = report.aiMetadata.vision || {};
        report.aiMetadata.vision.status = 'processing';
        await report.save();

        try {
          visionAnalysis = await aiService.analyzeReportVision(report);
          report.aiMetadata.vision = {
            status: 'completed',
            summary: visionAnalysis.summary,
            relevance: visionAnalysis.relevance,
            detectedIssue: visionAnalysis.detected_issue,
            suggestedCategory: visionAnalysis.suggested_category,
            categoryMatchesReport: visionAnalysis.category_matches_report,
            contradictionDetected: Boolean(visionAnalysis.contradiction_detected),
            contradictionReason: visionAnalysis.contradiction_reason,
            attributes: (visionAnalysis.attributes || []).map(a => ({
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
          await report.save();
        } catch (visionError) {
          // Graceful degradation: log warning, mark vision failed, but continue with text-only CivicFix!
          console.warn('[ReportController] Vision analysis failed in comprehensive mode, degrading to text-only:', visionError.message);
          report.aiMetadata.vision = report.aiMetadata.vision || {};
          report.aiMetadata.vision.status = 'failed';
          report.aiMetadata.vision.errorMessage = visionError.message || 'Vision AI analysis failed';
          await report.save();
          visionAnalysis = null;
        }
      }

      try {
        const aiResponse = await aiService.analyzeReportWithCivicFix(report, visionAnalysis);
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
            model: civicfix.execution_metadata?.model,
            pipelineVersion: civicfix.execution_metadata?.pipeline_version || '1.0.0',
            latencyMs: civicfix.execution_metadata?.latency_ms,
            analyzedAt: civicfix.execution_metadata?.analyzed_at ? new Date(civicfix.execution_metadata.analyzed_at) : new Date()
          }
        };

        report.aiMetadata.analyzedAt = new Date();
        report.aiMetadata.errorMessage = null;
        await report.save();

        return res.status(200).json({
          success: true,
          message: 'Comprehensive AI analysis completed successfully',
          data: {
            report
          }
        });
      } catch (civicfixError) {
        report.aiMetadata.status = 'failed';
        report.aiMetadata.errorMessage = civicfixError.message || 'CivicFix analysis failed';
        await report.save();

        const statusCode = civicfixError.statusCode || 503;
        return res.status(statusCode).json({
          success: false,
          error: 'Comprehensive AI Analysis Failed in CivicFix Reasoning',
          details: civicfixError.message,
          data: {
            report
          }
        });
      }
    }

    // --------------------------------------------------------------------------
    // Default: CivicFix Intelligence Analysis Flow (100% Backward Compatible)
    // --------------------------------------------------------------------------
    report.aiMetadata = report.aiMetadata || {};
    report.aiMetadata.status = 'processing';
    await report.save();

    try {
      // Invoke Python FastAPI AI Service with CivicFix as the primary intelligence pipeline
      const aiResponse = await aiService.analyzeReportWithCivicFix(report);
      const { analysis: civicfix, classification } = aiResponse;

      // On Success: Persist validated AI analysis without touching citizen category or report status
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
          model: civicfix.execution_metadata?.model,
          pipelineVersion: civicfix.execution_metadata?.pipeline_version || '1.0.0',
          latencyMs: civicfix.execution_metadata?.latency_ms,
          analyzedAt: civicfix.execution_metadata?.analyzed_at ? new Date(civicfix.execution_metadata.analyzed_at) : new Date()
        }
      };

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
      // On Failure: Persist failure status and error message without deleting or corrupting citizen report
      report.aiMetadata.status = 'failed';
      report.aiMetadata.errorMessage = aiError.message || 'AI Classification failed';
      await report.save();

      const statusCode = aiError.statusCode || 503;
      return res.status(statusCode).json({
        success: false,
        error: 'AI Analysis Failed',
        details: aiError.message,
        data: {
          report
        }
      });
    }
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createReport,
  getUserReports,
  getReportById,
  analyzeReport
};
