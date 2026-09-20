/**
 * AI Service Integration Layer for Node.js Express Backend
 * Communicates with the Python FastAPI AI Microservice (/api/v1/classify)
 */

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
 * @param {Object} report - Mongoose Report document or plain object
 * @returns {Promise<Object>} { analysis: CivicFixAnalysisResult, classification: ClassificationAnalysis }
 */
const analyzeReportWithCivicFix = async (report) => {
  const serviceUrl = getAiServiceUrl();
  const endpoint = `${serviceUrl}/civicfix/analyze`;
  const token = process.env.AI_SERVICE_TOKEN || null;

  const payload = {
    report_id: report._id ? report._id.toString() : null,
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

module.exports = {
  classifyReport,
  analyzeReportWithCivicFix,
  getAiServiceUrl
};

