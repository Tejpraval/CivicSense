const jwt = require('jsonwebtoken');
const User = require('../models/User');
const otpService = require('../services/otpService');

/**
 * Generate JWT token
 * @param {string} userId
 * @param {string} role
 */
const generateToken = (userId, role) => {
  const secret = process.env.JWT_SECRET || 'civicsense_jwt_secret_key_change_in_production_2026';
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign({ id: userId, role }, secret, { expiresIn });
};

/**
 * @desc    Register a new citizen user
 * @route   POST /api/auth/register
 * @access  Public
 */
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    // Check if email already registered
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        error: 'An account with this email address already exists'
      });
    }

    // Public registration strictly assigns the 'citizen' role and active status
    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: 'citizen',
      approvalStatus: 'none',
      isActive: true
    });

    const token = generateToken(user._id, user.role);

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt
        },
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Submit field worker applicant registration
 * @route   POST /api/auth/register-worker
 * @access  Public
 */
const registerWorker = async (req, res, next) => {
  try {
    const {
      name,
      email,
      password,
      mobileNumber,
      department,
      staffIdentifier
    } = req.body;

    const normalizedEmail = email.toLowerCase().trim();
    const normalizedMobile = mobileNumber.trim();

    // Check if email already registered
    const existingEmail = await User.findOne({ email: normalizedEmail });
    if (existingEmail) {
      return res.status(409).json({
        success: false,
        error: 'An account with this email address already exists'
      });
    }

    // Check if mobile number already registered
    const existingMobile = await User.findOne({ mobileNumber: normalizedMobile });
    if (existingMobile) {
      return res.status(409).json({
        success: false,
        error: 'An account with this mobile number already exists'
      });
    }

    // Public registration strictly creates unprivileged pending applicant:
    // role is 'citizen', approvalStatus is 'pending', isActive is false
    const workerUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      mobileNumber: normalizedMobile,
      department: department.trim(),
      staffIdentifier: staffIdentifier ? staffIdentifier.trim() : null,
      role: 'citizen',
      approvalStatus: 'pending',
      isActive: false,
      isMobileVerified: false
    });

    // Automatically trigger OTP verification to applicant's mobile number if delivery provider is operational
    let otpDelivered = false;
    let deliveryNotice = '';
    let devOtpCode = null;
    let isDevMode = false;
    let isDemoMode = false;

    try {
      const otpResult = await otpService.sendOtp(normalizedMobile, 'worker_verification');
      otpDelivered = true;
      if ((otpResult.isDevMode || otpResult.isDemoMode) && otpResult.devOtpCode) {
        isDevMode = true;
        isDemoMode = true;
        devOtpCode = otpResult.devOtpCode;
      }
    } catch (otpErr) {
      otpDelivered = false;
      if (otpErr.statusCode === 503) {
        deliveryNotice = ' SMS delivery service is currently unconfigured or unavailable; please contact municipal administration for verification.';
      } else {
        deliveryNotice = ' Note: Verification code could not be automatically dispatched. You may request a code once available.';
      }
    }

    const message = (isDevMode || isDemoMode)
      ? 'Worker application submitted successfully. DEMO ONLY verification code generated (no SMS was sent). Account access is subject to municipal supervisor/admin approval.'
      : otpDelivered
        ? 'Worker application submitted successfully. Verification code sent to your mobile number. Account access is subject to municipal supervisor/admin approval.'
        : `Worker application submitted successfully.${deliveryNotice} Account access is subject to municipal supervisor/admin approval.`;

    // Do NOT issue or return a JWT token for pending applicants
    res.status(201).json({
      success: true,
      message,
      data: {
        user: {
          _id: workerUser._id,
          name: workerUser.name,
          email: workerUser.email,
          mobileNumber: workerUser.mobileNumber,
          department: workerUser.department,
          staffIdentifier: workerUser.staffIdentifier,
          role: workerUser.role,
          approvalStatus: workerUser.approvalStatus,
          isMobileVerified: workerUser.isMobileVerified
        },
        otpDelivered,
        ...((isDevMode || isDemoMode) && devOtpCode ? { isDevMode: true, isDemoMode: true, devOtpCode } : {})
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Authenticate user & get token
 * @route   POST /api/auth/login
 * @access  Public
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Fetch user with password field included
    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials'
      });
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials'
      });
    }

    // Check account active and approval status
    if (user.isActive === false) {
      if (user.approvalStatus === 'pending') {
        const isMobileUnverified = !user.isMobileVerified;
        return res.status(403).json({
          success: false,
          code: isMobileUnverified ? 'MOBILE_VERIFICATION_PENDING' : 'APPROVAL_PENDING',
          error: isMobileUnverified
            ? 'Your worker application is pending administrative review, but mobile phone verification is incomplete. Please complete mobile verification so a supervisor can approve your application.'
            : 'Your worker application is currently pending administrative review. You will receive access once approved by a supervisor or administrator.',
          data: {
            mobileNumber: user.mobileNumber,
            isMobileVerified: user.isMobileVerified || false
          }
        });
      }
      if (user.approvalStatus === 'rejected') {
        return res.status(403).json({
          success: false,
          error: 'Your worker application was rejected. Please contact municipal administration for further details.'
        });
      }
      return res.status(403).json({
        success: false,
        error: 'Account has been suspended or deactivated. Please contact municipal administration.'
      });
    }

    const token = generateToken(user._id, user.role);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          workerId: user.workerId || null,
          department: user.department || null,
          approvalStatus: user.approvalStatus || 'none',
          isMobileVerified: user.isMobileVerified || false
        },
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Helper to locate an existing worker applicant by exact phone, email, or trailing digits.
 * Strict security: Prioritizes exact matches. Only uses trailing 10 digits if unambiguous (exactly 1 match).
 */
const findWorkerApplicant = async (identifier) => {
  if (!identifier || typeof identifier !== 'string' || !identifier.trim()) return null;
  const trimmed = identifier.trim();
  const lower = trimmed.toLowerCase();
  const cleanDigits = trimmed.replace(/\D/g, '');

  // 1. Stage 1: Exact match first (exact email or exact mobileNumber with country code)
  const exactApplicant = await User.findOne({
    $or: [
      { mobileNumber: trimmed },
      { email: lower }
    ],
    approvalStatus: { $in: ['pending', 'approved'] }
  });

  if (exactApplicant) {
    return exactApplicant;
  }

  // 2. Stage 2: Fallback to trailing 10 digits ONLY if cleanDigits has at least 10 digits and input is not an email
  if (!trimmed.includes('@') && cleanDigits.length >= 10) {
    const last10 = cleanDigits.slice(-10);
    const matches = await User.find({
      mobileNumber: new RegExp(`${last10}$`),
      approvalStatus: { $in: ['pending', 'approved'] }
    });

    // Security invariant: If multiple distinct records exist with the same trailing 10 digits
    // (e.g. different country codes), do NOT guess; require the user to provide the exact country code.
    if (matches.length === 1) {
      return matches[0];
    }
  }

  return null;
};

/**
 * @desc    Request a verification OTP
 * @route   POST /api/auth/otp/send
 * @access  Public
 */
const sendOtp = async (req, res, next) => {
  try {
    const { identifier, purpose } = req.body;

    // Strict purpose isolation: repair confirmation codes MUST NOT be requested via public auth endpoints in production or deployed demo mode
    if (purpose === 'repair_confirmation' && (otpService.isDeployedDemoOtpEnabled() || process.env.NODE_ENV === 'production')) {
      return res.status(400).json({
        success: false,
        error: 'Repair confirmation codes cannot be requested through public authentication endpoints. Use the authenticated resolution endpoint.'
      });
    }

    let targetIdentifier = identifier?.trim();

    // In deployed demo mode, prevent arbitrary code generation: verify worker applicant exists
    if (purpose === 'worker_verification' && otpService.isDeployedDemoOtpEnabled()) {
      const existingWorker = await findWorkerApplicant(identifier);
      if (!existingWorker) {
        return res.status(404).json({
          success: false,
          error: 'No worker application found with this mobile number or email'
        });
      }

      // If applicant exists and an email was provided, prefer dispatching to their registered mobile number
      if (targetIdentifier && targetIdentifier.includes('@') && existingWorker.mobileNumber) {
        targetIdentifier = existingWorker.mobileNumber;
      }
    }

    const result = await otpService.sendOtp(targetIdentifier, purpose);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify a submitted OTP
 * @route   POST /api/auth/otp/verify
 * @access  Public
 */
const verifyOtp = async (req, res, next) => {
  try {
    const { identifier, otp, purpose } = req.body;

    let result;
    try {
      result = await otpService.verifyOtp(identifier, otp, purpose);
    } catch (firstErr) {
      // If direct match failed for worker_verification, check if an existing worker applicant has an alternate identifier format
      if (purpose === 'worker_verification') {
        const applicant = await findWorkerApplicant(identifier);
        let recovered = false;
        if (applicant) {
          const alternateIdentifiers = [applicant.mobileNumber, applicant.email].filter(
            (id) => id && id.toLowerCase() !== identifier.trim().toLowerCase()
          );
          for (const altId of alternateIdentifiers) {
            try {
              result = await otpService.verifyOtp(altId, otp, purpose);
              recovered = true;
              break;
            } catch (_) {
              // try next alternate identifier
            }
          }
        }
        if (!recovered) {
          throw firstErr;
        }
      } else {
        throw firstErr;
      }
    }

    // If verification succeeded, update applicant document
    if (purpose === 'worker_verification' || purpose === 'citizen_verification') {
      const applicant = await findWorkerApplicant(identifier);
      if (applicant) {
        // Securely update the exact applicant record by unique _id
        await User.findByIdAndUpdate(applicant._id, { $set: { isMobileVerified: true } });
      } else {
        await User.updateMany(
          { $or: [{ mobileNumber: identifier.trim() }, { email: identifier.trim().toLowerCase() }] },
          { $set: { isMobileVerified: true } }
        );
      }
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  registerWorker,
  login,
  sendOtp,
  verifyOtp
};
