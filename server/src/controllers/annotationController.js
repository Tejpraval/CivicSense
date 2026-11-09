/**
 * Controller for CivicEval-III Human Annotation & Adjudication Portal.
 * Enforces server-side validation and delegates access control to Python AnnotationAccessController.
 */

const annotationService = require('../services/annotationService');

exports.login = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({
        success: false,
        error: 'Please provide both username and password.'
      });
    }

    try {
      const authResult = await annotationService.authenticate(username, password);
      if (!authResult) {
        return res.status(401).json({
          success: false,
          error: 'Invalid credentials. Access denied.'
        });
      }

      return res.status(200).json({
        success: true,
        token: authResult.token,
        annotator: authResult.annotator
      });
    } catch (authErr) {
      if (authErr.code === 'ACCOUNT_LOCKED') {
        return res.status(429).json({
          success: false,
          error: authErr.message
        });
      }
      throw authErr;
    }
  } catch (err) {
    next(err);
  }
};

exports.getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    annotator: req.annotator
  });
};

exports.getSummary = async (req, res, next) => {
  try {
    const summary = await annotationService.getSummary();
    return res.status(200).json({
      success: true,
      summary
    });
  } catch (err) {
    next(err);
  }
};

exports.getSequence = async (req, res, next) => {
  try {
    const raterId = req.annotator.raterId;
    const cases = await annotationService.getRaterSequence(raterId);
    return res.status(200).json({
      success: true,
      raterId,
      totalCases: cases.length,
      cases
    });
  } catch (err) {
    next(err);
  }
};

exports.getCase = async (req, res, next) => {
  try {
    const { caseId } = req.params;
    const raterId = req.annotator.raterId;

    const caseData = await annotationService.getStageAView(caseId, raterId);
    return res.status(200).json({
      success: true,
      data: caseData
    });
  } catch (err) {
    if (err.errorType === 'UnauthorizedRaterAccessError') {
      return res.status(403).json({ success: false, error: err.message });
    }
    if (err.errorType === 'KeyError') {
      return res.status(404).json({ success: false, error: err.message });
    }
    next(err);
  }
};

exports.submitRating = async (req, res, next) => {
  try {
    const { caseId } = req.params;
    const raterId = req.annotator.raterId;
    const submission = req.body;

    const result = await annotationService.submitStageARating(caseId, raterId, submission);
    return res.status(200).json({
      success: true,
      result
    });
  } catch (err) {
    if (err.errorType === 'SubmissionLockedError') {
      return res.status(409).json({
        success: false,
        errorType: 'SubmissionLockedError',
        error: err.message
      });
    }
    if (err.errorType === 'ValueError') {
      return res.status(400).json({
        success: false,
        errorType: 'ValidationError',
        error: err.message
      });
    }
    next(err);
  }
};

exports.getAdjudicationCases = async (req, res, next) => {
  try {
    const cases = await annotationService.getAdjudicationCaseList();
    return res.status(200).json({
      success: true,
      totalCases: cases.length,
      cases
    });
  } catch (err) {
    next(err);
  }
};

exports.getStageBCase = async (req, res, next) => {
  try {
    const { caseId } = req.params;
    const caseData = await annotationService.getStageBView(caseId);
    return res.status(200).json({
      success: true,
      case: caseData,
      data: caseData
    });
  } catch (err) {
    if (err.errorType === 'StageBNotPermittedError') {
      return res.status(422).json({
        success: false,
        errorType: 'StageBNotPermittedError',
        error: err.message
      });
    }
    if (err.errorType === 'UnauthorizedRaterAccessError') {
      return res.status(403).json({ success: false, error: err.message });
    }
    if (err.errorType === 'KeyError') {
      return res.status(404).json({ success: false, error: err.message });
    }
    next(err);
  }
};

exports.submitConsensus = async (req, res, next) => {
  try {
    const { caseId } = req.params;
    const consensusSubmission = req.body;

    const result = await annotationService.submitStageBConsensus(caseId, consensusSubmission);
    return res.status(200).json({
      success: true,
      result
    });
  } catch (err) {
    if (err.errorType === 'StageBNotPermittedError') {
      return res.status(422).json({
        success: false,
        errorType: 'StageBNotPermittedError',
        error: err.message
      });
    }
    if (err.errorType === 'ValueError') {
      return res.status(400).json({
        success: false,
        errorType: 'ValidationError',
        error: err.message
      });
    }
    next(err);
  }
};

exports.getAuditLogs = async (req, res, next) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 100;
    const logs = await annotationService.getAuditLogs(limit);
    return res.status(200).json({
      success: true,
      total: logs.length,
      logs
    });
  } catch (err) {
    next(err);
  }
};

exports.resetSession = async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        success: false,
        error: 'Session reset is disabled in production environments.'
      });
    }
    const result = await annotationService.resetSession();
    return res.status(200).json({
      success: true,
      result
    });
  } catch (err) {
    next(err);
  }
};
