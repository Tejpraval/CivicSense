const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * Protect routes - verifies Bearer JWT token and attaches authenticated user object to req.user.
 */
const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const secret = process.env.JWT_SECRET || 'civicsense_jwt_secret_key_change_in_production_2026';
      const decoded = jwt.verify(token, secret);

      req.user = await User.findById(decoded.id).select('-password');

      if (!req.user) {
        return res.status(401).json({
          success: false,
          error: 'User account not found'
        });
      }

      if (req.user.isActive === false) {
        return res.status(403).json({
          success: false,
          error: 'Account has been suspended or deactivated. Please contact municipal administration.'
        });
      }

      return next();
    } catch (error) {
      return res.status(401).json({
        success: false,
        error: 'Not authorized, token failed or expired'
      });
    }
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Not authorized, no token provided'
    });
  }
};

/**
 * Grant access to specific roles (RBAC)
 * @param  {...string} roles - Permitted roles (e.g. 'authority', 'admin')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `User role '${req.user ? req.user.role : 'guest'}' is not authorized to access this resource`
      });
    }

    if (req.user.role === 'field_worker' && (req.user.approvalStatus === 'pending' || req.user.approvalStatus === 'rejected')) {
      return res.status(403).json({
        success: false,
        error: 'Field worker account requires verified administrative approval.'
      });
    }

    next();
  };
};

module.exports = { protect, authorize };
