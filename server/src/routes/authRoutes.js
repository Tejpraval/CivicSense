const express = require('express');
const router = express.Router();
const {
  register,
  registerWorker,
  login,
  sendOtp,
  verifyOtp
} = require('../controllers/authController');
const {
  registerValidationRules,
  workerRegisterValidationRules,
  loginValidationRules,
  otpSendValidationRules,
  otpVerifyValidationRules
} = require('../middleware/validate');

// Public citizen registration
router.post('/register', ...registerValidationRules, register);

// Public field worker applicant registration
router.post('/register-worker', ...workerRegisterValidationRules, registerWorker);

// User login
router.post('/login', ...loginValidationRules, login);

// Mobile OTP verification routes
router.post('/otp/send', ...otpSendValidationRules, sendOtp);
router.post('/otp/verify', ...otpVerifyValidationRules, verifyOtp);

module.exports = router;
