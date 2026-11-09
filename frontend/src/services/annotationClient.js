/**
 * API Client for CivicEval-III Human Annotation Subsystem.
 * Enforces in-memory/session-only token storage and generic error handling.
 */

const API_BASE = '/api/annotation';

export const getAuthToken = () => {
  return sessionStorage.getItem('civicsense_annotation_token');
};

export const setAuthToken = (token) => {
  if (token) {
    sessionStorage.setItem('civicsense_annotation_token', token);
  } else {
    sessionStorage.removeItem('civicsense_annotation_token');
  }
  // Clear any legacy localStorage token
  try {
    localStorage.removeItem('civicsense_annotation_token');
  } catch (e) {
    // ignore
  }
};

const request = async (endpoint, options = {}) => {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed with status ${response.status}`);
    error.status = response.status;
    error.errorType = data.errorType;
    throw error;
  }

  return data;
};

export const annotationClient = {
  login: async (username, password) => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    if (res.token) {
      setAuthToken(res.token);
    }
    return res;
  },

  logout: () => {
    setAuthToken(null);
  },

  getMe: async () => {
    return request('/auth/me');
  },

  getSummary: async () => {
    return request('/summary');
  },

  getSequence: async () => {
    return request('/sequence');
  },

  getCase: async (caseId) => {
    return request(`/cases/${caseId}`);
  },

  submitRating: async (caseId, submission) => {
    return request(`/cases/${caseId}/submit`, {
      method: 'POST',
      body: JSON.stringify(submission)
    });
  },

  getAdjudicationCases: async () => {
    return request('/adjudication/cases');
  },

  getStageBCase: async (caseId) => {
    return request(`/adjudication/cases/${caseId}`);
  },

  submitConsensus: async (caseId, consensusSubmission) => {
    return request(`/adjudication/cases/${caseId}/consensus`, {
      method: 'POST',
      body: JSON.stringify(consensusSubmission)
    });
  },

  getAuditLogs: async (limit = 100) => {
    return request(`/audit-logs?limit=${limit}`);
  },

  resetSession: async () => {
    return request('/session/reset', { method: 'POST' });
  }
};
