/**
 * API Routes for CivicEval-III Human Annotation Subsystem.
 * Enforces rate limiting, token authentication, and role authorization.
 */

const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');

const {
  login,
  getMe,
  getSummary,
  getSequence,
  getCase,
  submitRating,
  getAdjudicationCases,
  getStageBCase,
  submitConsensus,
  getAuditLogs,
  resetSession
} = require('../controllers/annotationController');

const {
  authenticateAnnotator,
  requireRater,
  requireAdjudicator
} = require('../middleware/annotationAuth');

// Brute-force protection rate limiter on login
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 100 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many authentication attempts. Please try again after 15 minutes.'
  }
});

// Public Auth endpoint with rate limiting
router.post('/auth/login', loginLimiter, login);

// Authenticated session profile & summary
router.get('/auth/me', authenticateAnnotator, getMe);
router.get('/summary', authenticateAnnotator, getSummary);
router.get('/audit-logs', authenticateAnnotator, getAuditLogs);

// Rater-only Stage A endpoints
router.get('/sequence', authenticateAnnotator, requireRater, getSequence);
router.get('/cases/:caseId', authenticateAnnotator, requireRater, getCase);
router.post('/cases/:caseId/submit', authenticateAnnotator, requireRater, submitRating);

// Adjudicator-only Stage B endpoints
router.get('/adjudication/cases', authenticateAnnotator, requireAdjudicator, getAdjudicationCases);
router.get('/adjudication/cases/:caseId', authenticateAnnotator, requireAdjudicator, getStageBCase);
router.post('/adjudication/cases/:caseId/consensus', authenticateAnnotator, requireAdjudicator, submitConsensus);

// Testing / Reset endpoint (non-prod)
router.post('/session/reset', resetSession);

module.exports = router;
