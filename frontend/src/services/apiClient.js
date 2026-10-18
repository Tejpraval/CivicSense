/**
 * Base API Client for CivicSense
 * Handles base URL, auth token injection, response parsing, and standard error normalization.
 */

const getEnvVar = (key, fallback = '') => {
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key] !== undefined) {
    return import.meta.env[key];
  }
  if (typeof process !== 'undefined' && process.env && process.env[key] !== undefined) {
    return process.env[key];
  }
  return fallback;
};

const API_BASE_URL = getEnvVar('VITE_API_BASE_URL', 'http://localhost:5000/api');

export const isMockMode = () => {
  return getEnvVar('VITE_USE_MOCK_API') === 'true';
};

export const getAuthToken = () => {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem('civicsense_token') || null;
};

export const setAuthSession = (token, user) => {
  if (typeof localStorage === 'undefined') return;
  if (token) localStorage.setItem('civicsense_token', token);
  if (user) localStorage.setItem('civicsense_user', JSON.stringify(user));
};

export const clearAuthSession = () => {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem('civicsense_token');
  localStorage.removeItem('civicsense_user');
};

export const getStoredUser = () => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem('civicsense_user');
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error('Failed to parse stored user from localStorage', err);
    return null;
  }
};

/**
 * Standard fetch wrapper
 */
export const request = async (endpoint, options = {}) => {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {})
  };
  if (isFormData && headers['Content-Type']) {
    delete headers['Content-Type'];
  }

  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers
    });

    // Parse JSON if possible
    let data = null;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      data = { message: text };
    }

    if (!response.ok) {
      if (response.status === 401) {
        clearAuthSession();
        window.dispatchEvent(new CustomEvent('civicsense:unauthorized'));
      }

      const error = new Error(
        data?.error || data?.message || `HTTP Error ${response.status}: ${response.statusText}`
      );
      error.status = response.status;
      error.details = data?.details || null;
      error.data = data?.data || null;
      error.code = data?.code || null;
      throw error;
    }

    return data;
  } catch (error) {
    // If it's a browser TypeError (e.g. Failed to fetch / connection refused)
    if (error instanceof TypeError && error.message.includes('fetch')) {
      const connError = new Error(
        `Unable to reach CivicSense backend at ${API_BASE_URL}. Ensure the backend server is running, or set VITE_USE_MOCK_API=true in .env for isolated frontend development.`
      );
      connError.isConnectionError = true;
      throw connError;
    }
    throw error;
  }
};
