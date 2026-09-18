/**
 * Explicit Mock Reports Service
 * Mirrors server/src/controllers/reportController.js responses
 */
import { getMockReports, saveMockReports } from './mockStorage';
import { getStoredUser } from '../apiClient';

const delay = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms));

const generateMockReferenceId = () => {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `CS-${dateStr}-${rand}`;
};

export const mockCreateReport = async (reportData) => {
  await delay(450);

  const { title, description, category, location } = reportData;

  // Validation mirroring backend
  const errors = [];
  if (!title || !title.trim()) errors.push('Title is required');
  if (!description || !description.trim()) errors.push('Description is required');
  if (!category || !category.trim()) errors.push('Category is required');
  if (!location || !location.address || !location.address.trim()) {
    errors.push('Location address is required');
  }

  if (errors.length > 0) {
    const err = new Error('Validation Error');
    err.status = 400;
    err.details = errors;
    throw err;
  }

  const currentUser = getStoredUser();
  const newReport = {
    _id: `rep_${Date.now()}`,
    referenceId: generateMockReferenceId(),
    userId: currentUser?._id || 'user_citizen_01',
    title: title.trim(),
    description: description.trim(),
    category: category.toLowerCase().trim(),
    location: {
      address: location.address.trim(),
      coordinates: {
        latitude: location.coordinates?.latitude || null,
        longitude: location.coordinates?.longitude || null
      }
    },
    status: 'submitted',
    createdAt: new Date().toISOString()
  };

  const reports = getMockReports();
  reports.unshift(newReport);
  saveMockReports(reports);

  return {
    success: true,
    message: 'Report submitted successfully (Mock Mode)',
    data: {
      report: newReport
    }
  };
};

export const mockGetUserReports = async () => {
  await delay(350);
  const reports = getMockReports();
  return {
    success: true,
    count: reports.length,
    data: {
      reports
    }
  };
};

export const mockGetReportById = async (id) => {
  await delay(300);
  const reports = getMockReports();
  const report = reports.find(r => r._id === id || r.referenceId === id);

  if (!report) {
    const error = new Error(`Report not found with id ${id}`);
    error.status = 404;
    throw error;
  }

  return {
    success: true,
    data: {
      report
    }
  };
};

export const mockAnalyzeReport = async (id) => {
  await delay(700);
  const reports = getMockReports();
  const reportIndex = reports.findIndex(r => r._id === id || r.referenceId === id);

  if (reportIndex === -1) {
    const error = new Error(`Report not found with id ${id}`);
    error.status = 404;
    throw error;
  }

  const report = reports[reportIndex];

  // Citizen category is strictly preserved
  const classification = {
    category: report.category || 'roads',
    confidence: 0.94,
    normalizedDescription: `AI summary: ${report.title}. The report details civic infrastructure concern requiring municipal triage and review.`,
    attributes: {
      urgencyAssessment: 'moderate',
      safetyImpact: 'advisory'
    },
    model: 'llama3.2:3b',
    promptVersion: 'classification-v1'
  };

  report.aiMetadata = {
    status: 'completed',
    classification,
    analyzedAt: new Date().toISOString(),
    errorMessage: null
  };

  reports[reportIndex] = report;
  saveMockReports(reports);

  return {
    success: true,
    message: 'Report AI analysis completed successfully (Mock Mode)',
    data: {
      report
    }
  };
};
