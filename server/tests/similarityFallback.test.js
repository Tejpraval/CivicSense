const aiService = require('../src/services/aiService');

describe('AI Similarity Service Fallback & Error Handling', () => {
  let originalFetch;
  let originalAiServiceUrl;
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
    originalNodeEnv = process.env.NODE_ENV;
  });

  beforeEach(() => {
    process.env.AI_SERVICE_URL = 'https://civicsense-1-lavp.onrender.com/api/v1';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.AI_SERVICE_URL = originalAiServiceUrl;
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
});
