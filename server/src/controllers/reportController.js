const Report = require('../models/Report');
const { generateReferenceId } = require('../utils/referenceIdGenerator');
const aiService = require('../services/aiService');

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

    // Update status to processing
    report.aiMetadata = report.aiMetadata || {};
    report.aiMetadata.status = 'processing';
    await report.save();

    try {
      // Invoke Python FastAPI AI Service
      const analysis = await aiService.classifyReport(report);

      // On Success: Persist validated AI analysis without touching citizen category or report status
      report.aiMetadata.status = 'completed';
      report.aiMetadata.classification = {
        category: analysis.category,
        confidence: analysis.confidence,
        normalizedDescription: analysis.normalizedDescription,
        attributes: analysis.attributes || {},
        model: analysis.model,
        promptVersion: analysis.promptVersion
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
