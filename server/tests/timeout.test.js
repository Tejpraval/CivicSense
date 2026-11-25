const request = require('supertest');
const app = require('../src/app');
const Report = require('../src/models/Report');
const aiService = require('../src/services/aiService');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const { generateReferenceId } = require('../src/utils/referenceIdGenerator');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('Milestone 4.8B - Timeout & Failure Isolation Verification', () => {
  let citizenToken, citizenUser;
  let testReport;

  beforeEach(async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Timeout Citizen',
      email: 'timeout@example.com',
      password: 'Password123'
    });
    citizenToken = res.body.data.token;
    citizenUser = res.body.data.user;

    testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Water Pipe Burst',
      description: 'Major leak on Market Street',
      category: 'water',
      location: { address: 'Market Street' },
      images: [
        {
          url: '/api/reports/placeholder/images/evidence-test.webp',
          originalName: 'leak.jpg',
          mimeType: 'image/webp',
          size: 45000
        }
      ],
      status: 'submitted',
      aiMetadata: { status: 'not_analyzed' }
    });
  });

  it('should handle CivicFix 504 timeout gracefully and record failure state without corrupting report', async () => {
    const timeoutErr = new Error('CivicFix AI Intelligence request timed out after 60 seconds');
    timeoutErr.statusCode = 504;
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockRejectedValue(timeoutErr);

    const res = await request(app)
      .post(`/api/reports/${testReport._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    expect(res.statusCode).toBe(504);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe('AI Analysis Failed');
    expect(res.body.details).toMatch(/timed out after 60 seconds/i);

    // Invariant check: report remains intact and accessible
    const reportInDb = await Report.findById(testReport._id);
    expect(reportInDb.category).toBe('water');
    expect(reportInDb.status).toBe('submitted');
    expect(reportInDb.aiMetadata.status).toBe('failed');
    expect(reportInDb.aiMetadata.errorMessage).toMatch(/timed out after 60 seconds/i);
  });

  it('should handle Vision 504 timeout gracefully in vision-only mode and return 504', async () => {
    const visionTimeoutErr = new Error('Vision AI request timed out after 32 seconds');
    visionTimeoutErr.statusCode = 504;
    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(visionTimeoutErr);

    const res = await request(app)
      .post(`/api/reports/${testReport._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    expect(res.statusCode).toBe(504);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe('Vision AI Analysis Failed');
    expect(res.body.details).toMatch(/timed out after 32 seconds/i);

    const reportInDb = await Report.findById(testReport._id);
    expect(reportInDb.aiMetadata.status).toBe('failed');
    expect(reportInDb.aiMetadata.vision.status).toBe('failed');
    expect(reportInDb.aiMetadata.vision.errorMessage).toMatch(/timed out after 32 seconds/i);
    expect(reportInDb.category).toBe('water');
    expect(reportInDb.status).toBe('submitted');
  });

  it('9. Scenario 9: Report metadata recovers cleanly after timeout without stuck locks', async () => {
    // Attempt 1: Times out after 30 seconds
    const timeoutErr = new Error('Gateway timeout after 30 seconds');
    timeoutErr.statusCode = 504;
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockRejectedValueOnce(timeoutErr);

    const res1 = await request(app)
      .post(`/api/reports/${testReport._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    expect(res1.statusCode).toBe(504);
    const afterTimeout = await Report.findById(testReport._id);
    expect(afterTimeout.aiMetadata.status).toBe('failed');
    expect(afterTimeout.aiMetadata.errorMessage).toMatch(/Gateway timeout/i);

    // Attempt 2: Immediate retry recovers report metadata successfully
    const mockSuccessResponse = {
      success: true,
      classification: {
        category: 'water',
        confidence: 0.96,
        normalizedDescription: 'Water pipe leak repaired',
        attributes: { civicfix_recommendation: 'PROCEED' },
        model: 'llama3.2:3b',
        promptVersion: 'civicfix-v1'
      },
      analysis: {
        recommendation: 'PROCEED',
        final_reason: 'Resolved cleanly',
        category: 'Water/Sewerage'
      }
    };
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValueOnce(mockSuccessResponse);

    const res2 = await request(app)
      .post(`/api/reports/${testReport._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    expect(res2.statusCode).toBe(200);
    expect(res2.body.success).toBe(true);
    expect(res2.body.data.report.aiMetadata.status).toBe('completed');

    const recovered = await Report.findById(testReport._id);
    expect(recovered.aiMetadata.status).toBe('completed');
    expect(recovered.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(recovered.aiMetadata.errorMessage).toBeNull();
  });

  describe('Timeout Alignment & Request Budget Contract', () => {
    const originalEnv = process.env.AI_VISION_TIMEOUT_MS;

    afterEach(() => {
      if (originalEnv !== undefined) {
        process.env.AI_VISION_TIMEOUT_MS = originalEnv;
      } else {
        delete process.env.AI_VISION_TIMEOUT_MS;
      }
    });

    it('should default getVisionTimeoutMs to 50000ms (50s) and exceed FastAPI 45s Gemini deadline', () => {
      delete process.env.AI_VISION_TIMEOUT_MS;
      const timeoutMs = aiService.getVisionTimeoutMs();
      expect(timeoutMs).toBe(50000);
      // Cooperative deadline contract: Express (50s) must never abort before FastAPI Gemini deadline (45s)
      const FASTAPI_GEMINI_DEADLINE_MS = 45000;
      expect(timeoutMs).toBeGreaterThanOrEqual(FASTAPI_GEMINI_DEADLINE_MS);
      const networkBufferMs = timeoutMs - FASTAPI_GEMINI_DEADLINE_MS;
      expect(networkBufferMs).toBeGreaterThanOrEqual(5000);
    });

    it('should respect AI_VISION_TIMEOUT_MS environment override', () => {
      process.env.AI_VISION_TIMEOUT_MS = '65000';
      expect(aiService.getVisionTimeoutMs()).toBe(65000);

      // Falls back to 50000ms on invalid/negative values
      process.env.AI_VISION_TIMEOUT_MS = '-1000';
      expect(aiService.getVisionTimeoutMs()).toBe(50000);

      process.env.AI_VISION_TIMEOUT_MS = 'not-a-number';
      expect(aiService.getVisionTimeoutMs()).toBe(50000);
    });
  });

  describe('Configurable CivicFix Timeout & Background Warmup', () => {
    const originalCivicFixEnv = process.env.AI_CIVICFIX_TIMEOUT_MS;
    const originalAiUrl = process.env.AI_SERVICE_URL;

    afterEach(() => {
      if (originalCivicFixEnv !== undefined) {
        process.env.AI_CIVICFIX_TIMEOUT_MS = originalCivicFixEnv;
      } else {
        delete process.env.AI_CIVICFIX_TIMEOUT_MS;
      }
      if (originalAiUrl !== undefined) {
        process.env.AI_SERVICE_URL = originalAiUrl;
      } else {
        delete process.env.AI_SERVICE_URL;
      }
    });

    it('should default getCivicFixTimeoutMs to 90000ms (90s) and respect AI_CIVICFIX_TIMEOUT_MS override', () => {
      delete process.env.AI_CIVICFIX_TIMEOUT_MS;
      expect(aiService.getCivicFixTimeoutMs()).toBe(90000);

      process.env.AI_CIVICFIX_TIMEOUT_MS = '120000';
      expect(aiService.getCivicFixTimeoutMs()).toBe(120000);

      process.env.AI_CIVICFIX_TIMEOUT_MS = '0';
      expect(aiService.getCivicFixTimeoutMs()).toBe(90000);

      process.env.AI_CIVICFIX_TIMEOUT_MS = 'invalid';
      expect(aiService.getCivicFixTimeoutMs()).toBe(90000);
    });

    it('should throw structured 504 upstream_timeout with configured seconds when CivicFix aborts', async () => {
      process.env.AI_SERVICE_URL = 'http://localhost:8000/api/v1';
      process.env.AI_CIVICFIX_TIMEOUT_MS = '25';

      jest.spyOn(global, 'fetch').mockImplementation((_url, opts) => new Promise((_resolve, reject) => {
        if (opts && opts.signal) {
          opts.signal.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }
      }));

      await expect(
        aiService.analyzeReportWithCivicFix({
          _id: '507f1f77bcf86cd799439011',
          title: 'Broken street light',
          description: 'Dark road near park',
          category: 'streetlights',
          location: { coordinates: { latitude: 12.97, longitude: 77.59 } }
        })
      ).rejects.toMatchObject({
        statusCode: 504,
        failureCategory: 'upstream_timeout',
        isRetryable: true,
        message: 'CivicFix AI Intelligence request timed out after 0 seconds'
      });
    });

    it('should skip warmAiService in test mode by default and ping /health when forced', async () => {
      process.env.AI_SERVICE_URL = 'http://localhost:8000/api/v1';
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200 });

      expect(aiService.warmAiService()).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      expect(aiService.warmAiService({ force: true })).toBe(true);
      await new Promise((r) => setTimeout(r, 10));
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:8000/health',
        expect.objectContaining({ method: 'GET' })
      );
    });
  });
});
