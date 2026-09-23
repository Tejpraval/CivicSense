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

describe('Milestone 4.8B - Concurrency Protection & Stale Lock Reclamation', () => {
  let citizenToken, citizenUser;
  let testReport;

  const mockCivicFixResponse = {
    analysis: {
      recommendation: 'PROCEED',
      final_reason: 'Valid complaint with sufficient evidence.',
      category: 'roads',
      complaint_understanding: {
        category_hint: 'roads',
        complaint_summary: 'Pothole on Main St',
        location_information: 'Main St',
        issue_information: 'Pothole'
      },
      boundary: { boundary_status: 'IN_BOUNDARY', action: 'PROCEED', reason: 'Within jurisdiction', allow_rag: true },
      evidence_assessment: { evidence_sufficiency: 'SUFFICIENT', evidence_supported: true, rationale: 'Clear description' },
      evidence_guard: { applied: false },
      decision: { action: 'PROCEED', rationale: 'Meets criteria' },
      decision_guard: { applied: false },
      taxonomy_mapping: { civicfix_category: 'roads', civicsense_category: 'roads', isExactMatch: true },
      execution_metadata: { model: 'llama3.2:3b', pipeline_version: '1.0.0', latency_ms: 1200 }
    },
    classification: {
      category: 'roads',
      confidence: 0.95,
      normalizedDescription: 'Pothole on Main St',
      attributes: {},
      model: 'llama3.2:3b',
      promptVersion: 'civicfix-v1'
    }
  };

  beforeEach(async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Concurrency Citizen',
      email: 'concurrent@example.com',
      password: 'Password123'
    });
    citizenToken = res.body.data.token;
    citizenUser = res.body.data.user;

    testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Active Pothole Issue',
      description: 'Severe road depression on Sector 2 road',
      category: 'roads',
      location: { address: 'Sector 2' },
      aiMetadata: { status: 'not_analyzed' }
    });
  });

  it('should return 409 Conflict when a duplicate concurrent analysis request is made', async () => {
    let resolveInference;
    const inferenceStartedPromise = new Promise((resolveStarted) => {
      jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockImplementation(async () => {
        resolveStarted(); // Signal that request 1 holds the lock
        await new Promise((r) => {
          resolveInference = r;
        });
        return mockCivicFixResponse;
      });
    });

    // Dispatch request 1 using .end() so it immediately executes against Express
    const req1Promise = new Promise((resolve, reject) => {
      request(app)
        .post(`/api/reports/${testReport._id}/analyze`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ analysisType: 'civicfix' })
        .end((err, res) => {
          if (err) reject(err);
          else resolve(res);
        });
    });

    // Wait until request 1 is actively executing inference inside aiService
    await inferenceStartedPromise;

    // Send request 2 while request 1 is holding the lock
    const res2 = await request(app)
      .post(`/api/reports/${testReport._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    // Release request 1
    resolveInference();
    const res1 = await req1Promise;

    // First request must succeed
    expect(res1.statusCode).toBe(200);
    expect(res1.body.success).toBe(true);

    // Second concurrent request must be rejected with 409 Conflict
    expect(res2.statusCode).toBe(409);
    expect(res2.body.success).toBe(false);
    expect(res2.body.error).toMatch(/Analysis already in progress for this report/i);
  });

  it('should reclaim stale lock atomically if previous analysis timed out or crashed > 95s ago', async () => {
    // Mock an abandoned/crashed processing state from 100 seconds ago
    const staleTime = new Date(Date.now() - 100 * 1000);
    await Report.findByIdAndUpdate(testReport._id, {
      'aiMetadata.status': 'processing',
      'aiMetadata.processingStartedAt': staleTime,
      'aiMetadata.analysisRunId': 'stale-run-uuid'
    });

    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    // New request should detect the stale lock and reclaim it cleanly
    const res = await request(app)
      .post(`/api/reports/${testReport._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    const updated = await Report.findById(testReport._id);
    expect(updated.aiMetadata.status).toBe('completed');
    expect(updated.aiMetadata.analysisRunId).not.toBe('stale-run-uuid');
  });

  it('should reconcile orphaned stale lock to failed when accessed via getReportById', async () => {
    // Report abandoned in processing 120 seconds ago
    const staleTime = new Date(Date.now() - 120 * 1000);
    await Report.findByIdAndUpdate(testReport._id, {
      'aiMetadata.status': 'processing',
      'aiMetadata.processingStartedAt': staleTime
    });

    const res = await request(app)
      .get(`/api/reports/${testReport._id}`)
      .set('Authorization', `Bearer ${citizenToken}`);

    expect(res.statusCode).toBe(200);
    const reportData = res.body.data.report;
    expect(reportData.aiMetadata.status).toBe('failed');
    expect(reportData.aiMetadata.errorMessage).toMatch(/Analysis timed out or was interrupted/i);
  });
});
