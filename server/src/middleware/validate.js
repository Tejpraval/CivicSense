const { body, validationResult } = require('express-validator');
const { reportCategories } = require('../models/Report');

const { cleanupUploadedFiles } = require('./upload');

const handleValidationErrors = async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    if (req.files && req.files.length > 0) {
      await cleanupUploadedFiles(req.files);
    }
    const errorMessages = errors.array().map((err) => err.msg);
    return res.status(400).json({
      success: false,
      error: 'Validation Error',
      details: errorMessages
    });
  }
  next();
};

const parseMultipartReportBody = (req, res, next) => {
  if (req.body && typeof req.body.location === 'string') {
    try {
      req.body.location = JSON.parse(req.body.location);
    } catch (err) {
      // Leave as string so standard validator flags invalid object
    }
  }
  next();
};

const registerValidationRules = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Name is required')
    .isLength({ max: 100 })
    .withMessage('Name cannot exceed 100 characters'),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),
  body('role')
    .optional()
    .isIn(['citizen', 'field_worker', 'supervisor', 'authority', 'admin'])
    .withMessage('Invalid user role specified'),
  handleValidationErrors
];

const loginValidationRules = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required'),
  handleValidationErrors
];

const reportValidationRules = [
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Title is required')
    .isLength({ max: 150 })
    .withMessage('Title cannot exceed 150 characters'),
  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required')
    .isLength({ max: 2000 })
    .withMessage('Description cannot exceed 2000 characters'),
  body('category')
    .trim()
    .notEmpty()
    .withMessage('Category is required')
    .toLowerCase()
    .isIn(reportCategories)
    .withMessage(`Category must be one of: ${reportCategories.join(', ')}`),
  body('location')
    .notEmpty()
    .withMessage('Location details are required')
    .custom((locationObj) => {
      if (typeof locationObj !== 'object' || locationObj === null) {
        throw new Error('Location must be an object');
      }
      if (!locationObj.address || typeof locationObj.address !== 'string' || !locationObj.address.trim()) {
        throw new Error('Location address is required');
      }
      return true;
    }),
  handleValidationErrors
];

module.exports = {
  registerValidationRules,
  loginValidationRules,
  reportValidationRules,
  parseMultipartReportBody
};
