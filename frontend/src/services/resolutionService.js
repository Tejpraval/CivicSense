/**
 * Resolution Service
 * Handles citizen resolution verification, feedback, dispute, and retrieval (M4C.6),
 * as well as supervisor verification queue, detail, Vision AI analysis,
 * verification approval, and rework rejection (M4C.7).
 */
import { request } from './apiClient';

export const resolutionService = {
  /**
   * Get active resolution for a citizen's report
   * Contract: GET /api/resolutions/report/:reportId
   * @param {string} reportId
   * @returns {Promise<Object>} { resolution, incident, message }
   */
  async getResolutionForReport(reportId) {
    const response = await request(`/resolutions/report/${reportId}`);
    return response.data;
  },

  /**
   * Citizen confirms verified resolution and closes it
   * Contract: POST /api/resolutions/:id/confirm
   * @param {string} resolutionId
   * @param {Object} payload - { feedbackRating?: number, comments?: string }
   * @returns {Promise<Object>} { resolution, incident }
   */
  async confirmResolution(resolutionId, { feedbackRating = null, comments = '' } = {}) {
    const payload = {};
    if (feedbackRating !== null && feedbackRating !== undefined) {
      payload.feedbackRating = Number(feedbackRating);
    }
    if (comments && typeof comments === 'string' && comments.trim()) {
      payload.comments = comments.trim();
    }

    const response = await request(`/resolutions/${resolutionId}/confirm`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return response.data;
  },

  /**
   * Citizen disputes verified resolution, returning incident to investigation
   * Contract: POST /api/resolutions/:id/dispute
   * @param {string} resolutionId
   * @param {Object} payload - { disputeReason: string }
   * @returns {Promise<Object>} { resolution, incident }
   */
  async disputeResolution(resolutionId, { disputeReason }) {
    const response = await request(`/resolutions/${resolutionId}/dispute`, {
      method: 'POST',
      body: JSON.stringify({ disputeReason: disputeReason.trim() })
    });
    return response.data;
  },

  /**
   * Retrieves resolutions waiting for supervisor verification.
   * Contract: GET /api/resolutions/pending
   * @param {Object} params - { department?: string, priority?: string, page?: number, limit?: number }
   * @returns {Promise<Object>} { resolutions: [], pagination: { total, page, pages } }
   */
  async getPendingResolutions({ department, priority, page = 1, limit = 20 } = {}) {
    const query = new URLSearchParams();
    if (department) query.set('department', department);
    if (priority) query.set('priority', priority);
    if (page) query.set('page', String(page));
    if (limit) query.set('limit', String(limit));

    const queryString = query.toString() ? `?${query.toString()}` : '';
    const response = await request(`/resolutions/pending${queryString}`);
    return {
      resolutions: response.data || [],
      pagination: response.pagination || { total: 0, page: 1, pages: 1 }
    };
  },

  /**
   * Retrieves a single resolution with incident, assignment, and audit trail context.
   * Contract: GET /api/resolutions/:id
   * @param {string} resolutionId
   * @returns {Promise<Object>} { resolution, incident, assignment, auditTrail }
   */
  async getResolution(resolutionId) {
    const response = await request(`/resolutions/${resolutionId}`);
    return response.data;
  },

  /**
   * Triggers multimodal Vision AI advisory assessment on resolution Before/After evidence.
   * Contract: POST /api/resolutions/:id/analyze-vision
   * @param {string} resolutionId
   * @returns {Promise<Object>} { resolutionId, aiVerificationAssistance }
   */
  async analyzeResolutionVision(resolutionId) {
    const response = await request(`/resolutions/${resolutionId}/analyze-vision`, {
      method: 'POST'
    });
    return response.data;
  },

  /**
   * Supervisor / Authority verifies completed resolution and marks Incident as resolved.
   * Contract: POST /api/resolutions/:id/verify
   * @param {string} resolutionId
   * @param {Object} payload - { verificationNotes?: string }
   * @returns {Promise<Object>} { resolution, incident }
   */
  async verifyResolution(resolutionId, { verificationNotes = '' } = {}) {
    const payload = {};
    if (verificationNotes && typeof verificationNotes === 'string' && verificationNotes.trim()) {
      payload.verificationNotes = verificationNotes.trim();
    }

    const response = await request(`/resolutions/${resolutionId}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return response.data;
  },

  /**
   * Supervisor / Authority rejects resolution and dispatches assignment back for rework.
   * Contract: POST /api/resolutions/:id/reject
   * @param {string} resolutionId
   * @param {Object} payload - { reason: string }
   * @returns {Promise<Object>} { resolution, assignment }
   */
  async rejectResolution(resolutionId, { reason }) {
    const response = await request(`/resolutions/${resolutionId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason ? reason.trim() : '' })
    });
    return response.data;
  },

  /**
   * Helper to construct authenticated resolution evidence image URL
   * @param {string} resolutionId
   * @param {string} filename
   * @returns {string} URL path
   */
  getResolutionImageUrl(resolutionId, filename) {
    return `/api/resolutions/${resolutionId}/images/${filename}`;
  }
};
