/**
 * Authentication Service
 * Communicates with real backend (/api/auth) OR explicit mock service if VITE_USE_MOCK_API=true.
 */
import { request, isMockMode, setAuthSession, clearAuthSession } from './apiClient.js';
import {
  mockRegister,
  mockLogin,
  mockRegisterWorker,
  mockSendOtp,
  mockVerifyOtp
} from './mock/mockAuth.js';

export const authService = {
  /**
    * Register a new citizen user
    * Contract: POST /api/auth/register
    */
  async register({ name, email, password, role = 'citizen' }) {
    if (isMockMode()) {
      const response = await mockRegister({ name, email, password, role });
      setAuthSession(response.data.token, response.data.user);
      return response.data;
    }

    const response = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, role })
    });

    if (response.success && response.data?.token) {
      setAuthSession(response.data.token, response.data.user);
    }
    return response.data;
  },

  /**
    * Register a new field worker applicant (pending approval)
    * Contract: POST /api/auth/register-worker
    */
  async registerWorker({
    name,
    email,
    password,
    mobileNumber,
    department,
    staffIdentifier = null
  }) {
    if (isMockMode()) {
      const response = await mockRegisterWorker({
        name,
        email,
        password,
        mobileNumber,
        department,
        staffIdentifier
      });
      return response;
    }

    const response = await request('/auth/register-worker', {
      method: 'POST',
      body: JSON.stringify({
        name,
        email,
        password,
        mobileNumber,
        department,
        staffIdentifier
      })
    });

    return response;
  },

  /**
    * Request / resend an OTP
    * Contract: POST /api/auth/otp/send
    */
  async sendOtp({ identifier, purpose = 'worker_verification' }) {
    if (isMockMode()) {
      return await mockSendOtp({ identifier, purpose });
    }

    return await request('/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify({ identifier, purpose })
    });
  },

  /**
    * Verify a submitted OTP
    * Contract: POST /api/auth/otp/verify
    */
  async verifyOtp({ identifier, otp, purpose = 'worker_verification' }) {
    if (isMockMode()) {
      return await mockVerifyOtp({ identifier, otp, purpose });
    }

    return await request('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ identifier, otp, purpose })
    });
  },

  /**
    * Login user
    * Contract: POST /api/auth/login
    */
  async login({ email, password }) {
    if (isMockMode()) {
      const response = await mockLogin({ email, password });
      setAuthSession(response.data.token, response.data.user);
      return response.data;
    }

    const response = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    if (response.success && response.data?.token) {
      setAuthSession(response.data.token, response.data.user);
    }
    return response.data;
  },

  /**
    * Logout user and remove session
    */
  logout() {
    clearAuthSession();
  }
};
