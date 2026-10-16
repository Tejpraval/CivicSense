/**
 * CivicSense Assignment Service
 * Handles field worker work order tasks, lifecycle transitions, draft evidence uploads,
 * and work completion resolution submissions.
 * Strictly encapsulates REST endpoints in server/src/routes/assignmentRoutes.js
 */
import { request } from './apiClient';

export const assignmentService = {
  /**
   * Retrieves tasks assigned to the authenticated field worker.
   * Contract: GET /api/assignments/my-tasks
   * @param {Object} params - { status?: string, priority?: string, page?: number, limit?: number }
   * @returns {Promise<Object>} { data: assignments[], pagination: { total, page, pages } }
   */
  async getMyTasks({ status, priority, page = 1, limit = 20 } = {}) {
    const query = new URLSearchParams();
    if (status) query.set('status', status);
    if (priority) query.set('priority', priority);
    if (page) query.set('page', String(page));
    if (limit) query.set('limit', String(limit));

    const queryString = query.toString() ? `?${query.toString()}` : '';
    const response = await request(`/assignments/my-tasks${queryString}`);
    return {
      assignments: response.data || [],
      pagination: response.pagination || { total: 0, page: 1, pages: 1 }
    };
  },

  /**
   * Retrieves single assignment details and linked resolution (if any).
   * Contract: GET /api/assignments/:id
   * @param {string} assignmentId
   * @returns {Promise<Object>} { assignment, resolution }
   */
  async getAssignment(assignmentId) {
    const response = await request(`/assignments/${assignmentId}`);
    return {
      assignment: response.data,
      resolution: response.resolution || null
    };
  },

  /**
   * Field worker accepts assigned work order (assigned -> accepted).
   * Contract: POST /api/assignments/:id/accept
   * @param {string} assignmentId
   * @returns {Promise<Object>} Updated assignment document
   */
  async acceptAssignment(assignmentId) {
    const response = await request(`/assignments/${assignmentId}/accept`, {
      method: 'POST'
    });
    return response.data;
  },

  /**
   * Field worker starts on-site execution (accepted or rework_required -> in_progress).
   * Contract: POST /api/assignments/:id/start
   * @param {string} assignmentId
   * @returns {Promise<Object>} Updated assignment document
   */
  async startAssignment(assignmentId) {
    const response = await request(`/assignments/${assignmentId}/start`, {
      method: 'POST'
    });
    return response.data;
  },

  /**
   * Uploads draft Before or After photographic evidence for an active assignment.
   * Contract: POST /api/assignments/:id/evidence
   * @param {string} assignmentId
   * @param {FormData} formData - FormData containing type ('before'|'after'), optional caption, and 'images' files
   * @returns {Promise<Object>} { assignmentId, type, uploadedImages, evidenceDraft, uploadedCount }
   */
  async uploadEvidence(assignmentId, formData) {
    const response = await request(`/assignments/${assignmentId}/evidence`, {
      method: 'POST',
      body: formData
    });
    return response.data;
  },

  /**
   * Helper to construct authenticated draft evidence URL
   * @param {string} assignmentId
   * @param {string} filename
   * @returns {string} URL path
   */
  getEvidenceUrl(assignmentId, filename) {
    return `/api/assignments/${assignmentId}/evidence/${filename}`;
  },

  /**
   * Field worker submits completed work notes and resolution evidence.
   * Atomically transfers draft evidence into Resolution and updates Assignment to work_completed.
   * Contract: POST /api/assignments/:id/resolution
   * @param {string} assignmentId
   * @param {Object} payload - { summary: string, beforeImages?: Array, afterImages?: Array }
   * @returns {Promise<Object>} { assignment, resolution }
   */
  async submitResolution(assignmentId, { summary, beforeImages, afterImages }) {
    const payload = {
      summary: summary ? summary.trim() : ''
    };
    if (Array.isArray(beforeImages) && beforeImages.length > 0) {
      payload.beforeImages = beforeImages;
    }
    if (Array.isArray(afterImages) && afterImages.length > 0) {
      payload.afterImages = afterImages;
    }

    const response = await request(`/assignments/${assignmentId}/resolution`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return response.data;
  },

  /**
   * Retrieves active field workers for work order assignment.
   * Contract: GET /api/assignments/workers
   * @returns {Promise<Array>} List of field worker users
   */
  async getFieldWorkers() {
    const response = await request('/assignments/workers');
    return response.data || [];
  }
};
