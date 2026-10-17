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
    .isIn(['citizen'])
    .withMessage('Public registration is restricted to citizen accounts only'),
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

const workerRegisterValidationRules = [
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
  body('mobileNumber')
    .trim()
    .notEmpty()
    .withMessage('Mobile number is required')
    .matches(/^\+?[1-9]\d{9,14}$/)
    .withMessage('Please provide a valid mobile number with country/area code (10-15 digits)'),
  body('department')
    .trim()
    .notEmpty()
    .withMessage('Municipal department is required')
    .isLength({ max: 100 })
    .withMessage('Department cannot exceed 100 characters'),
  body('staffIdentifier')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 50 })
    .withMessage('Staff identifier cannot exceed 50 characters'),
  body('role')
    .optional()
    .custom((val) => {
      if (val && val !== 'citizen') {
        throw new Error('Public worker registration cannot specify privileged roles');
      }
      return true;
    }),
  handleValidationErrors
];

const otpSendValidationRules = [
  body('identifier')
    .trim()
    .notEmpty()
    .withMessage('Identifier (mobile number or email) is required'),
  body('purpose')
    .trim()
    .notEmpty()
    .withMessage('OTP purpose is required')
    .isIn(['worker_verification', 'citizen_verification', 'repair_confirmation'])
    .withMessage('Invalid OTP purpose'),
  handleValidationErrors
];

const otpVerifyValidationRules = [
  body('identifier')
    .trim()
    .notEmpty()
    .withMessage('Identifier (mobile number or email) is required'),
  body('otp')
    .trim()
    .notEmpty()
    .withMessage('Verification code is required')
    .matches(/^\d{6}$/)
    .withMessage('Verification code must be exactly 6 digits'),
  body('purpose')
    .trim()
    .notEmpty()
    .withMessage('OTP purpose is required')
    .isIn(['worker_verification', 'citizen_verification', 'repair_confirmation'])
    .withMessage('Invalid OTP purpose'),
  handleValidationErrors
];

module.exports = {
  registerValidationRules,
  workerRegisterValidationRules,
  loginValidationRules,
  reportValidationRules,
  parseMultipartReportBody,
  otpSendValidationRules,
  otpVerifyValidationRules
};

