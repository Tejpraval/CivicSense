/**
 * Incident Service
 * Communicates with CivicSense Incident Management API (/api/incidents)
 * or falls back to mock service if VITE_USE_MOCK_API=true.
 */
import { request, isMockMode } from './apiClient';
import {
  mockGetIncidents,
  mockGetIncidentById,
  mockGetCandidates,
  mockCreateIncident,
  mockLinkReport,
  mockUnlinkReport,
  mockUpdateStatus,
  mockUpdatePriority
} from './mock/mockIncidents';

export const incidentService = {
  /**
   * List incidents with filters & pagination
   * Contract: GET /api/incidents
   */
  async getIncidents(filters = {}, pagination = {}) {
    if (isMockMode()) {
      return await mockGetIncidents(filters, pagination);
    }

    const params = new URLSearchParams();
    if (filters.status) params.append('status', filters.status);
    if (filters.category) params.append('category', filters.category);
    if (filters.priority) params.append('priority', filters.priority);
    if (filters.referenceId) params.append('referenceId', filters.referenceId);
    if (pagination.page) params.append('page', pagination.page);
    if (pagination.limit) params.append('limit', pagination.limit);

    const query = params.toString() ? `?${params.toString()}` : '';
    const response = await request(`/incidents${query}`);
    return response; // { success: true, data: [...], pagination: { total, page, pages } }
  },

  /**
   * Get single incident by ID with linked reports & audit trail
   * Contract: GET /api/incidents/:id
   */
  async getIncidentById(id) {
    if (isMockMode()) {
      return await mockGetIncidentById(id);
    }

    const response = await request(`/incidents/${id}`);
    return response; // { success: true, data: incidentDoc, auditTrail: [...] }
  },

  /**
   * Retrieve ranked candidate reports for a target report
   * Contract: GET /api/incidents/candidates/:reportId
   */
  async getCandidates(reportId, options = {}) {
    if (isMockMode()) {
      return await mockGetCandidates(reportId);
    }

    const params = new URLSearchParams();
    if (options.maxDistanceMeters) params.append('maxDistanceMeters', options.maxDistanceMeters);
    if (options.maxAgeDays) params.append('maxAgeDays', options.maxAgeDays);
    if (options.limit) params.append('limit', options.limit);
    if (options.minScoreThreshold) params.append('minScoreThreshold', options.minScoreThreshold);

    const query = params.toString() ? `?${params.toString()}` : '';
    const response = await request(`/incidents/candidates/${reportId}${query}`);
    return response.data; // { target_report, ranked_candidates, total_candidates, ... }
  },

  /**
   * Create a new Incident from a primary report
   * Contract: POST /api/incidents
   */
  async createIncident(data) {
    if (isMockMode()) {
      return await mockCreateIncident(data);
    }

    const response = await request('/incidents', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    return response.data;
  },

  /**
   * Link a secondary report to an incident
   * Contract: POST /api/incidents/:id/link
   */
  async linkReport(incidentId, reportId, reason = null) {
    if (isMockMode()) {
      return await mockLinkReport(incidentId, reportId, reason);
    }

    const response = await request(`/incidents/${incidentId}/link`, {
      method: 'POST',
      body: JSON.stringify({ reportId, reason })
    });
    return response.data;
  },

  /**
   * Unlink a report from an incident
   * Contract: POST /api/incidents/:id/unlink
   */
  async unlinkReport(incidentId, reportId, reason = null) {
    if (isMockMode()) {
      return await mockUnlinkReport(incidentId, reportId, reason);
    }

    const response = await request(`/incidents/${incidentId}/unlink`, {
      method: 'POST',
      body: JSON.stringify({ reportId, reason })
    });
    return response.data;
  },

  /**
   * Update incident lifecycle status
   * Contract: PATCH /api/incidents/:id/status
   */
  async updateStatus(incidentId, status, reason = null) {
    if (isMockMode()) {
      return await mockUpdateStatus(incidentId, status, reason);
    }

    const response = await request(`/incidents/${incidentId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason })
    });
    return response.data;
  },

  /**
   * Update incident priority
   * Contract: PATCH /api/incidents/:id/priority
   */
  async updatePriority(incidentId, priority, reason = null) {
    if (isMockMode()) {
      return await mockUpdatePriority(incidentId, priority, reason);
    }

    const response = await request(`/incidents/${incidentId}/priority`, {
      method: 'PATCH',
      body: JSON.stringify({ priority, reason })
    });
    return response.data;
  },

  /**
   * Dispatch a work order assignment for an incident
   * Contract: POST /api/incidents/:id/assignments
   * @param {string} incidentId
   * @param {Object} data - { department, assignedWorkerId, priority, instructions, scheduledDate, dueDate }
   * @returns {Promise<Object>} Created assignment
   */
  async createAssignment(incidentId, data) {
    const response = await request(`/incidents/${incidentId}/assignments`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
    return response.data;
  },

  /**
   * List all assignments for an incident
   * Contract: GET /api/incidents/:id/assignments
   * @param {string} incidentId
   * @returns {Promise<Array>} List of assignments with populated workers and resolutions
   */
  async getIncidentAssignments(incidentId) {
    const response = await request(`/incidents/${incidentId}/assignments`);
    return response.data || [];
  }
};
