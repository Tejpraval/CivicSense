/**
 * AI Service Integration Layer for Node.js Express Backend
 * Communicates with the Python FastAPI AI Microservice (/api/v1/classify)
 */

const path = require('path');
const fs = require('fs');
const storageService = require('./storage');

/**
 * Converts a readable stream or buffer into a Buffer.
 * Supports AWS SDK v3 transformToByteArray(), Node.js streams, and Buffers.
 * @param {NodeJS.ReadableStream|Buffer|Object} stream
 * @returns {Promise<Buffer>}
 */
const streamToBuffer = async (stream) => {
  if (Buffer.isBuffer(stream)) {
    return stream;
  }
  if (stream && typeof stream.transformToByteArray === 'function') {
    const bytes = await stream.transformToByteArray();
    return Buffer.from(bytes);
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    stream.on('error', (err) => reject(err));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });
};

const getAiServiceUrl = () => {
  const isProd = process.env.NODE_ENV === 'production';
  if (!process.env.AI_SERVICE_URL) {
    if (isProd) {
      return null;
    }
    return 'http://localhost:8000/api/v1';
  }
  const baseUrl = process.env.AI_SERVICE_URL;
  return baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
};

/**
 * Parses a positive integer timeout value from an environment variable,
 * falling back to defaultMs when unset or invalid.
 * @param {string} envName
 * @param {number} defaultMs
 * @returns {number}
 */
const parsePositiveIntEnv = (envName, defaultMs) => {
  const envVal = process.env[envName];
  if (envVal !== undefined && envVal !== null && String(envVal).trim() !== '') {
    const parsed = parseInt(String(envVal).trim(), 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return defaultMs;
};

/**
 * Resolves the request timeout for similarity microservice calls in milliseconds.
 * Configured via AI_SIMILARITY_TIMEOUT_MS with a resilient default of 45,000ms (45s).
 * Accommodates Render Free Tier cold starts (30-50s) while safely falling back on invalid values.
 * @returns {number} Timeout in milliseconds
 */
const getSimilarityTimeoutMs = () => parsePositiveIntEnv('AI_SIMILARITY_TIMEOUT_MS', 45000);

/**
 * Resolves the request timeout for Vision AI microservice calls in milliseconds.
 * Configured via AI_VISION_TIMEOUT_MS with a resilient default of 50,000ms (50s).
 * Aligned with FastAPI Gemini cooperative deadline (45s) + 5s transport buffer.
 * Ensures Express never aborts prematurely before FastAPI exhausts its cooperative deadline.
 * @returns {number} Timeout in milliseconds
 */
const getVisionTimeoutMs = () => parsePositiveIntEnv('AI_VISION_TIMEOUT_MS', 50000);

/**
 * Resolves the request timeout for CivicFix multi-agent pipeline calls in milliseconds.
 * Configured via AI_CIVICFIX_TIMEOUT_MS with a resilient default of 90,000ms (90s).
 * Accommodates Render cold starts, lazy SentenceTransformer model loading, and 3 sequential LLM stages.
 * @returns {number} Timeout in milliseconds
 */
const getCivicFixTimeoutMs = () => parsePositiveIntEnv('AI_CIVICFIX_TIMEOUT_MS', 90000);

let lastWarmupAtMs = 0;
const WARMUP_THROTTLE_MS = 5 * 60 * 1000;

/**
 * Fires a non-blocking, throttled GET /health ping to wake the FastAPI microservice
 * (e.g., when a user opens a report page) before inference is requested.
 * Skipped in test environments and when AI_SERVICE_URL is unconfigured.
 * @param {Object} [options]
 * @param {boolean} [options.force=false] - Bypass throttle window (for testing)
 * @returns {boolean} True if a warmup ping was initiated
 */
const warmAiService = (options = {}) => {
  if (!options.force && process.env.NODE_ENV === 'test') {
    return false;
  }
  const serviceUrl = getAiServiceUrl();
  if (!serviceUrl || typeof fetch !== 'function') {
    return false;
  }
  const now = Date.now();
  if (!options.force && now - lastWarmupAtMs < WARMUP_THROTTLE_MS) {
    return false;
  }
  lastWarmupAtMs = now;

  const healthUrl = serviceUrl.replace(/\/api\/v1$/, '') + '/health';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  Promise.resolve()
    .then(() => fetch(healthUrl, { method: 'GET', signal: controller.signal }))
    .catch(() => {})
    .finally(() => clearTimeout(timeoutId));

  return true;
};

/**
 * Sends a report to the FastAPI AI microservice for classification.
 * @param {Object} report - Mongoose Report document or plain object
 * @returns {Promise<Object>} Processed AI classification analysis
 */
const classifyReport = async (report) => {
  const serviceUrl = getAiServiceUrl();
  if (!serviceUrl) {
    const err = new Error('AI Service URL is not configured (degraded AI mode active)');
    err.statusCode = 503;
    throw err;
  }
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

    const contentType = (response.headers && typeof response.headers.get === 'function')
      ? (response.headers.get('content-type') || '')
      : '';
    const isHtml = contentType.includes('text/html');
    const isExplicitJson = contentType.includes('application/json');
    const data = !isHtml ? await response.json().catch(() => null) : null;
    const isJson = isExplicitJson || Boolean(data);

    if (!response.ok) {
      let errorMsg = data?.detail || data?.error;
      const isGatewayHtml = isHtml || (!isJson && !data);

      if (!errorMsg) {
        if (response.status === 429 && isGatewayHtml) {
          errorMsg = 'CivicFix AI microservice edge gateway rate limit (hosting platform cold-start or concurrency limit)';
        } else if (response.status === 502 && isGatewayHtml) {
          errorMsg = 'CivicFix AI microservice edge gateway Bad Gateway (service unreachable or spinning up)';
        } else if (response.status === 504 && isGatewayHtml) {
          errorMsg = 'CivicFix AI microservice edge gateway Timeout (upstream service failed to respond in time)';
        } else {
          errorMsg = `AI Service HTTP ${response.status}: ${response.statusText || 'Error'}`;
        }
      }

      const isRateLimit =
        response.status === 429 ||
        /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(errorMsg);

      const err = new Error(errorMsg);
      err.statusCode = response.status;
      err.isGatewayError = isGatewayHtml;
      if (isRateLimit) {
        err.failureCategory = 'upstream_rate_limited';
        err.isRetryable = false;
      }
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
  if (!serviceUrl) {
    const err = new Error('AI Service URL is not configured (degraded AI mode active)');
    err.statusCode = 503;
    throw err;
  }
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
  const timeoutMs = getCivicFixTimeoutMs();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const contentType = (response.headers && typeof response.headers.get === 'function')
      ? (response.headers.get('content-type') || '')
      : '';
    const isHtml = contentType.includes('text/html');
    const isExplicitJson = contentType.includes('application/json');
    const data = !isHtml ? await response.json().catch(() => null) : null;
    const isJson = isExplicitJson || Boolean(data);

    if (!response.ok) {
      let errorMsg = data?.detail || data?.error;
      const isGatewayHtml = isHtml || (!isJson && !data);

      if (!errorMsg) {
        if (response.status === 429 && isGatewayHtml) {
          errorMsg = 'CivicFix AI microservice edge gateway rate limit (hosting platform cold-start or concurrency limit)';
        } else if (response.status === 502 && isGatewayHtml) {
          errorMsg = 'CivicFix AI microservice edge gateway Bad Gateway (service unreachable or spinning up)';
        } else if (response.status === 504 && isGatewayHtml) {
          errorMsg = 'CivicFix AI microservice edge gateway Timeout (upstream service failed to respond in time)';
        } else {
          errorMsg = `AI Service HTTP ${response.status}: ${response.statusText || 'Error'}`;
        }
      }

      const isRateLimit =
        response.status === 429 ||
        /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(errorMsg);

      const err = new Error(errorMsg);
      err.statusCode = response.status;
      err.isGatewayError = isGatewayHtml;
      if (isRateLimit) {
        err.failureCategory = 'upstream_rate_limited';
        err.isRetryable = false;
      }
      throw err;
    }

    if (!data || !data.success || !data.analysis) {
      throw new Error('AI Service returned an invalid or unsuccessful CivicFix response structure');
    }

    return data;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      const timeoutSecs = Math.round(timeoutMs / 1000);
      const timeoutErr = new Error(`CivicFix AI Intelligence request timed out after ${timeoutSecs} seconds`);
      timeoutErr.statusCode = 504;
      timeoutErr.failureCategory = 'upstream_timeout';
      timeoutErr.isRetryable = true;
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
 * Executes a single vision fetch request with timeout tracking.
 * Redundant Express-level retries are removed to prevent cascading load on upstream AI services;
 * FastAPI / Gemini client retains sole ownership of downstream retries.
 */
const fetchVisionWithRetry = async (endpoint, options, maxRetries = 0, delayMs = 0) => {
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0
    ? options.timeoutMs
    : getVisionTimeoutMs();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const startMs = Date.now();

  try {
    const response = await fetch(endpoint, {
      method: options.method || 'POST',
      headers: options.headers,
      body: options.body,
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startMs;
    return { response, latencyMs };
  } catch (err) {
    clearTimeout(timeoutId);
    err.latencyMs = Date.now() - startMs;
    throw err;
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
    if (!img.url && !img.filename) continue;

    // Sanitize and safely resolve filename to prevent path traversal
    const rawRef = (img.url || img.filename || '').split('?')[0].split('#')[0];
    const filename = path.basename(rawRef);

    if (
      !filename ||
      filename === '.' ||
      filename === '..' ||
      filename.includes('/') ||
      filename.includes('\\')
    ) {
      const secErr = new Error('Invalid image path: Path traversal detected');
      secErr.statusCode = 400;
      throw secErr;
    }

    const safePath = path.resolve(privateUploadDir, filename);
    if (!safePath.startsWith(privateUploadDir)) {
      const secErr = new Error('Invalid image path: Path traversal detected');
      secErr.statusCode = 400;
      throw secErr;
    }

    const ext = path.extname(filename).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      const extErr = new Error(`Unsupported image file extension '${ext}'. Allowed: ${allowedExtensions.join(', ')}`);
      extErr.statusCode = 400;
      throw extErr;
    }

    let fileBuffer = null;
    let detectedMimeType = img.mimeType || (ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');

    // 1. Retrieve image from active durable storage provider (S3 in production)
    try {
      const fileData = await storageService.getFileStream({
        category: 'reports',
        filename
      });

      if (fileData && fileData.stream) {
        fileBuffer = await streamToBuffer(fileData.stream);
        if (fileData.mimeType) {
          detectedMimeType = fileData.mimeType;
        }
      }
    } catch (storageErr) {
      const statusCode = storageErr.statusCode || storageErr.$metadata?.httpStatusCode || 500;
      const err = new Error(`Failed to retrieve report image from storage: ${storageErr.message}`);
      err.statusCode = statusCode;
      throw err;
    }

    // 2. Fall back to local filesystem for development and legacy records if not found in storage
    if (!fileBuffer) {
      if (fs.existsSync(safePath)) {
        fileBuffer = await fs.promises.readFile(safePath);
      } else {
        const legacyPath = path.resolve(legacyUploadDir, filename);
        if (legacyPath.startsWith(legacyUploadDir) && fs.existsSync(legacyPath)) {
          fileBuffer = await fs.promises.readFile(legacyPath);
        }
      }
    }

    // 3. Fail safely if the image cannot be found anywhere
    if (!fileBuffer) {
      const notFoundErr = new Error(`Report image file not found on server: ${filename}`);
      notFoundErr.statusCode = 400;
      throw notFoundErr;
    }

    if (fileBuffer.length === 0 || fileBuffer.length > maxSizeBytes) {
      const sizeErr = new Error(`Image file size (${fileBuffer.length} bytes) exceeds 5MB limit or is empty`);
      sizeErr.statusCode = 400;
      throw sizeErr;
    }

    const base64Data = fileBuffer.toString('base64');

    imagePayloads.push({
      data: base64Data,
      mime_type: detectedMimeType
    });
  }

  if (imagePayloads.length === 0) {
    const err = new Error('No valid report image files could be read for Vision analysis');
    err.statusCode = 400;
    throw err;
  }

  const serviceUrl = getAiServiceUrl();
  if (!serviceUrl) {
    const err = new Error('AI Service URL is not configured (degraded AI mode active)');
    err.statusCode = 503;
    throw err;
  }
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

  try {
    const { response, latencyMs } = await fetchVisionWithRetry(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      timeoutMs: getVisionTimeoutMs()
    });

    const contentType = (response.headers && typeof response.headers.get === 'function')
      ? (response.headers.get('content-type') || '')
      : '';
    const isHtml = contentType.includes('text/html');
    const isExplicitJson = contentType.includes('application/json');
    const data = !isHtml ? await response.json().catch(() => null) : null;
    const isJson = isExplicitJson || Boolean(data);

    if (!response.ok) {
      let rawErrorMsg = data?.detail || data?.error;
      const isGatewayHtml = isHtml || (!isJson && !data);

      if (!rawErrorMsg) {
        if (response.status === 429 && isGatewayHtml) {
          rawErrorMsg = 'AI microservice edge gateway rate limit (hosting platform cold-start or concurrency limit)';
        } else if (response.status === 502 && isGatewayHtml) {
          rawErrorMsg = 'AI microservice edge gateway Bad Gateway (service unreachable or spinning up)';
        } else if (response.status === 504 && isGatewayHtml) {
          rawErrorMsg = 'AI microservice edge gateway Timeout (upstream service failed to respond in time)';
        } else {
          rawErrorMsg = `Vision AI Service HTTP ${response.status}: ${response.statusText || 'Error'}`;
        }
      }

      const isRateLimit =
        response.status === 429 ||
        /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(rawErrorMsg);

      const err = new Error(rawErrorMsg);
      err.statusCode = response.status;
      err.isGatewayError = isGatewayHtml;
      err.latencyMs = latencyMs;
      throw err;
    }

    if (!data || !data.success || !data.analysis) {
      throw new Error('Vision AI Service returned an invalid or unsuccessful response structure');
    }

    return data.analysis;
  } catch (error) {
    const timeoutSecs = Math.round(getVisionTimeoutMs() / 1000);
    if (error.name === 'AbortError') {
      const timeoutErr = new Error(`Vision AI perception request timed out after ${timeoutSecs} seconds`);
      timeoutErr.statusCode = 504;
      timeoutErr.failureCategory = 'upstream_timeout';
      timeoutErr.isRetryable = true;
      throw timeoutErr;
    }
    if (error.cause && error.cause.code === 'ECONNREFUSED') {
      const connErr = new Error(`Unable to connect to Vision AI Service at ${serviceUrl}. Is the FastAPI service running?`);
      connErr.statusCode = 503;
      connErr.failureCategory = 'upstream_unavailable';
      connErr.isRetryable = true;
      throw connErr;
    }

    const isRateLimit =
      error.statusCode === 429 ||
      error.failureCategory === 'upstream_rate_limited' ||
      /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(error.message || '');

    if (isRateLimit) {
      error.statusCode = 429;
      error.failureCategory = 'upstream_rate_limited';
      error.isRetryable = false;
      error.sanitizedMessage = error.isGatewayError
        ? 'AI microservice edge gateway rate limit reached. The service container may be spinning up; please wait a moment before retrying.'
        : 'Vision AI perception service rate limit reached. Please wait a moment before retrying.';
    } else if (error.statusCode === 502) {
      error.failureCategory = 'upstream_bad_gateway';
      error.isRetryable = true;
      error.sanitizedMessage = error.isGatewayError
        ? 'AI microservice edge gateway Bad Gateway (service unreachable or spinning up). Uploaded photos remain valid for manual review.'
        : 'Vision AI Service temporarily unreachable (HTTP 502 Bad Gateway). Uploaded photos remain valid for manual review.';
    } else if (error.statusCode === 503) {
      error.failureCategory = 'upstream_unavailable';
      error.isRetryable = true;
      const rawDetail = (error.message || '').replace(/^Vision Service Unavailable:\s*/i, '').trim();
      error.sanitizedMessage = rawDetail && !rawDetail.includes('Vision AI Service HTTP 503')
        ? `Vision perception provider temporarily unavailable: ${rawDetail}`
        : 'Vision AI inference service is currently experiencing high demand or temporarily unavailable (HTTP 503). Uploaded photos remain valid for manual review.';
    } else if (error.statusCode === 504) {
      error.failureCategory = 'upstream_timeout';
      error.isRetryable = true;
      error.sanitizedMessage = error.isGatewayError
        ? `AI microservice edge gateway request timed out after ${timeoutSecs} seconds.`
        : `Vision AI perception request timed out after ${timeoutSecs} seconds.`;
    }
    throw error;
  }
};

/**
 * Formats a Mongoose Report document or plain object into a typed ReportRepresentation for Similarity Service
 * @param {Object} report
 * @returns {Object} ReportRepresentation
 */
const formatReportForSimilarity = (report) => {
  const id = report._id ? report._id.toString() : (report.id || String(report._id || ''));
  const title = report.title || '';
  const description = report.description || '';
  const normalized_description =
    report.aiMetadata?.classification?.normalizedDescription ||
    report.aiMetadata?.civicfix?.complaintUnderstanding?.summary ||
    null;
  const category = report.category || 'other';
  const address = report.location?.address || null;

  let coordinates = null;
  const lat = report.location?.coordinates?.latitude;
  const lng = report.location?.coordinates?.longitude;
  if (typeof lat === 'number' && typeof lng === 'number' && !(lat === 0 && lng === 0)) {
    coordinates = { latitude: lat, longitude: lng };
  } else if (Array.isArray(report.location?.geo?.coordinates) && report.location.geo.coordinates.length === 2) {
    const [geoLng, geoLat] = report.location.geo.coordinates;
    if (typeof geoLat === 'number' && typeof geoLng === 'number' && !(geoLat === 0 && geoLng === 0)) {
      coordinates = { latitude: geoLat, longitude: geoLng };
    }
  }

  const timestamp = report.createdAt ? new Date(report.createdAt).toISOString() : new Date().toISOString();

  let vision = null;
  const v = report.aiMetadata?.vision;
  if (v && v.status === 'completed') {
    vision = {
      detected_issue: v.detectedIssue || null,
      suggested_category: v.suggestedCategory || null,
      relevance: v.relevance || 'RELEVANT',
      confidence: typeof v.confidence === 'number' ? v.confidence : 1.0,
      attributes: Array.isArray(v.attributes)
        ? v.attributes.map(attr => ({
            name: attr.name,
            value: attr.value,
            confidence: typeof attr.confidence === 'number' ? attr.confidence : 1.0
          }))
        : [],
      quality: v.quality
        ? {
            usability: v.quality.usability || 'USABLE',
            is_blurry: Boolean(v.quality.isBlurry),
            is_low_light: Boolean(v.quality.isLowLight),
            is_obstructed: Boolean(v.quality.isObstructed),
            quality_notes: v.quality.qualityNotes || null
          }
        : null
    };
  }

  return {
    id,
    title,
    description,
    normalized_description,
    category,
    address,
    coordinates,
    timestamp,
    vision
  };
};

/**
 * Builds standard degraded offline ranking payload for fallback operations.
 * @param {Object} formattedTarget - Formatted target report representation
 * @param {Array<Object>} formattedCandidates - Formatted candidate report representations
 * @param {string} [reason] - Reason for fallback degradation
 * @returns {Object} RankResponse-compatible degraded payload
 */
const buildOfflineFallbackRanking = (formattedTarget, formattedCandidates, reason) => {
  const fallbackRanked = formattedCandidates.map((cand) => ({
    candidate_id: cand.id,
    composite_score: 0.3,
    tier: 'LOW_CONFIDENCE',
    component_scores: {
      text_score: 0.3,
      geo_score: 0.5,
      category_score: cand.category === formattedTarget.category ? 1.0 : 0.0,
      time_score: 0.5,
      vision_score: 0.0,
      composite_score: 0.3
    },
    distance_meters: null,
    delta_days: null,
    reasons: [reason || 'AI Similarity microservice offline - fallback basic candidate listing'],
    safety_flags: {
      vision_status: 'ABSENT',
      vision_excluded_reason: 'Service fallback',
      geo_fallback_used: true,
      is_null_island_rejected: false,
      temporal_decay_applied: false
    },
    vision_contribution_status: 'ABSENT'
  }));

  return {
    success: true,
    target_report_id: formattedTarget?.id || '',
    total_candidates: formattedCandidates.length,
    matched_candidates_count: fallbackRanked.length,
    ranked_candidates: fallbackRanked,
    model: 'fallback-offline',
    execution_time_ms: 0.0
  };
};

/**
 * Determines whether an error from the AI similarity service represents an upstream transient/gateway failure
 * or network disconnection where deterministic degraded fallback ranking should be provided.
 * Does NOT treat client errors (HTTP 400, 401, 403, 404, 422) as transient service failures.
 * @param {Error} err
 * @returns {boolean}
 */
const isSimilarityServiceUnavailable = (err) => {
  if (!err) return false;

  // Upstream rate limit (HTTP 429) is transient availability degradation -> fall back to spatial ranking
  if (err.statusCode === 429 || (err.message && /Similarity Service HTTP 429/.test(err.message))) {
    return true;
  }

  // Client errors (4xx other than 429) must NOT trigger automatic fallback
  if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
    return false;
  }

  // Upstream 5xx server/gateway errors (500, 502, 503, 504)
  if (err.statusCode && err.statusCode >= 500) {
    return true;
  }
  if (err.message && /Similarity Service HTTP 5\d{2}/.test(err.message)) {
    return true;
  }

  // Client abort / timeout
  if (err.name === 'AbortError') {
    return true;
  }

  // Network connection failures
  const networkCodes = ['ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'EPIPE'];
  if (err.cause && networkCodes.includes(err.cause.code)) {
    return true;
  }
  if (err.code && networkCodes.includes(err.code)) {
    return true;
  }

  // Node fetch failed
  if (err instanceof TypeError && err.message && err.message.toLowerCase().includes('fetch failed')) {
    return true;
  }

  // Invalid or empty response structure from microservice
  if (err.message && err.message.includes('invalid or unsuccessful response structure')) {
    return true;
  }

  return false;
};

/**
 * Sends a target report and candidate reports to FastAPI Similarity microservice for multi-signal ranking.
 * @param {Object} targetReport - Target report document
 * @param {Array<Object>} candidateReports - Candidate report documents
 * @param {Object} [options={}] - Configurable options (max_distance_meters, temporal_half_life_days, min_score_threshold)
 * @returns {Promise<Object>} RankResponse structure with ranked_candidates
 */
const rankIncidentCandidates = async (targetReport, candidateReports, options = {}) => {
  if (!targetReport || !Array.isArray(candidateReports) || candidateReports.length === 0) {
    return {
      success: true,
      target_report_id: targetReport?._id ? targetReport._id.toString() : '',
      total_candidates: 0,
      matched_candidates_count: 0,
      ranked_candidates: [],
      model: 'all-MiniLM-L6-v2',
      execution_time_ms: 0.0
    };
  }

  const formattedTarget = formatReportForSimilarity(targetReport);
  const formattedCandidates = candidateReports.map(formatReportForSimilarity);

  const serviceUrl = getAiServiceUrl();
  if (!serviceUrl) {
    console.warn('[aiService.rankIncidentCandidates] AI Service URL not configured, falling back to basic spatial ranking');
    return buildOfflineFallbackRanking(
      formattedTarget,
      formattedCandidates,
      'AI Similarity microservice unconfigured - fallback basic candidate listing'
    );
  }
  const endpoint = `${serviceUrl}/similarity/rank`;
  const token = process.env.AI_SERVICE_TOKEN || null;

  const payload = {
    target_report: formattedTarget,
    candidates: formattedCandidates,
    max_distance_meters: options.max_distance_meters || 500.0,
    temporal_half_life_days: options.temporal_half_life_days || 14.0,
    min_score_threshold: options.min_score_threshold || 0.0
  };

  const headers = {
    'Content-Type': 'application/json'
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0
    ? options.timeoutMs
    : getSimilarityTimeoutMs();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.error || `Similarity Service HTTP ${response.status}: ${response.statusText}`;
      const err = new Error(errorMsg);
      err.statusCode = response.status;
      throw err;
    }

    if (!data || !data.success || !Array.isArray(data.ranked_candidates)) {
      throw new Error('Similarity Service returned an invalid or unsuccessful response structure');
    }

    return data;
  } catch (error) {
    // If similarity service is unavailable, provide graceful degraded fallback ranking
    if (isSimilarityServiceUnavailable(error)) {
      console.warn(`[aiService.rankIncidentCandidates] Similarity service unreachable (${error.message || error.name}), falling back to basic spatial ranking`);
      return buildOfflineFallbackRanking(
        formattedTarget,
        formattedCandidates,
        `AI Similarity microservice offline (${error.statusCode ? `HTTP ${error.statusCode}` : error.name || 'network error'}) - fallback basic candidate listing`
      );
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * Sends resolution before/after evidence and incident context to the FastAPI AI microservice
 * for comparative Vision AI perception analysis.
 * @param {Object} resolution - Resolution document or plain object
 * @param {Object} incident - Incident document or plain object
 * @returns {Promise<Object>} Processed Vision AI advisory analysis matching ResolutionVisionAnalysis contract
 */
const compareResolutionEvidence = async (resolution, incident) => {
  const currentSub = resolution.currentSubmission || resolution;
  const beforeImages = currentSub.beforeImages || resolution.beforeImages || [];
  const afterImages = currentSub.afterImages || resolution.afterImages || [];

  if (beforeImages.length === 0 && afterImages.length === 0) {
    const err = new Error('Resolution contains no photographic evidence for Vision AI analysis');
    err.statusCode = 400;
    throw err;
  }

  const privateResolutionDir = path.resolve(__dirname, '../../uploads/private/resolutions');
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
  const maxSizeBytes = 5 * 1024 * 1024; // 5 MB

  const loadBase64Images = async (imageArray) => {
    const payloads = [];
    for (const img of (imageArray || []).slice(0, 3)) {
      if (!img || (!img.filename && !img.url)) continue;

      const rawName = img.filename || (img.url ? path.basename(img.url.split('?')[0]) : '');
      const filename = path.basename(rawName);

      if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
        const secErr = new Error('Invalid image path: Path traversal detected');
        secErr.statusCode = 400;
        throw secErr;
      }

      const safePath = path.resolve(privateResolutionDir, filename);
      if (!safePath.startsWith(privateResolutionDir)) {
        const secErr = new Error('Invalid image path: Path traversal detected');
        secErr.statusCode = 400;
        throw secErr;
      }

      const ext = path.extname(filename).toLowerCase();
      if (!allowedExtensions.includes(ext)) {
        const extErr = new Error(`Unsupported image file extension '${ext}'. Allowed: ${allowedExtensions.join(', ')}`);
        extErr.statusCode = 400;
        throw extErr;
      }

      let fileBuffer = null;
      let detectedMimeType = img.mimeType || (ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');

      // 1. Retrieve image from active durable storage provider (S3 in production)
      try {
        let fileData = await storageService.getFileStream({
          category: 'resolutions',
          filename
        });

        if (!fileData) {
          fileData = await storageService.getFileStream({
            category: 'reports',
            filename
          });
        }

        if (fileData && fileData.stream) {
          fileBuffer = await streamToBuffer(fileData.stream);
          if (fileData.mimeType) {
            detectedMimeType = fileData.mimeType;
          }
        }
      } catch (storageErr) {
        const statusCode = storageErr.statusCode || storageErr.$metadata?.httpStatusCode || 500;
        const err = new Error(`Failed to retrieve resolution image from storage: ${storageErr.message}`);
        err.statusCode = statusCode;
        throw err;
      }

      // 2. Fall back to local filesystem for development/tests if not found in storage
      if (!fileBuffer) {
        if (fs.existsSync(safePath)) {
          fileBuffer = await fs.promises.readFile(safePath);
        }
      }

      // 3. Fail safely if the image cannot be found anywhere
      if (!fileBuffer) {
        const notFoundErr = new Error(`Resolution image file not found on server: ${filename}`);
        notFoundErr.statusCode = 400;
        throw notFoundErr;
      }

      if (fileBuffer.length === 0 || fileBuffer.length > maxSizeBytes) {
        const sizeErr = new Error(`Image file size (${fileBuffer.length} bytes) exceeds 5MB limit or is empty`);
        sizeErr.statusCode = 400;
        throw sizeErr;
      }

      const base64Data = fileBuffer.toString('base64');

      payloads.push({
        data: base64Data,
        mime_type: detectedMimeType
      });
    }
    return payloads;
  };

  const beforePayloads = await loadBase64Images(beforeImages);
  const afterPayloads = await loadBase64Images(afterImages);

  if (beforePayloads.length === 0 && afterPayloads.length === 0) {
    const err = new Error('No valid resolution image files could be read for Vision analysis');
    err.statusCode = 400;
    throw err;
  }

  const serviceUrl = getAiServiceUrl();
  const endpoint = `${serviceUrl}/vision/compare-resolution`;
  const token = process.env.AI_SERVICE_TOKEN || null;

  const payload = {
    incident_id: incident?._id ? incident._id.toString() : null,
    resolution_id: resolution?._id ? resolution._id.toString() : null,
    category: incident?.category || 'other',
    title: incident?.title || 'Civic Issue Resolution',
    description: incident?.description || '',
    work_summary: currentSub.summary || resolution.summary || '',
    before_images: beforePayloads,
    after_images: afterPayloads
  };

  const headers = {
    'Content-Type': 'application/json'
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const { response, latencyMs } = await fetchVisionWithRetry(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      timeoutMs: getVisionTimeoutMs()
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const rawErrorMsg = data?.detail || data?.error || `Resolution Vision Service HTTP ${response.status}: ${response.statusText}`;
      const isRateLimit =
        response.status === 429 ||
        /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(rawErrorMsg);

      const err = new Error(rawErrorMsg);
      err.statusCode = isRateLimit ? 429 : response.status;
      err.latencyMs = latencyMs;
      throw err;
    }

    if (!data || !data.success || !data.analysis) {
      throw new Error('Resolution Vision Service returned an invalid or unsuccessful response structure');
    }

    return data.analysis;
  } catch (error) {
    const timeoutSecs = Math.round(getVisionTimeoutMs() / 1000);
    if (error.name === 'AbortError') {
      const timeoutErr = new Error(`Resolution Vision perception request timed out after ${timeoutSecs} seconds`);
      timeoutErr.statusCode = 504;
      timeoutErr.failureCategory = 'upstream_timeout';
      timeoutErr.isRetryable = true;
      throw timeoutErr;
    }
    if (error.cause && error.cause.code === 'ECONNREFUSED') {
      const connErr = new Error(`Unable to connect to Vision AI Service at ${serviceUrl}. Is the FastAPI service running?`);
      connErr.statusCode = 503;
      connErr.failureCategory = 'upstream_unavailable';
      connErr.isRetryable = true;
      throw connErr;
    }

    const isRateLimit =
      error.statusCode === 429 ||
      error.failureCategory === 'upstream_rate_limited' ||
      /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(error.message || '');

    if (isRateLimit) {
      error.statusCode = 429;
      error.failureCategory = 'upstream_rate_limited';
      error.isRetryable = false;
      error.sanitizedMessage = 'Resolution Vision perception service rate limit reached. Please wait a moment before retrying.';
    } else if (error.statusCode === 502) {
      error.failureCategory = 'upstream_bad_gateway';
      error.isRetryable = true;
      error.sanitizedMessage = 'Resolution Vision Service temporarily unreachable (HTTP 502 Bad Gateway). Uploaded evidence remains valid for manual inspection.';
    } else if (error.statusCode === 503) {
      error.failureCategory = 'upstream_unavailable';
      error.isRetryable = true;
      error.sanitizedMessage = 'Resolution Vision inference microservice is currently overloaded or starting up (HTTP 503).';
    } else if (error.statusCode === 504) {
      error.failureCategory = 'upstream_timeout';
      error.isRetryable = true;
      error.sanitizedMessage = `Resolution Vision perception request timed out after ${timeoutSecs} seconds.`;
    }
    throw error;
  }
};

module.exports = {
  classifyReport,
  analyzeReportWithCivicFix,
  analyzeReportVision,
  compareResolutionEvidence,
  rankIncidentCandidates,
  formatReportForSimilarity,
  buildOfflineFallbackRanking,
  isSimilarityServiceUnavailable,
  getAiServiceUrl,
  getSimilarityTimeoutMs,
  getVisionTimeoutMs,
  getCivicFixTimeoutMs,
  warmAiService
};
