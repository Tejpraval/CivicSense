/**
 * Authentication Service
 * Communicates with real backend (/api/auth) OR explicit mock service if VITE_USE_MOCK_API=true.
 */
import { request, isMockMode, setAuthSession, clearAuthSession } from './apiClient';
import { mockRegister, mockLogin } from './mock/mockAuth';

export const authService = {
  /**
   * Register a new user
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
