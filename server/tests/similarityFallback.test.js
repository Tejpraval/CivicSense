const aiService = require('../src/services/aiService');

describe('AI Similarity Service Fallback & Error Handling', () => {
  let originalFetch;
  let originalAiServiceUrl;
  let originalAiServiceToken;
  let originalAiSimilarityTimeout;
  let originalNodeEnv;

  const mockTargetReport = {
    _id: '507f1f77bcf86cd799439011',
    title: 'Pothole on Main St',
    description: 'Deep road cavity causing traffic hazard',
    category: 'roads',
    location: {
      address: '100 Main St',
      coordinates: { latitude: 37.7749, longitude: -122.4194 },
      geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
    },
    createdAt: new Date('2026-10-10T10:00:00.000Z')
  };

  const mockCandidateReport = {
    _id: '507f1f77bcf86cd799439022',
    title: 'Crater in asphalt on Main',
    description: 'Large hole on the street',
    category: 'roads',
    location: {
      address: '110 Main St',
      coordinates: { latitude: 37.7751, longitude: -122.4192 },
      geo: { type: 'Point', coordinates: [-122.4192, 37.7751] }
    },
    createdAt: new Date('2026-10-11T12:00:00.000Z')
  };

  beforeAll(() => {
    originalFetch = global.fetch;
    originalAiServiceUrl = process.env.AI_SERVICE_URL;
    originalAiServiceToken = process.env.AI_SERVICE_TOKEN;
    originalAiSimilarityTimeout = process.env.AI_SIMILARITY_TIMEOUT_MS;
    originalNodeEnv = process.env.NODE_ENV;
  });

  beforeEach(() => {
    process.env.AI_SERVICE_URL = 'https://civicsense-1-lavp.onrender.com/api/v1';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.AI_SERVICE_URL = originalAiServiceUrl;
    process.env.AI_SERVICE_TOKEN = originalAiServiceToken;
    process.env.AI_SIMILARITY_TIMEOUT_MS = originalAiSimilarityTimeout;
    process.env.NODE_ENV = originalNodeEnv;
    jest.restoreAllMocks();
  });

  describe('Upstream HTTP 5xx Server & Gateway Fallback', () => {
    it('gracefully falls back on HTTP 502 Bad Gateway (e.g. Render edge proxy failure)', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        json: async () => {
          throw new Error('Not JSON (HTML gateway page)');
        }
      });

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.total_candidates).toBe(1);
      expect(result.matched_candidates_count).toBe(1);
      expect(result.ranked_candidates).toHaveLength(1);

      const candidate = result.ranked_candidates[0];
      expect(candidate.candidate_id).toBe(mockCandidateReport._id);
      expect(candidate.tier).toBe('LOW_CONFIDENCE');
      expect(candidate.composite_score).toBe(0.3);
      expect(candidate.component_scores.category_score).toBe(1.0); // same category ('roads')
      expect(candidate.reasons[0]).toContain('AI Similarity microservice offline');
      expect(candidate.reasons[0]).toContain('HTTP 502');
      expect(candidate.safety_flags.geo_fallback_used).toBe(true);
    });

    it('gracefully falls back on HTTP 503 Service Unavailable', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        json: async () => ({ detail: 'Service temporarily overloaded' })
      });

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.ranked_candidates[0].tier).toBe('LOW_CONFIDENCE');
      expect(result.ranked_candidates[0].reasons[0]).toContain('HTTP 503');
    });

    it('gracefully falls back on HTTP 504 Gateway Timeout', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 504,
        statusText: 'Gateway Timeout',
        json: async () => ({ detail: 'Upstream request timeout' })
      });

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.ranked_candidates[0].reasons[0]).toContain('HTTP 504');
    });

    it('gracefully falls back on HTTP 500 Internal Server Error', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => ({ detail: 'SentenceTransformer memory error' })
      });

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.ranked_candidates[0].reasons[0]).toContain('HTTP 500');
    });

    it('gracefully falls back on HTTP 429 Too Many Requests (e.g. edge proxy rate limit)', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        json: async () => null
      });

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.ranked_candidates[0].reasons[0]).toContain('HTTP 429');
    });
  });

  describe('Network Connection Failures and Timeouts', () => {
    it('gracefully falls back on connection refused (ECONNREFUSED)', async () => {
      const connRefusedError = new TypeError('fetch failed');
      connRefusedError.cause = { code: 'ECONNREFUSED', message: 'Connection refused' };
      global.fetch = jest.fn().mockRejectedValue(connRefusedError);

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.ranked_candidates[0].reasons[0]).toContain('AI Similarity microservice offline');
    });

    it('gracefully falls back on client timeout (AbortError)', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      global.fetch = jest.fn().mockRejectedValue(abortError);

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.ranked_candidates[0].reasons[0]).toContain('AbortError');
    });

    it('gracefully falls back on DNS resolution failure (ENOTFOUND)', async () => {
      const dnsError = new TypeError('fetch failed');
      dnsError.cause = { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND civicsense-1-lavp.onrender.com' };
      global.fetch = jest.fn().mockRejectedValue(dnsError);

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
    });
  });

  describe('Non-Retryable Client HTTP Errors (Must NOT Fall Back Silently)', () => {
    it('re-throws on HTTP 400 Bad Request without masking as degraded mode', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({ detail: 'Malformed report schema' })
      });

      await expect(
        aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport])
      ).rejects.toThrow('Malformed report schema');
    });

    it('re-throws on HTTP 401 Unauthorized without masking as degraded mode', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({ detail: 'Service authorization token is required' })
      });

      await expect(
        aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport])
      ).rejects.toThrow('Service authorization token is required');
    });

    it('re-throws on HTTP 403 Forbidden without masking as degraded mode', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        json: async () => ({ detail: 'Invalid service authorization token' })
      });

      await expect(
        aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport])
      ).rejects.toThrow('Invalid service authorization token');
    });
  });

  describe('Unconfigured AI Service URL Safety', () => {
    it('returns degraded spatial fallback without ReferenceError when AI_SERVICE_URL is missing', async () => {
      delete process.env.AI_SERVICE_URL;
      process.env.NODE_ENV = 'production';

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.total_candidates).toBe(1);
      expect(result.ranked_candidates[0].candidate_id).toBe(mockCandidateReport._id);
      expect(result.ranked_candidates[0].reasons[0]).toContain('unconfigured');
    });

    it('returns empty result immediately when candidate list is empty', async () => {
      const result = await aiService.rankIncidentCandidates(mockTargetReport, []);

      expect(result.success).toBe(true);
      expect(result.total_candidates).toBe(0);
      expect(result.ranked_candidates).toEqual([]);
    });
  });

  describe('Configurable AI Similarity Timeout & Cleanup Invariants', () => {
    it('defaults to 45000ms when AI_SIMILARITY_TIMEOUT_MS is unconfigured', () => {
      delete process.env.AI_SIMILARITY_TIMEOUT_MS;
      expect(aiService.getSimilarityTimeoutMs()).toBe(45000);
    });

    it('correctly parses valid positive AI_SIMILARITY_TIMEOUT_MS', () => {
      process.env.AI_SIMILARITY_TIMEOUT_MS = '60000';
      expect(aiService.getSimilarityTimeoutMs()).toBe(60000);

      process.env.AI_SIMILARITY_TIMEOUT_MS = '30000';
      expect(aiService.getSimilarityTimeoutMs()).toBe(30000);
    });

    it('safely falls back to 45000ms default when AI_SIMILARITY_TIMEOUT_MS is invalid, negative, or zero', () => {
      process.env.AI_SIMILARITY_TIMEOUT_MS = 'not-a-number';
      expect(aiService.getSimilarityTimeoutMs()).toBe(45000);

      process.env.AI_SIMILARITY_TIMEOUT_MS = '-5000';
      expect(aiService.getSimilarityTimeoutMs()).toBe(45000);

      process.env.AI_SIMILARITY_TIMEOUT_MS = '0';
      expect(aiService.getSimilarityTimeoutMs()).toBe(45000);

      process.env.AI_SIMILARITY_TIMEOUT_MS = '   ';
      expect(aiService.getSimilarityTimeoutMs()).toBe(45000);
    });

    it('successfully processes AI similarity response with Bearer token authentication and returns ranked candidates', async () => {
      process.env.AI_SERVICE_TOKEN = 'test-token-1234567890';
      const mockSuccessResponse = {
        success: true,
        target_report_id: mockTargetReport._id,
        total_candidates: 1,
        matched_candidates_count: 1,
        ranked_candidates: [
          {
            candidate_id: mockCandidateReport._id,
            composite_score: 0.94,
            distance_meters: 15.0,
            tier: 'HIGH_CONFIDENCE',
            reasons: ['Strong semantic similarity', 'Close distance (15m)'],
            component_scores: { text_score: 0.95, geo_score: 0.93, category_score: 1.0 },
            safety_flags: { geo_fallback_used: false }
          }
        ],
        model: 'all-MiniLM-L6-v2',
        execution_time_ms: 12.5
      };

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockSuccessResponse
      });

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(global.fetch).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = global.fetch.mock.calls[0];
      expect(calledUrl).toBe('https://civicsense-1-lavp.onrender.com/api/v1/similarity/rank');
      expect(calledInit.headers['Authorization']).toBe('Bearer test-token-1234567890');
      expect(calledInit.signal).toBeDefined();

      expect(result.success).toBe(true);
      expect(result.model).toBe('all-MiniLM-L6-v2');
      expect(result.ranked_candidates[0].composite_score).toBe(0.94);
      expect(result.ranked_candidates[0].tier).toBe('HIGH_CONFIDENCE');
    });

    it('ensures clearTimeout is executed in finally block on successful response', async () => {
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          ranked_candidates: []
        })
      });

      await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);
      expect(clearTimeoutSpy).toHaveBeenCalled();
    });

    it('ensures clearTimeout is executed in finally block on timeout/fallback', async () => {
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      global.fetch = jest.fn().mockRejectedValue(abortErr);

      const res = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);
      expect(clearTimeoutSpy).toHaveBeenCalled();
      expect(res.model).toBe('fallback-offline');
    });

    it('ensures clearTimeout is executed in finally block on non-retryable 4xx error', async () => {
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({ detail: 'Unauthorized' })
      });

      await expect(
        aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport])
      ).rejects.toThrow('Unauthorized');
      expect(clearTimeoutSpy).toHaveBeenCalled();
    });
  });

  describe('Degraded Fallback Prevents Accidental Duplicate Incidents', () => {
    it('returns fallback composite score of 0.30 and flags geo_fallback_used, preventing duplicate incident creation', async () => {
      const timeoutErr = new Error('The operation was aborted');
      timeoutErr.name = 'AbortError';
      global.fetch = jest.fn().mockRejectedValue(timeoutErr);

      const result = await aiService.rankIncidentCandidates(mockTargetReport, [mockCandidateReport]);

      expect(result.success).toBe(true);
      expect(result.model).toBe('fallback-offline');
      expect(result.ranked_candidates[0].composite_score).toBe(0.3); // Safe low-confidence score
      expect(result.ranked_candidates[0].tier).toBe('LOW_CONFIDENCE');
      expect(result.ranked_candidates[0].safety_flags.geo_fallback_used).toBe(true);
      expect(result.ranked_candidates[0].reasons[0]).toContain('fallback');
    });
  });
});
