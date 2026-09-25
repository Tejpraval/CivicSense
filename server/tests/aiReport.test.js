const request = require('supertest');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const aiService = require('../src/services/aiService');
const User = require('../src/models/User');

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

    // Provision Authority Officer
    await User.create({
      name: 'Officer AI',
      email: 'officer.ai@authority.gov',
      password: 'Password123',
      role: 'authority'
    });
    const res3 = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'officer.ai@authority.gov',
        password: 'Password123'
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

  const mockAiResponse = {
    success: true,
    analysis: {
      recommendation: 'PROCEED',
      final_reason: 'Evidence is sufficient to proceed.',
      category: 'Roads/Potholes',
      complaint_understanding: {
        category_hint: 'Roads/Potholes',
        complaint_summary: 'Large pothole near bus stop.',
        location_information: 'Sector 3',
        issue_information: 'Pothole',
        previous_complaint_mentioned: false,
        previous_complaint_unresolved: false,
        missing_information: [],
        ambiguity_detected: false,
        unsupported_claim_detected: false
      },
      boundary: {
        boundary_status: 'WITHIN_SCOPE',
        action: 'CONTINUE',
        reason: 'Valid civic issue',
        allow_rag: true
      },
      retrieval: {
        workflow_document: 'roads_potholes.md',
        score: 0.88
      },
      evidence_assessment: {
        evidence_sufficiency: 'SUFFICIENT',
        missing_information: [],
        conflicting_information: [],
        evidence_supported: true,
        rationale: 'Location and issue are clearly described.'
      },
      evidence_guard: {
        applied: false,
        reason: 'Consistent',
        original_sufficiency: 'SUFFICIENT',
        final_sufficiency: 'SUFFICIENT'
      },
      decision: {
        action: 'PROCEED',
        rationale: 'All checks passed'
      },
      decision_guard: {
        applied: false,
        reason: 'Consistent',
        original_action: 'PROCEED',
        final_action: 'PROCEED'
      },
      taxonomy_mapping: {
        civicfix_category: 'Roads/Potholes',
        civicsense_category: 'roads',
        is_exact_match: true
      },
      execution_metadata: {
        model: 'llama3.2:3b',
        pipeline_version: '1.0.0',
        latency_ms: 120,
        analyzed_at: new Date().toISOString()
      }
    },
    classification: {
      category: 'roads',
      confidence: 0.95,
      normalizedDescription: 'Large pothole near bus stop posing vehicle traffic hazard.',
      attributes: {},
      model: 'llama3.2:3b',
      promptVersion: 'classification-v1'
    }
  };

  it('should successfully analyze report and persist AI metadata when AI service responds', async () => {
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockAiResponse);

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
    expect(res.body.data.report.aiMetadata.civicfix.recommendation).toEqual('PROCEED');
    expect(res.body.data.report.aiMetadata.civicfix.category).toEqual('Roads/Potholes');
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
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockAiResponse);

    const res = await request(app)
      .post(`/api/reports/${reportId}/analyze`)
      .set('Authorization', `Bearer ${authorityToken}`);

    expect(res.statusCode).toEqual(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.report.aiMetadata.status).toEqual('completed');
    expect(res.body.data.report.aiMetadata.civicfix.recommendation).toEqual('PROCEED');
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
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockRejectedValue(offlineError);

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
    const timeoutError = new Error('CivicFix AI Intelligence request timed out after 60 seconds');
    timeoutError.statusCode = 504;
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockRejectedValue(timeoutError);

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
