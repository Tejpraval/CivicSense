/**
 * AI Service Integration Layer for Node.js Express Backend
 * Communicates with the Python FastAPI AI Microservice (/api/v1/classify)
 */

const path = require('path');
const fs = require('fs');

const getAiServiceUrl = () => {
  const baseUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000/api/v1';
  return baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
};

/**
 * Sends a report to the FastAPI AI microservice for classification.
 * @param {Object} report - Mongoose Report document or plain object
 * @returns {Promise<Object>} Processed AI classification analysis
 */
const classifyReport = async (report) => {
  const serviceUrl = getAiServiceUrl();
  const endpoint = `${serviceUrl}/classify`;
  const token = process.env.AI_SERVICE_TOKEN || null;

  const payload = {
    reportId: report._id ? report._id.toString() : null,
    title: report.title,
    description: report.description,
    category: report.category,
    location: {
      latitude: report.location?.coordinates?.latitude || null,
      longitude: report.location?.coordinates?.longitude || null
    }
  };

  const headers = {
    'Content-Type': 'application/json'
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s timeout

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.error || `AI Service HTTP ${response.status}: ${response.statusText}`;
      const err = new Error(errorMsg);
      err.statusCode = response.status;
      throw err;
    }

    if (!data || !data.success || !data.analysis) {
      throw new Error('AI Service returned an invalid or unsuccessful response structure');
    }

    return data.analysis;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      const timeoutErr = new Error('AI Classification Service request timed out after 15 seconds');
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    if (error.cause && error.cause.code === 'ECONNREFUSED') {
      const connErr = new Error(`Unable to connect to AI Service at ${serviceUrl}. Is the FastAPI service running?`);
      connErr.statusCode = 503;
      throw connErr;
    }
    throw error;
  }
};

/**
 * Sends a report to the FastAPI AI microservice for full CivicFix workflow intelligence analysis.
 * Optionally includes normalized visual evidence for multimodal perception fusion.
 * @param {Object} report - Mongoose Report document or plain object
 * @param {Object|null} visualEvidence - Optional visual perception analysis result
 * @returns {Promise<Object>} { analysis: CivicFixAnalysisResult, classification: ClassificationAnalysis }
 */
const analyzeReportWithCivicFix = async (report, visualEvidence = null) => {
  const serviceUrl = getAiServiceUrl();
  const endpoint = `${serviceUrl}/civicfix/analyze`;
  const token = process.env.AI_SERVICE_TOKEN || null;

  let formattedVisualEvidence = null;
  if (visualEvidence && typeof visualEvidence === 'object' && visualEvidence.summary) {
    formattedVisualEvidence = {
      status: visualEvidence.status || 'completed',
      summary: visualEvidence.summary,
      relevance: visualEvidence.relevance || 'RELEVANT',
      detected_issue: visualEvidence.detectedIssue || visualEvidence.detected_issue || null,
      suggested_category: visualEvidence.suggestedCategory || visualEvidence.suggested_category || null,
      category_matches_report: visualEvidence.categoryMatchesReport ?? visualEvidence.category_matches_report ?? null,
      contradiction_detected: Boolean(visualEvidence.contradictionDetected ?? visualEvidence.contradiction_detected),
      contradiction_reason: visualEvidence.contradictionReason || visualEvidence.contradiction_reason || null,
      attributes: Array.isArray(visualEvidence.attributes) ? visualEvidence.attributes : [],
      quality: visualEvidence.quality ? {
        usability: visualEvidence.quality.usability || 'USABLE',
        is_blurry: Boolean(visualEvidence.quality.isBlurry ?? visualEvidence.quality.is_blurry),
        is_low_light: Boolean(visualEvidence.quality.isLowLight ?? visualEvidence.quality.is_low_light),
        is_obstructed: Boolean(visualEvidence.quality.isObstructed ?? visualEvidence.quality.is_obstructed),
        quality_notes: visualEvidence.quality.qualityNotes || visualEvidence.quality.quality_notes || null
      } : null,
      confidence: typeof visualEvidence.confidence === 'number' ? visualEvidence.confidence : 1.0,
      uncertainty_notes: visualEvidence.uncertaintyNotes || visualEvidence.uncertainty_notes || null
    };
  }

  const payload = {
    report_id: report._id ? report._id.toString() : null,
    title: report.title,
    description: report.description,
    category: report.category,
    location: {
      latitude: report.location?.coordinates?.latitude || null,
      longitude: report.location?.coordinates?.longitude || null
    },
    visual_evidence: formattedVisualEvidence
  };

  const headers = {
    'Content-Type': 'application/json'
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000); // 60s timeout for multi-agent pipeline

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.error || `AI Service HTTP ${response.status}: ${response.statusText}`;
      const err = new Error(errorMsg);
      err.statusCode = response.status;
      throw err;
    }

    if (!data || !data.success || !data.analysis) {
      throw new Error('AI Service returned an invalid or unsuccessful CivicFix response structure');
    }

    return data;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      const timeoutErr = new Error('CivicFix AI Intelligence request timed out after 60 seconds');
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    if (error.cause && error.cause.code === 'ECONNREFUSED') {
      const connErr = new Error(`Unable to connect to AI Service at ${serviceUrl}. Is the FastAPI service running?`);
      connErr.statusCode = 503;
      throw connErr;
    }
    throw error;
  }
};

/**
 * Sends report image(s) and metadata to the FastAPI AI microservice for Vision AI perception analysis.
 * @param {Object} report - Mongoose Report document or plain object
 * @returns {Promise<Object>} Processed Vision AI analysis matching VisionAnalysis contract
 */
const analyzeReportVision = async (report) => {
  if (!report.images || !Array.isArray(report.images) || report.images.length === 0) {
    const err = new Error('Report contains no image evidence for Vision AI analysis');
    err.statusCode = 400;
    throw err;
  }

  const privateUploadDir = path.resolve(__dirname, '../../uploads/private/reports');
  const legacyUploadDir = path.resolve(__dirname, '../../uploads/reports');
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
  const maxSizeBytes = 5 * 1024 * 1024; // 5 MB

  const imagePayloads = [];
  const targetImages = report.images.slice(0, 3); // Max 3 images

  for (const img of targetImages) {
    if (!img.url) continue;

    // Sanitize and safely resolve path against uploadDir to prevent path traversal
    const filename = path.basename(img.url);
    let safePath = path.resolve(privateUploadDir, filename);

    if (!safePath.startsWith(privateUploadDir)) {
      const secErr = new Error('Invalid image path: Path traversal detected');
      secErr.statusCode = 400;
      throw secErr;
    }

    if (!fs.existsSync(safePath)) {
      const legacyPath = path.resolve(legacyUploadDir, filename);
      if (legacyPath.startsWith(legacyUploadDir) && fs.existsSync(legacyPath)) {
        safePath = legacyPath;
      } else {
        const notFoundErr = new Error(`Report image file not found on server: ${filename}`);
        notFoundErr.statusCode = 400;
        throw notFoundErr;
      }
    }

    const ext = path.extname(safePath).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      const extErr = new Error(`Unsupported image file extension '${ext}'. Allowed: ${allowedExtensions.join(', ')}`);
      extErr.statusCode = 400;
      throw extErr;
    }

    const stats = await fs.promises.stat(safePath);
    if (stats.size === 0 || stats.size > maxSizeBytes) {
      const sizeErr = new Error(`Image file size (${stats.size} bytes) exceeds 5MB limit or is empty`);
      sizeErr.statusCode = 400;
      throw sizeErr;
    }

    const fileBuffer = await fs.promises.readFile(safePath);
    const base64Data = fileBuffer.toString('base64');
    const mimeType = img.mimeType || (ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');

    imagePayloads.push({
      data: base64Data,
      mime_type: mimeType
    });
  }

  if (imagePayloads.length === 0) {
    const err = new Error('No valid report image files could be read for Vision analysis');
    err.statusCode = 400;
    throw err;
  }

  const serviceUrl = getAiServiceUrl();
  const endpoint = `${serviceUrl}/vision/analyze`;
  const token = process.env.AI_SERVICE_TOKEN || null;

  const payload = {
    report_id: report._id ? report._id.toString() : null,
    title: report.title,
    description: report.description,
    category: report.category,
    images: imagePayloads
  };

  const headers = {
    'Content-Type': 'application/json'
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 32000); // 32s timeout for VLM inference

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.error || `Vision AI Service HTTP ${response.status}: ${response.statusText}`;
      const err = new Error(errorMsg);
      err.statusCode = response.status;
      throw err;
    }

    if (!data || !data.success || !data.analysis) {
      throw new Error('Vision AI Service returned an invalid or unsuccessful response structure');
    }

    return data.analysis;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      const timeoutErr = new Error('Vision AI perception request timed out after 32 seconds');
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    if (error.cause && error.cause.code === 'ECONNREFUSED') {
      const connErr = new Error(`Unable to connect to Vision AI Service at ${serviceUrl}. Is the FastAPI service running?`);
      connErr.statusCode = 503;
      throw connErr;
    }
    throw error;
  }
};

module.exports = {
  classifyReport,
  analyzeReportWithCivicFix,
  analyzeReportVision,
  getAiServiceUrl
};
