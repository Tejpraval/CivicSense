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

describe('Milestone 4.8B - Metadata Lifecycle & Invariants Testing', () => {
  let citizenToken, citizenUser;
  let testReportWithImage, testReportTextOnly;

  const mockVisionAnalysis = {
    status: 'completed',
    summary: 'Visual evidence shows damaged curb and road debris.',
    relevance: 'RELEVANT',
    detected_issue: 'pothole',
    suggested_category: 'roads',
    category_matches_report: true,
    contradiction_detected: false,
    contradiction_reason: null,
    attributes: [{ name: 'debris', value: true, confidence: 0.9 }],
    quality: { usability: 'USABLE', is_blurry: false, is_low_light: false, is_obstructed: false },
    confidence: 0.92,
    model: 'llava:7b',
    prompt_version: 'vision-v1',
    analyzed_at: new Date().toISOString()
  };

  const mockCivicFixResponse = {
    analysis: {
      recommendation: 'PROCEED',
      final_reason: 'Complaint is well-formed with verified observations.',
      category: 'roads',
      complaint_understanding: {
        category_hint: 'roads',
        complaint_summary: 'Damaged curb on 4th Avenue',
        location_information: '4th Avenue',
        issue_information: 'Damaged curb'
      },
      boundary: { boundary_status: 'IN_BOUNDARY', action: 'PROCEED', reason: 'Municipal road', allow_rag: true },
      evidence_assessment: { evidence_sufficiency: 'SUFFICIENT', evidence_supported: true, rationale: 'Corroborated by image' },
      evidence_guard: { applied: false },
      decision: { action: 'PROCEED', rationale: 'Meets criteria' },
      decision_guard: { applied: false },
      taxonomy_mapping: { civicfix_category: 'roads', civicsense_category: 'roads', isExactMatch: true },
      execution_metadata: { model: 'llama3.2:3b', pipeline_version: '1.0.0', latency_ms: 850 }
    },
    classification: {
      category: 'roads',
      confidence: 0.94,
      normalizedDescription: 'Damaged curb on 4th Avenue',
      attributes: {},
      model: 'llama3.2:3b',
      promptVersion: 'civicfix-v1'
    }
  };

  beforeEach(async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Lifecycle Citizen',
      email: 'lifecycle@example.com',
      password: 'Password123'
    });
    citizenToken = res.body.data.token;
    citizenUser = res.body.data.user;

    testReportWithImage = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Broken Curb and Pothole',
      description: 'Dangerous curb on 4th Avenue causing trip hazard.',
      category: 'roads',
      location: { address: '4th Avenue' },
      images: [
        {
          url: '/api/reports/placeholder/images/evidence-test.webp',
          originalName: 'curb.jpg',
          mimeType: 'image/webp',
          size: 50000
        }
      ],
      status: 'submitted',
      aiMetadata: { status: 'not_analyzed' }
    });

    testReportTextOnly = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Garbage Heap on 5th Street',
      description: 'Accumulation of uncollected garbage near alley.',
      category: 'garbage',
      location: { address: '5th Street' },
      images: [],
      status: 'submitted',
      aiMetadata: { status: 'not_analyzed' }
    });
  });

  it('1. Comprehensive run: shared analysisRunId, neither stale, visualEvidenceMode="consumed"', async () => {
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${testReportWithImage._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    const report = await Report.findById(testReportWithImage._id);
    const runId = report.aiMetadata.analysisRunId;
    expect(runId).toBeDefined();
    expect(report.aiMetadata.analysisMode).toBe('comprehensive');

    // Both vision and civicfix must share the exact same runId
    expect(report.aiMetadata.vision.runId).toBe(runId);
    expect(report.aiMetadata.civicfix.executionMetadata.runId).toBe(runId);

    // Neither should be marked stale in a comprehensive run
    expect(report.aiMetadata.vision.isStale).toBe(false);
    expect(report.aiMetadata.civicfix.isStale).toBe(false);

    // visualEvidenceMode should be "consumed"
    expect(report.aiMetadata.civicfix.executionMetadata.visualEvidenceMode).toBe('consumed');

    // Architectural Invariant: Report.category and Report.status remain immutable!
    expect(report.category).toBe('roads');
    expect(report.status).toBe('submitted');
  });

  it('2. Comprehensive degradation: Vision failure degrades gracefully to text-only CivicFix', async () => {
    // Vision fails with a 504 timeout
    const visionTimeoutError = new Error('Vision microservice timeout (504)');
    visionTimeoutError.statusCode = 504;
    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(visionTimeoutError);
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${testReportWithImage._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    const report = await Report.findById(testReportWithImage._id);
    const runId = report.aiMetadata.analysisRunId;

    // Overall analysis succeeded with partial_success (Vision unavailable, CivicFix completed)
    expect(report.aiMetadata.status).toBe('partial_success');

    // Vision recorded as failed but with current runId
    expect(report.aiMetadata.vision.status).toBe('failed');
    expect(report.aiMetadata.vision.runId).toBe(runId);
    expect(report.aiMetadata.vision.errorMessage).toMatch(/Vision microservice timeout/i);

    // CivicFix executed successfully in degraded mode
    expect(report.aiMetadata.civicfix.executionMetadata.visualEvidenceMode).toBe('degraded_text_only');
    expect(report.aiMetadata.civicfix.executionMetadata.runId).toBe(runId);

    // Invariants preserved
    expect(report.category).toBe('roads');
    expect(report.status).toBe('submitted');
  });

  it('3. Stale metadata lifecycle: Vision-only marks previous CivicFix as stale', async () => {
    // First, run comprehensive analysis so both exist
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    await request(app)
      .post(`/api/reports/${testReportWithImage._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    let report = await Report.findById(testReportWithImage._id);
    expect(report.aiMetadata.civicfix.isStale).toBe(false);

    // Now re-run as Vision-only
    const res = await request(app)
      .post(`/api/reports/${testReportWithImage._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    expect(res.statusCode).toBe(200);

    report = await Report.findById(testReportWithImage._id);
    expect(report.aiMetadata.analysisMode).toBe('vision');
    expect(report.aiMetadata.vision.isStale).toBe(false);
    // Previous CivicFix metadata MUST now be marked stale!
    expect(report.aiMetadata.civicfix.isStale).toBe(true);
  });

  it('4. Stale metadata lifecycle: CivicFix-only marks previous Vision as stale', async () => {
    // First, run comprehensive analysis so both exist
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    await request(app)
      .post(`/api/reports/${testReportWithImage._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    let report = await Report.findById(testReportWithImage._id);
    expect(report.aiMetadata.vision.isStale).toBe(false);

    // Now re-run as CivicFix-only
    const res = await request(app)
      .post(`/api/reports/${testReportWithImage._id}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    expect(res.statusCode).toBe(200);

    report = await Report.findById(testReportWithImage._id);
    expect(report.aiMetadata.analysisMode).toBe('civicfix');
    expect(report.aiMetadata.civicfix.isStale).toBe(false);
    expect(report.aiMetadata.civicfix.executionMetadata.visualEvidenceMode).toBe('text_only');
    // Previous Vision metadata MUST now be marked stale!
    expect(report.aiMetadata.vision.isStale).toBe(true);
  });
});
