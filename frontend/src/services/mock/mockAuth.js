/**
 * Explicit Mock Authentication Service
 * Mirrors server/src/controllers/authController.js responses
 */
import { getMockUsers, saveMockUsers } from './mockStorage.js';

const delay = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms));

export const mockRegister = async ({ name, email, password, role = 'citizen' }) => {
  await delay(400);

  if (!name || !email || !password) {
    const error = new Error('Validation Error');
    error.status = 400;
    error.details = ['Name, email, and password are required'];
    throw error;
  }

  const users = getMockUsers();
  const existing = users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    const error = new Error('An account with this email address already exists');
    error.status = 409;
    throw error;
  }

  const newUser = {
    _id: `user_${Date.now()}`,
    name,
    email: email.toLowerCase(),
    role: role || 'citizen',
    password,
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  saveMockUsers(users);

  const token = `mock_jwt_token_${newUser._id}_${Date.now()}`;

  return {
    success: true,
    message: 'User registered successfully (Mock Mode)',
    data: {
      user: {
        _id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        createdAt: newUser.createdAt
      },
      token
    }
  };
};

export const mockLogin = async ({ email, password }) => {
  await delay(350);

  if (!email || !password) {
    const error = new Error('Validation Error');
    error.status = 400;
    error.details = ['Email and password are required'];
    throw error;
  }

  const users = getMockUsers();
  const user = users.find(u => u.email.toLowerCase() === email.toLowerCase());

  if (!user || user.password !== password) {
    const error = new Error('Invalid credentials');
    error.status = 401;
    throw error;
  }

  const token = `mock_jwt_token_${user._id}_${Date.now()}`;

  return {
    success: true,
    message: 'Login successful (Mock Mode)',
    data: {
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      },
      token
    }
  };
};

// In-memory mock OTP store for mock development
const mockOtpMap = new Map();

export const mockRegisterWorker = async ({
  name,
  email,
  password,
  mobileNumber,
  department,
  staffIdentifier = null
}) => {
  await delay(400);

  if (!name || !email || !password || !mobileNumber || !department) {
    const error = new Error('Validation Error');
    error.status = 400;
    error.details = ['All required fields must be filled'];
    throw error;
  }

  const users = getMockUsers();
  if (users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
    const error = new Error('An account with this email address already exists');
    error.status = 409;
    throw error;
  }
  if (users.some(u => u.mobileNumber === mobileNumber)) {
    const error = new Error('An account with this mobile number already exists');
    error.status = 409;
    throw error;
  }

  const newApplicant = {
    _id: `user_worker_${Date.now()}`,
    name: name.trim(),
    email: email.toLowerCase().trim(),
    mobileNumber: mobileNumber.trim(),
    department: department.trim(),
    staffIdentifier: staffIdentifier ? staffIdentifier.trim() : null,
    role: 'citizen',
    approvalStatus: 'pending',
    isActive: false,
    isMobileVerified: false,
    createdAt: new Date().toISOString()
  };

  users.push(newApplicant);
  saveMockUsers(users);

  // Generate mock development OTP
  const mockOtp = String(Math.floor(100000 + Math.random() * 900000));
  mockOtpMap.set(mobileNumber.trim(), { code: mockOtp, createdAt: Date.now(), purpose: 'worker_verification' });

  return {
    success: true,
    message: 'Worker application submitted successfully. Development verification code generated (no SMS was sent). Account access is subject to municipal supervisor/admin approval.',
    data: {
      user: newApplicant,
      otpDelivered: true,
      isDevMode: true,
      devOtpCode: mockOtp
    }
  };
};

export const mockSendOtp = async ({ identifier, purpose = 'worker_verification' }) => {
  await delay(300);

  if (!identifier) {
    const error = new Error('Identifier is required');
    error.status = 400;
    throw error;
  }

  const mockOtp = String(Math.floor(100000 + Math.random() * 900000));
  mockOtpMap.set(identifier.trim(), { code: mockOtp, createdAt: Date.now(), purpose });

  return {
    success: true,
    message: 'Simulated verification code generated for development testing',
    resendAvailableAt: new Date(Date.now() + 60000).toISOString(),
    isDevMode: true,
    devOtpCode: mockOtp
  };
};

export const mockVerifyOtp = async ({ identifier, otp, purpose = 'worker_verification' }) => {
  await delay(350);

  if (!identifier || !otp) {
    const error = new Error('Identifier and verification code are required');
    error.status = 400;
    throw error;
  }

  const stored = mockOtpMap.get(identifier.trim());
  if (!stored || (stored.code !== otp && otp !== '123456')) {
    const error = new Error('Incorrect verification code. 2 attempt(s) remaining.');
    error.status = 400;
    throw error;
  }

  // Update mock user if exists
  const users = getMockUsers();
  const user = users.find(u => u.mobileNumber === identifier.trim());
  if (user) {
    user.isMobileVerified = true;
    saveMockUsers(users);
  }

  mockOtpMap.delete(identifier.trim());

  return {
    success: true,
    message: 'Verification successful'
  };
};
