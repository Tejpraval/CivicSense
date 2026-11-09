/**
 * Authentication and Authorization Middleware for CivicEval-III Annotation Subsystem.
 * Enforces server-side identity verification, issuer/audience validation,
 * and role-based access boundaries.
 */

const jwt = require('jsonwebtoken');
const annotationService = require('../services/annotationService');

const authenticateAnnotator = (req, res, next) => {
  let token = null;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Missing Bearer token for annotation portal.'
    });
  }

  try {
    const jwtSecret = annotationService.getJwtSecret();
    const decoded = jwt.verify(token, jwtSecret, {
      issuer: annotationService.JWT_ISSUER,
      audience: annotationService.JWT_AUDIENCE
    });

    if (!decoded.raterId || !decoded.role) {
      return res.status(401).json({
        success: false,
        error: 'Invalid token claims: raterId or role missing.'
      });
    }

    // Strict role-identity binding
    if (decoded.role === 'annotator') {
      if (!['rater_1', 'rater_2', 'rater_3'].includes(decoded.raterId)) {
        return res.status(401).json({
          success: false,
          error: 'Security violation: Invalid rater identity bound to annotator role.'
        });
      }
    } else if (decoded.role === 'adjudicator') {
      if (decoded.raterId !== 'adjudicator') {
        return res.status(401).json({
          success: false,
          error: 'Security violation: Invalid identity bound to adjudicator role.'
        });
      }
    } else {
      return res.status(401).json({
        success: false,
        error: 'Security violation: Unknown role.'
      });
    }

    req.annotator = {
      raterId: decoded.raterId,
      username: decoded.username,
      role: decoded.role,
      name: decoded.name
    };

    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: `Authentication failed. Invalid, expired, or improperly scoped session token: ${err.message}`
    });
  }
};

const requireRater = (req, res, next) => {
  if (!req.annotator) {
    return res.status(401).json({ success: false, error: 'Unauthorized: No session found.' });
  }

  if (
    req.annotator.role !== 'annotator' ||
    !['rater_1', 'rater_2', 'rater_3'].includes(req.annotator.raterId)
  ) {
    return res.status(403).json({
      success: false,
      error: 'Access denied: Route restricted strictly to human evaluators (rater_1, rater_2, rater_3).'
    });
  }

  next();
};

const requireAdjudicator = (req, res, next) => {
  if (!req.annotator) {
    return res.status(401).json({ success: false, error: 'Unauthorized: No session found.' });
  }

  if (req.annotator.role !== 'adjudicator' || req.annotator.raterId !== 'adjudicator') {
    return res.status(403).json({
      success: false,
      error: 'Access denied: Route restricted strictly to the Senior Panel Adjudicator.'
    });
  }

  next();
};

module.exports = {
  authenticateAnnotator,
  requireRater,
  requireAdjudicator
};
