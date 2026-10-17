/**
 * Field Worker Administration Service
 * Communicates with /api/admin/workers
 * Restricted to supervisor, admin, and authority roles.
 */
import { request, isMockMode } from './apiClient.js';
import { getMockUsers, saveMockUsers } from './mock/mockStorage.js';

const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

export const workerAdminService = {
  /**
   * Fetch worker applications list with pagination and filtering
   * Contract: GET /api/admin/workers/applications
   */
  async getWorkerApplications({ status = 'pending', department, page = 1, limit = 20 } = {}) {
    if (isMockMode()) {
      await delay(300);
      const users = getMockUsers();
      let filtered = users.filter((u) => {
        if (!u.approvalStatus || u.approvalStatus === 'none') return false;
        if (status === 'all') return true;
        return u.approvalStatus === status;
      });

      if (department) {
        filtered = filtered.filter((u) =>
          u.department && u.department.toLowerCase().includes(department.toLowerCase())
        );
      }

      const total = filtered.length;
      const startIndex = (page - 1) * limit;
      const paginated = filtered.slice(startIndex, startIndex + limit);

      return {
        success: true,
        data: paginated,
        pagination: {
          total,
          page,
          pages: Math.ceil(total / limit) || 1
        }
      };
    }

    const queryParams = new URLSearchParams();
    if (status) queryParams.append('status', status);
    if (department) queryParams.append('department', department);
    if (page) queryParams.append('page', page);
    if (limit) queryParams.append('limit', limit);

    const queryString = queryParams.toString();
    const endpoint = `/admin/workers/applications${queryString ? `?${queryString}` : ''}`;

    return await request(endpoint, {
      method: 'GET'
    });
  },

  /**
   * Approve a pending worker application
   * Contract: POST /api/admin/workers/:id/approve
   * Precondition: Applicant mobile number must be verified.
   */
  async approveWorker(id) {
    if (isMockMode()) {
      await delay(400);
      const users = getMockUsers();
      const user = users.find((u) => u._id === id);
      if (!user) {
        const err = new Error('Applicant not found');
        err.status = 404;
        throw err;
      }
      if (!user.isMobileVerified) {
        const err = new Error(
          'Applicant mobile number has not been verified. Mobile verification is required before administrative approval.'
        );
        err.status = 422;
        throw err;
      }

      user.approvalStatus = 'approved';
      user.role = 'field_worker';
      user.isActive = true;
      user.workerId = `WRK-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`;
      user.approvedAt = new Date().toISOString();
      saveMockUsers(users);

      return {
        success: true,
        message: `Worker application approved successfully. Assigned Worker ID: ${user.workerId}`,
        data: user
      };
    }

    return await request(`/admin/workers/${id}/approve`, {
      method: 'POST'
    });
  },

  /**
   * Reject a pending worker application
   * Contract: POST /api/admin/workers/:id/reject
   * Body: { reason: string } (minimum 10 characters)
   */
  async rejectWorker(id, reason) {
    if (isMockMode()) {
      await delay(400);
      if (!reason || reason.trim().length < 10) {
        const err = new Error('Rejection reason must be at least 10 characters long');
        err.status = 400;
        throw err;
      }
      const users = getMockUsers();
      const user = users.find((u) => u._id === id);
      if (!user) {
        const err = new Error('Applicant not found');
        err.status = 404;
        throw err;
      }

      user.approvalStatus = 'rejected';
      user.rejectionReason = reason.trim();
      user.isActive = false;
      saveMockUsers(users);

      return {
        success: true,
        message: 'Worker application rejected successfully',
        data: user
      };
    }

    return await request(`/admin/workers/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  /**
   * Suspend or reactivate an approved field worker
   * Contract: PATCH /api/admin/workers/:id/status
   * Body: { isActive: boolean }
   */
  async updateWorkerStatus(id, isActive) {
    if (isMockMode()) {
      await delay(350);
      const users = getMockUsers();
      const user = users.find((u) => u._id === id);
      if (!user) {
        const err = new Error('Worker not found');
        err.status = 404;
        throw err;
      }

      user.isActive = Boolean(isActive);
      saveMockUsers(users);

      return {
        success: true,
        message: `Worker account ${isActive ? 'activated' : 'suspended'} successfully`,
        data: user
      };
    }

    return await request(`/admin/workers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive })
    });
  }
};
