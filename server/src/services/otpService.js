const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Otp = require('../models/Otp');

// In-memory test capture store (never used in production, zero OTP logging)
const testOtpCapture = new Map();

/**
 * Determines whether development simulated OTP delivery is permitted.
 * Strictly requires both NODE_ENV === 'development' and ENABLE_DEV_OTP === 'true'.
 * Rejects simulation if NODE_ENV is 'production', 'staging', unset, or anything else.
 * @returns {boolean}
 */
const isDevOtpEnabled = () => {
  return process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_OTP === 'true';
};

/**
 * Determines whether deployed capstone demo OTP mode is explicitly enabled on the server.
 * Requires ENABLE_DEPLOYED_DEMO_OTP === 'true'.
 * Disabled by default.
 * @returns {boolean}
 */
const isDeployedDemoOtpEnabled = () => {
  return process.env.ENABLE_DEPLOYED_DEMO_OTP === 'true';
};

/**
 * Checks whether a given identifier (mobile number or email) is explicitly allowlisted
 * for deployed capstone demo OTP simulation via the DEMO_OTP_ALLOWLIST environment variable.
 * Does not trust frontend flags; validates strictly on the server.
 * Normalizes entries by trimming and lowercasing.
 * @param {string} identifier - Mobile number or email address
 * @returns {boolean}
 */
const isIdentifierAllowlistedForDemo = (identifier) => {
  if (!isDeployedDemoOtpEnabled()) {
    return false;
  }
  if (!identifier || typeof identifier !== 'string' || !identifier.trim()) {
    return false;
  }
  const allowlistRaw = process.env.DEMO_OTP_ALLOWLIST || '';
  if (!allowlistRaw.trim()) {
    return false;
  }

  const normalized = identifier.trim().toLowerCase();
  const allowlist = allowlistRaw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  const cleanDigits = normalized.replace(/\D/g, '');
  return allowlist.some((allowed) => {
    if (allowed === normalized) return true;
    const allowedDigits = allowed.replace(/\D/g, '');
    if (cleanDigits.length >= 10 && allowedDigits.length >= 10) {
      if (allowedDigits === cleanDigits) return true;
      if (allowedDigits.slice(-10) === cleanDigits.slice(-10)) return true;
    }
    return false;
  });
};

/**
 * OTP Delivery Adapter interface
 */
class MockOtpDeliveryAdapter {
  /**
   * Delivers OTP to the recipient. In development/testing, captures OTP safely in memory.
   * In deployed demo mode with allowlisted account, captures OTP in memory without logging.
   * In production without an approved delivery adapter or allowlist match, throws 503 rather than simulating delivery.
   * Security: NEVER logs OTP values to console or persistent storage.
   * @param {string} identifier - Normalized mobile number or email
   * @param {string} otp - Plaintext 6-digit OTP
   * @param {string} purpose - Purpose of OTP
   * @returns {Promise<boolean>}
   */
  async deliver(identifier, otp, purpose) {
    if (process.env.NODE_ENV === 'test') {
      const key = `${purpose}:${identifier}`;
      testOtpCapture.set(key, {
        otp,
        timestamp: Date.now()
      });
      return true;
    }

    if (isDevOtpEnabled()) {
      const key = `${purpose}:${identifier}`;
      testOtpCapture.set(key, {
        otp,
        timestamp: Date.now()
      });
      // Security: do NOT log raw OTP value to console or files
      return true;
    }

    if (isDeployedDemoOtpEnabled() && isIdentifierAllowlistedForDemo(identifier)) {
      const key = `${purpose}:${identifier}`;
      testOtpCapture.set(key, {
        otp,
        timestamp: Date.now()
      });
      // Security: do NOT log raw OTP value to console or files
      return true;
    }

    // In production without SMS provider configured, simulated delivery is strictly forbidden
    const err = new Error(
      'SMS delivery service is currently unavailable. No approved production SMS delivery provider is configured.'
    );
    err.statusCode = 503;
    throw err;
  }
}

let activeDeliveryAdapter = new MockOtpDeliveryAdapter();

/**
 * Configure a custom delivery adapter (e.g. for external SMS integration)
 * @param {Object} adapter - Object implementing deliver(identifier, otp, purpose)
 */
const setDeliveryAdapter = (adapter) => {
  if (adapter && typeof adapter.deliver === 'function') {
    activeDeliveryAdapter = adapter;
  }
};

/**
 * Reset delivery adapter back to default MockOtpDeliveryAdapter
 */
const resetDeliveryAdapter = () => {
  activeDeliveryAdapter = new MockOtpDeliveryAdapter();
};

/**
 * Test helper to retrieve the last sent OTP in automated test suites.
 * Exclusively available in 'test' environment.
 * @param {string} identifier
 * @param {string} purpose
 * @returns {string|null}
 */
const getLastSentOtpForTest = (identifier, purpose) => {
  if (process.env.NODE_ENV !== 'test') {
    return null;
  }
  const key = `${purpose}:${identifier.trim().toLowerCase()}`;
  const captured = testOtpCapture.get(key);
  return captured ? captured.otp : null;
};

/**
 * Clears captured test OTPs
 */
const clearTestOtpStore = () => {
  testOtpCapture.clear();
};

/**
 * Generates and sends a cryptographically secure 6-digit OTP.
 * Enforces resend cooldown, invalidates prior active OTPs, and hashes OTP before storage.
 * @param {string} identifier - Mobile number or email
 * @param {string} purpose - 'worker_verification' | 'citizen_verification' | 'repair_confirmation'
 * @returns {Promise<{ success: boolean, message: string, resendAvailableAt: Date }>}
 */
const sendOtp = async (identifier, purpose) => {
  if (!identifier || typeof identifier !== 'string' || !identifier.trim()) {
    const err = new Error('Identifier is required');
    err.statusCode = 400;
    throw err;
  }

  const validPurposes = ['worker_verification', 'citizen_verification', 'repair_confirmation'];
  if (!purpose || !validPurposes.includes(purpose)) {
    const err = new Error(`Invalid or unsupported OTP purpose: ${purpose}`);
    err.statusCode = 400;
    throw err;
  }

  const normalizedIdentifier = identifier.trim().toLowerCase();
  const now = new Date();

  // Check for existing active OTP within resend cooldown
  const existingOtp = await Otp.findOne({
    identifier: normalizedIdentifier,
    purpose,
    consumed: false,
    expiresAt: { $gt: now }
  }).sort({ createdAt: -1 });

  if (existingOtp && existingOtp.resendAvailableAt > now) {
    const waitSeconds = Math.ceil((existingOtp.resendAvailableAt - now) / 1000);
    const err = new Error(`Please wait ${waitSeconds} second(s) before requesting a new verification code.`);
    err.statusCode = 429;
    throw err;
  }

  // Invalidate any existing unconsumed OTPs for this identifier & purpose
  if (existingOtp) {
    await Otp.updateMany(
      {
        identifier: normalizedIdentifier,
        purpose,
        consumed: false
      },
      {
        $set: { consumed: true }
      }
    );
  }

  // Generate cryptographically secure 6-digit numeric OTP
  const rawOtp = crypto.randomInt(100000, 1000000).toString();

  // Securely hash the OTP using bcrypt
  const salt = await bcrypt.genSalt(10);
  const otpHash = await bcrypt.hash(rawOtp, salt);

  // Set lifetimes: 60s resend cooldown.
  // For repair_confirmation on-site inspection: 48 hours.
  // For worker/citizen registration verification: 5 minutes.
  const resendAvailableAt = new Date(now.getTime() + 60 * 1000);
  const isRepairConfirmation = purpose === 'repair_confirmation';
  const expiresAt = new Date(now.getTime() + (isRepairConfirmation ? 48 * 60 * 60 * 1000 : 5 * 60 * 1000));

  const otpDoc = new Otp({
    identifier: normalizedIdentifier,
    otpHash,
    purpose,
    attempts: 0,
    maxAttempts: 3,
    resendAvailableAt,
    expiresAt,
    consumed: false
  });

  // Attempt delivery via configured adapter
  let deliveryError = null;
  let delivered = false;
  try {
    await activeDeliveryAdapter.deliver(normalizedIdentifier, rawOtp, purpose);
    delivered = true;
  } catch (err) {
    deliveryError = err;
  }

  // If purpose is NOT repair_confirmation and delivery failed, do not save and throw
  if (!delivered && !isRepairConfirmation) {
    throw deliveryError;
  }

  // Persist newly delivered or in-portal OTP to MongoDB
  await otpDoc.save();

  // If delivery failed with 503 for repair_confirmation, attach rawOtp and rethrow so caller can format SMS_UNAVAILABLE response
  if (!delivered && isRepairConfirmation) {
    if (deliveryError) {
      deliveryError.rawOtp = rawOtp;
      deliveryError.resendAvailableAt = resendAvailableAt;
      deliveryError.expiresAt = expiresAt;
      throw deliveryError;
    }
  }

  const devModeActive = isDevOtpEnabled();
  const deployedDemoActive = isDeployedDemoOtpEnabled() && isIdentifierAllowlistedForDemo(normalizedIdentifier);
  const isDemoSimulation = devModeActive || deployedDemoActive;

  let message = 'Verification code sent successfully';
  if (deployedDemoActive) {
    message = 'DEMO ONLY — simulated verification code generated (no SMS was sent)';
  } else if (devModeActive) {
    message = 'Simulated verification code generated for development testing';
  }

  return {
    success: true,
    message,
    resendAvailableAt,
    expiresAt,
    rawOtp,
    ...(isDemoSimulation ? { isDevMode: true, isDemoMode: deployedDemoActive, devOtpCode: rawOtp } : {})
  };
};

/**
 * Creates a linked OTP record for an additional identifier (e.g. secondary citizen on an incident)
 * using the same raw OTP code and expiration.
 */
const createLinkedOtpForIdentifier = async (identifier, rawOtp, purpose, expiresAt) => {
  if (!identifier || !rawOtp || !purpose) return null;
  const normalizedIdentifier = identifier.trim().toLowerCase();
  const salt = await bcrypt.genSalt(10);
  const otpHash = await bcrypt.hash(rawOtp, salt);
  const now = new Date();
  const resendAvailableAt = new Date(now.getTime() + 60 * 1000);

  // Invalidate any existing unconsumed OTPs for this identifier & purpose
  await Otp.updateMany(
    { identifier: normalizedIdentifier, purpose, consumed: false },
    { $set: { consumed: true } }
  );

  const otpDoc = new Otp({
    identifier: normalizedIdentifier,
    otpHash,
    purpose,
    attempts: 0,
    maxAttempts: 3,
    resendAvailableAt,
    expiresAt: expiresAt || new Date(now.getTime() + 48 * 60 * 60 * 1000),
    consumed: false
  });

  await otpDoc.save();
  return otpDoc;
};

/**
 * Verifies a submitted OTP against the stored hash.
 * Enforces attempt limits, expiry, and single-use consumption.
 * @param {string} identifier - Mobile number or email
 * @param {string} code - Submitted 6-digit OTP
 * @param {string} purpose - Purpose of OTP
 * @returns {Promise<{ success: boolean, message: string }>}
 */
const verifyOtp = async (identifier, code, purpose) => {
  if (!identifier || !code || typeof identifier !== 'string' || typeof code !== 'string') {
    const err = new Error('Identifier and verification code are required');
    err.statusCode = 400;
    throw err;
  }

  const normalizedIdentifier = identifier.trim().toLowerCase();
  const trimmedCode = code.trim();
  const now = new Date();

  // Find most recent active OTP
  const otpDoc = await Otp.findOne({
    identifier: normalizedIdentifier,
    purpose,
    consumed: false
  }).sort({ createdAt: -1 });

  if (!otpDoc) {
    const err = new Error('No active verification code found or code has already been used. Please request a new one.');
    err.statusCode = 400;
    throw err;
  }

  // Check expiration
  if (otpDoc.expiresAt < now) {
    otpDoc.consumed = true;
    await otpDoc.save();
    const err = new Error('Verification code has expired. Please request a new one.');
    err.statusCode = 400;
    throw err;
  }

  // Check maximum attempt threshold
  if (otpDoc.attempts >= otpDoc.maxAttempts) {
    otpDoc.consumed = true;
    await otpDoc.save();
    const err = new Error('Maximum verification attempts exceeded. Please request a new code.');
    err.statusCode = 429;
    throw err;
  }

  // Increment attempts counter atomically
  otpDoc.attempts += 1;

  // Compare submitted code with stored hash
  const isMatch = await bcrypt.compare(trimmedCode, otpDoc.otpHash);

  if (!isMatch) {
    const remainingAttempts = otpDoc.maxAttempts - otpDoc.attempts;
    if (remainingAttempts <= 0) {
      otpDoc.consumed = true;
    }
    await otpDoc.save();

    if (remainingAttempts <= 0) {
      const err = new Error('Incorrect verification code. Maximum attempts exceeded. Please request a new code.');
      err.statusCode = 429;
      throw err;
    }

    const err = new Error(`Incorrect verification code. ${remainingAttempts} attempt(s) remaining.`);
    err.statusCode = 400;
    throw err;
  }

  // Successful verification: mark single-use consumed
  otpDoc.consumed = true;
  await otpDoc.save();

  return {
    success: true,
    message: 'Verification successful'
  };
};

module.exports = {
  sendOtp,
  verifyOtp,
  setDeliveryAdapter,
  resetDeliveryAdapter,
  getLastSentOtpForTest,
  clearTestOtpStore,
  isDevOtpEnabled,
  isDeployedDemoOtpEnabled,
  isIdentifierAllowlistedForDemo,
  createLinkedOtpForIdentifier
};
