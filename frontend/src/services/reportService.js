/**
 * Report Service
 * Communicates with real backend (/api/reports) OR explicit mock service if VITE_USE_MOCK_API=true.
 */
import { request, isMockMode } from './apiClient';
import { mockCreateReport, mockGetUserReports, mockGetReportById, mockAnalyzeReport } from './mock/mockReports';

export const reportService = {
  /**
   * Submit a new civic report
   * Contract: POST /api/reports
   */
  async createReport({ title, description, category, location, images = [] }) {
    if (isMockMode()) {
      const response = await mockCreateReport({ title, description, category, location, images });
      return response.data.report;
    }

    const locationData = {
      address: location.address,
      coordinates: {
        latitude: location.coordinates?.latitude ? Number(location.coordinates.latitude) : null,
        longitude: location.coordinates?.longitude ? Number(location.coordinates.longitude) : null
      }
    };

    // If files are attached, submit as multipart/form-data
    if (images && images.length > 0) {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('description', description);
      formData.append('category', category);
      formData.append('location', JSON.stringify(locationData));

      images.forEach((file) => {
        if (file instanceof File || file instanceof Blob) {
          formData.append('images', file);
        }
      });

      const response = await request('/reports', {
        method: 'POST',
        body: formData
      });
      return response.data.report;
    }

    // Otherwise submit as standard JSON
    const payload = {
      title,
      description,
      category,
      location: locationData
    };

    const response = await request('/reports', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    return response.data.report;
  },

  /**
   * Get reports for authenticated user
   * Contract: GET /api/reports
   */
  async getUserReports() {
    if (isMockMode()) {
      const response = await mockGetUserReports();
      return response.data.reports;
    }

    const response = await request('/reports');
    return response.data.reports;
  },

  /**
   * Get single report by ID
   * Contract: GET /api/reports/:id
   */
  async getReportById(id) {
    if (isMockMode()) {
      const response = await mockGetReportById(id);
      return response.data.report;
    }

    const response = await request(`/reports/${id}`);
    return response.data.report;
  },

  /**
   * Request AI analysis for a report
   * Contract: POST /api/reports/:id/analyze
   * @param {string} id - Report ID
   * @param {string} [analysisType='civicfix'] - 'vision' | 'civicfix' | 'comprehensive'
   */
  async analyzeReport(id, analysisType = 'civicfix') {
    if (isMockMode()) {
      const response = await mockAnalyzeReport(id, analysisType);
      return response.data.report;
    }

    const response = await request(`/reports/${id}/analyze`, {
      method: 'POST',
      body: JSON.stringify({ analysisType })
    });

    return response.data.report;
  }
};
