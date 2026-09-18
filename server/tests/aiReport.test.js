const request = require('supertest');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const aiService = require('../src/services/aiService');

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

describe('AI Report Analysis API - POST /api/reports/:id/analyze', () => {
  let citizenToken, citizen2Token, authorityToken;
  let citizenUser;
  let reportId;

  beforeEach(async () => {
    // Register Citizen 1
    const res1 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'AI Test Citizen',
        email: 'citizen.ai@example.com',
        password: 'Password123'
      });
    citizenToken = res1.body.data.token;
    citizenUser = res1.body.data.user;

    // Register Citizen 2
    const res2 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Other Citizen',
        email: 'other.ai@example.com',
        password: 'Password123'
      });
    citizen2Token = res2.body.data.token;

    // Register Authority Officer
    const res3 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Officer AI',
        email: 'officer.ai@authority.gov',
        password: 'Password123',
        role: 'authority'
      });
    authorityToken = res3.body.data.token;

    // Citizen 1 creates a report
    const createRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        title: 'Dangerous Pothole on Main Road',
        description: 'Large asphalt crater near bus stop causing severe traffic risk.',
        category: 'roads',
        location: { address: 'Main Road, Sector 3' }
      });
    reportId = createRes.body.data.report._id;
  });

  it('should successfully analyze report and persist AI metadata when AI service responds', async () => {
    // Mock aiService.classifyReport
    const mockAnalysis = {
      category: 'roads',
      confidence: 0.95,
      normalizedDescription: 'Large pothole near bus stop posing vehicle traffic hazard.',
      attributes: {},
      model: 'llama3.2:3b',
      promptVersion: 'classification-v1'
    };
    jest.spyOn(aiService, 'classifyReport').mockResolvedValue(mockAnalysis);

    const res = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`);

    expect(res.statusCode).toEqual(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.report.category).toEqual('roads'); // Citizen category unchanged
    expect(res.body.data.report.aiMetadata.status).toEqual('completed');
    expect(res.body.data.report.aiMetadata.classification.category).toEqual('roads');
    expect(res.body.data.report.aiMetadata.classification.confidence).toEqual(0.95);
    expect(res.body.data.report.aiMetadata.classification.model).toEqual('llama3.2:3b');
    expect(res.body.data.report.aiMetadata.errorMessage).toBeNull();
  });

  it('should deny unauthorized citizen from analyzing another citizen report', async () => {
    const res = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${citizen2Token}`);

    expect(res.statusCode).toEqual(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/access denied/i);
  });

  it('should allow authority officer to analyze any citizen report', async () => {
    const mockAnalysis = {
      category: 'roads',
      confidence: 0.92,
      normalizedDescription: 'Road damage assessment.',
      attributes: {},
      model: 'llama3.2:3b',
      promptVersion: 'classification-v1'
    };
    jest.spyOn(aiService, 'classifyReport').mockResolvedValue(mockAnalysis);

    const res = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${authorityToken}`);

    expect(res.statusCode).toEqual(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.report.aiMetadata.status).toEqual('completed');
  });

  it('should return 404 for non-existent report ID', async () => {
    const nonExistentId = '60d5ecb8b5c9c22b8c8e4111';
    const res = await request(app)
      .post(`/api/reports/${nonExistentId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`);

    expect(res.statusCode).toEqual(404);
    expect(res.body.success).toBe(false);
  });

  it('should handle AI service connection failure gracefully without deleting report or modifying citizen category', async () => {
    const offlineError = new Error('Unable to connect to AI Service at http://localhost:8000/api/v1');
    offlineError.statusCode = 503;
    jest.spyOn(aiService, 'classifyReport').mockRejectedValue(offlineError);

    const res = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`);

    expect(res.statusCode).toEqual(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toEqual('AI Analysis Failed');
    expect(res.body.data.report.category).toEqual('roads'); // Citizen category intact
    expect(res.body.data.report.status).toEqual('submitted'); // Lifecycle status intact
    expect(res.body.data.report.aiMetadata.status).toEqual('failed');
    expect(res.body.data.report.aiMetadata.errorMessage).toMatch(/Unable to connect to AI Service/i);
  });

  it('should handle AI timeout gracefully', async () => {
    const timeoutError = new Error('AI Classification Service request timed out after 15 seconds');
    timeoutError.statusCode = 504;
    jest.spyOn(aiService, 'classifyReport').mockRejectedValue(timeoutError);

    const res = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`);

    expect(res.statusCode).toEqual(504);
    expect(res.body.success).toBe(false);
    expect(res.body.data.report.aiMetadata.status).toEqual('failed');
  });

  it('should reject unauthenticated analysis requests', async () => {
    const res = await request(app)
      .post(`/api/reports/${reportId}/analyze`);

    expect(res.statusCode).toEqual(401);
    expect(res.body.success).toBe(false);
  });
});
