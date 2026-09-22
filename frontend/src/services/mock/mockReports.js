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

  const { title, description, category, location, images = [] } = reportData;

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

  const mockImages = Array.isArray(images)
    ? images.map((img, idx) => {
        if (typeof img === 'string') {
          return {
            url: img,
            originalName: `evidence_${idx + 1}.jpg`,
            mimeType: 'image/jpeg',
            size: 102400
          };
        }
        return {
          url: img.previewUrl || (img instanceof File ? URL.createObjectURL(img) : `https://images.unsplash.com/photo-1515260268569-9271009adfdb?w=600&auto=format&fit=crop&q=80`),
          originalName: img.name || `evidence_${idx + 1}.jpg`,
          mimeType: img.type || 'image/jpeg',
          size: img.size || 204800
        };
      })
    : [];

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
    images: mockImages,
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

export const mockAnalyzeReport = async (id, analysisType = 'civicfix') => {
  await delay(600);
  const reports = getMockReports();
  const index = reports.findIndex(r => r._id === id || r.referenceId === id);

  if (index === -1) {
    const error = new Error(`Report not found with id ${id}`);
    error.status = 404;
    throw error;
  }

  const report = reports[index];
  const now = new Date().toISOString();

  const mockVisionData = {
    status: 'completed',
    runId: `mock-vis-${Date.now()}`,
    isStale: false,
    summary: `Visual analysis confirms observable physical characteristics consistent with ${report.category}. Surface defect and surroundings clearly visible.`,
    relevance: 'RELEVANT',
    detectedIssue: report.title || 'Observable infrastructure condition',
    suggestedCategory: report.category,
    categoryMatchesReport: true,
    contradictionDetected: false,
    contradictionReason: null,
    attributes: [
      { name: 'defect_type', value: report.category, confidence: 0.92 },
      { name: 'visibility', value: 'High contrast daylight', confidence: 0.95 },
      { name: 'hazard_level', value: 'Medium', confidence: 0.86 }
    ],
    quality: {
      usability: 'USABLE',
      isBlurry: false,
      isLowLight: false,
      isObstructed: false,
      qualityNotes: 'Image clarity is adequate for visual feature identification.'
    },
    confidence: 0.91,
    uncertaintyNotes: null,
    model: 'llava:7b',
    promptVersion: 'vision-v1',
    analyzedAt: now,
    errorMessage: null
  };

  const mockCivicfixData = {
    isStale: false,
    recommendation: 'PROCEED',
    finalReason: 'Location and issue description are sufficiently verified for dispatch.',
    category: report.category,
    complaintUnderstanding: {
      categoryHint: report.category,
      summary: report.title,
      location: report.location?.address || 'Reported Location',
      issue: report.description,
      previousComplaintMentioned: false,
      previousComplaintUnresolved: false,
      missingInformation: [],
      ambiguityDetected: false,
      unsupportedClaimDetected: false
    },
    boundary: {
      status: 'WITHIN_SCOPE',
      action: 'CONTINUE',
      reason: 'Within civic jurisdiction',
      allowRag: true
    },
    retrieval: {
      workflowDocument: `${report.category}_standard_operating_procedure.md`,
      score: 0.89
    },
    evidenceAssessment: {
      sufficiency: 'SUFFICIENT',
      missingInformation: [],
      conflictingInformation: [],
      evidenceSupported: true,
      rationale: 'Detailed description and physical location provided.'
    },
    evidenceGuard: {
      applied: false,
      reason: 'Consistent evidence assessment',
      originalSufficiency: 'SUFFICIENT',
      finalSufficiency: 'SUFFICIENT'
    },
    decision: {
      action: 'PROCEED',
      rationale: 'All checks passed and evidence is sufficient'
    },
    decisionGuard: {
      applied: false,
      reason: 'Consistent decision',
      originalAction: 'PROCEED',
      finalAction: 'PROCEED'
    },
    taxonomyMapping: {
      civicfixCategory: report.category,
      civicSenseCategory: report.category,
      isExactMatch: true
    },
    executionMetadata: {
      model: 'llama3.2:3b',
      pipelineVersion: '1.0.0',
      latencyMs: 320,
      visualEvidenceMode: analysisType === 'comprehensive' ? 'consumed' : 'text_only',
      analyzedAt: now
    }
  };

  report.aiMetadata = report.aiMetadata || {};
  report.aiMetadata.status = 'completed';
  report.aiMetadata.analysisMode = analysisType;
  report.aiMetadata.analyzedAt = now;
  report.aiMetadata.errorMessage = null;

  if (analysisType === 'vision') {
    report.aiMetadata.vision = mockVisionData;
    if (report.aiMetadata.civicfix) {
      report.aiMetadata.civicfix.isStale = true;
    }
  } else if (analysisType === 'comprehensive') {
    report.aiMetadata.vision = mockVisionData;
    report.aiMetadata.civicfix = mockCivicfixData;
    report.aiMetadata.classification = {
      category: report.category,
      confidence: 0.94,
      normalizedDescription: report.description,
      attributes: {},
      model: 'llama3.2:3b',
      promptVersion: 'civicfix-v1'
    };
  } else {
    // default: civicfix
    report.aiMetadata.civicfix = mockCivicfixData;
    report.aiMetadata.classification = {
      category: report.category,
      confidence: 0.94,
      normalizedDescription: report.description,
      attributes: {},
      model: 'llama3.2:3b',
      promptVersion: 'civicfix-v1'
    };
  }

  reports[index] = report;
  saveMockReports(reports);

  return {
    success: true,
    message: `Report AI analysis (${analysisType}) completed successfully (Mock Mode)`,
    data: {
      report
    }
  };
};

