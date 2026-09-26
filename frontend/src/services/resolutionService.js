/**
 * Resolution Service
 * Handles citizen resolution verification, feedback, dispute, and retrieval.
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
  }
};
