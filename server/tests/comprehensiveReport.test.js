const request = require('supertest');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const aiService = require('../src/services/aiService');
const Report = require('../src/models/Report');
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

describe('Comprehensive AI Report Analysis API - POST /api/reports/:id/analyze with analysisType: "comprehensive"', () => {
  let citizenToken;
  let citizenUser;
  let reportWithImageId, reportWithoutImageId;

  const mockVisionAnalysis = {
    status: 'completed',
    summary: 'The photo shows a deep asphalt crater in the center lane of the road.',
    relevance: 'RELEVANT',
    detected_issue: 'pothole',
    suggested_category: 'roads',
    category_matches_report: true,
    contradiction_detected: false,
    contradiction_reason: null,
    attributes: [
      { name: 'standing_water', value: false, confidence: 0.95 }
    ],
    quality: {
      usability: 'USABLE',
      is_blurry: false,
      is_low_light: false,
      is_obstructed: false,
      quality_notes: null
    },
    confidence: 0.92,
    uncertainty_notes: null,
    model: 'llava:7b',
    prompt_version: 'vision-v1',
    analyzed_at: new Date().toISOString()
  };

  const mockCivicFixResponse = {
    success: true,
    classification: {
      category: 'roads',
      confidence: 0.95,
      normalizedDescription: 'Deep asphalt crater on main street',
      attributes: {
        civicfix_recommendation: 'PROCEED',
        boundary_status: 'SUPPORTED',
        civicfix_category: 'Roads/Potholes'
      },
      model: 'llama3.2:3b',
      promptVersion: 'civicfix-v1'
    },
    analysis: {
      recommendation: 'PROCEED',
      final_reason: 'Evidence from complaint and photograph is sufficient for dispatch.',
      category: 'Roads/Potholes',
      complaint_understanding: {
        category_hint: 'Roads/Potholes',
        complaint_summary: 'Deep asphalt crater on main road',
        location_information: 'Main Street near Sector 17',
        issue_information: 'severe pothole crater',
        previous_complaint_mentioned: false,
        previous_complaint_unresolved: false,
        missing_information: [],
        ambiguity_detected: false,
        unsupported_claim_detected: false
      },
      boundary: {
        boundary_status: 'SUPPORTED',
        action: 'CONTINUE',
        reason: 'Valid civic road grievance',
        allow_rag: true
      },
      retrieval: {
        workflow_document: 'roads_and_potholes.md',
        score: 0.92
      },
      evidence_assessment: {
        evidence_sufficiency: 'SUFFICIENT',
        missing_information: [],
        conflicting_information: [],
        evidence_supported: true,
        rationale: 'Verified with photographic evidence'
      },
      evidence_guard: {
        applied: false,
        reason: '',
        original_sufficiency: 'SUFFICIENT',
        final_sufficiency: 'SUFFICIENT'
      },
      decision: {
        action: 'PROCEED',
        rationale: 'All requirements satisfied'
      },
      decision_guard: {
        applied: false,
        reason: '',
        original_action: 'PROCEED',
        final_action: 'PROCEED'
      },
      taxonomy_mapping: {
        civicfix_category: 'Roads/Potholes',
        civicsense_category: 'roads',
        is_exact_match: true,
        mapping_rule: 'Direct 1:1 match'
      },
      execution_metadata: {
        model: 'llama3.2:3b',
        pipeline_version: '1.0.0',
        latency_ms: 185.0,
        analyzed_at: new Date().toISOString()
      }
    }
  };

  beforeEach(async () => {
    // Register Citizen
    const res1 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Comprehensive Test Citizen',
        email: 'citizen.comp@example.com',
        password: 'Password123'
      });
    citizenToken = res1.body.data.token;
    citizenUser = res1.body.data.user;

    // Create Report With Images
    const refId1 = await generateReferenceId();
    const repWithImg = await Report.create({
      referenceId: refId1,
      userId: citizenUser._id,
      title: 'Massive Pothole On Main Road',
      description: 'Deep crater in asphalt causing serious risk to commuters.',
      category: 'roads',
      location: {
        address: 'Main Street near Market',
        coordinates: { latitude: 30.7333, longitude: 76.7794 }
      },
      images: [
        {
          url: '/uploads/reports/test_pothole_evidence.jpg',
          caption: 'Road crater photo',
          isProcessed: true
        }
      ],
      status: 'submitted'
    });
    reportWithImageId = repWithImg._id.toString();

    // Create Report Without Images
    const refId2 = await generateReferenceId();
    const repWithoutImg = await Report.create({
      referenceId: refId2,
      userId: citizenUser._id,
      title: 'Water Leakage Near Park',
      description: 'Supply pipe burst leaking clean water onto the street.',
      category: 'water',
      location: {
        address: 'Park Lane, Block B',
        coordinates: { latitude: 30.7350, longitude: 76.7800 }
      },
      images: [],
      status: 'submitted'
    });
    reportWithoutImageId = repWithoutImg._id.toString();
  });

  it('1. Executes comprehensive analysis when images exist, fusing Vision and CivicFix', async () => {
    const visionSpy = jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);
    const civicfixSpy = jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Comprehensive AI analysis completed successfully');

    expect(visionSpy).toHaveBeenCalledTimes(1);
    expect(civicfixSpy).toHaveBeenCalledTimes(1);
    // Verify that visual analysis was passed to CivicFix
    expect(civicfixSpy).toHaveBeenCalledWith(expect.anything(), mockVisionAnalysis);

    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.vision.status).toBe('completed');
    expect(updated.aiMetadata.vision.summary).toBe(mockVisionAnalysis.summary);
    expect(updated.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(updated.aiMetadata.status).toBe('completed');

    // Immutable Invariants: Category and Status must NOT change!
    expect(updated.category).toBe('roads');
    expect(updated.status).toBe('submitted');
  });

  it('2. Gracefully falls back to text-only CivicFix when report contains no images', async () => {
    const visionSpy = jest.spyOn(aiService, 'analyzeReportVision');
    const civicfixSpy = jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${reportWithoutImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Vision is skipped because report has no images
    expect(visionSpy).not.toHaveBeenCalled();
    expect(civicfixSpy).toHaveBeenCalledWith(expect.anything(), null);

    const updated = await Report.findById(reportWithoutImageId);
    expect(updated.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(updated.category).toBe('water');
    expect(updated.status).toBe('submitted');
  });

  it('3. Gracefully degrades to text-only CivicFix when Vision AI fails and returns partial_success', async () => {
    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(new Error('Vision microservice timeout (504)'));
    const civicfixSpy = jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    // Request succeeds with partial_success because CivicFix succeeded in text-only mode
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('partial_success');
    expect(res.body.message).toContain('partial success');

    // Vision is recorded as failed, but CivicFix still received null visualEvidence and succeeded
    expect(civicfixSpy).toHaveBeenCalledWith(expect.anything(), null);

    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.vision.status).toBe('failed');
    expect(updated.aiMetadata.vision.errorMessage).toContain('timeout');
    expect(updated.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(updated.aiMetadata.status).toBe('partial_success');
    expect(updated.status).toBe('submitted');
  });

  it('4. Preserves completed Vision results and returns partial_success when CivicFix reasoning fails', async () => {
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);
    const err = new Error('CivicFix service unavailable');
    err.statusCode = 503;
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockRejectedValue(err);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    // Valid partial result exists (Vision completed), so response is partial_success
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('partial_success');
    expect(res.body.message).toContain('partial success');

    // Vision metadata remains intact with completed status!
    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.vision.status).toBe('completed');
    expect(updated.aiMetadata.vision.summary).toBe(mockVisionAnalysis.summary);
    expect(updated.aiMetadata.status).toBe('partial_success');
    expect(updated.status).toBe('submitted');
  });

  it('5. Returns genuine failure (503) when both Vision AI and CivicFix fail in comprehensive mode', async () => {
    const visionErr = new Error('Gemini Vision 503 service unavailable');
    visionErr.statusCode = 503;
    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(visionErr);

    const civicfixErr = new Error('CivicFix LLM provider 503 service unavailable');
    civicfixErr.statusCode = 503;
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockRejectedValue(civicfixErr);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.status).toBe('failed');
    expect(res.body.error).toContain('Comprehensive AI Analysis Failed');

    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.status).toBe('failed');
    // Citizen report status remains completely unaltered
    expect(updated.status).toBe('submitted');
  });

  it('6. Verifies existing text-only {} and { analysisType: "civicfix" } remain intact', async () => {
    const civicfixSpy = jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);
    const visionSpy = jest.spyOn(aiService, 'analyzeReportVision');

    // Default {}
    const resDefault = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({});

    expect(resDefault.status).toBe(200);
    expect(visionSpy).not.toHaveBeenCalled();
    expect(civicfixSpy).toHaveBeenCalledTimes(1);

    // Explicit { analysisType: 'civicfix' }
    const resExplicit = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    expect(resExplicit.status).toBe(200);
    expect(visionSpy).not.toHaveBeenCalled();
    expect(civicfixSpy).toHaveBeenCalledTimes(2);
  });

  it('7. Scenario 10: Preserves previously stored vision result as stale when current vision attempt fails', async () => {
    // 1. Seed report with a previously successful vision analysis
    const previousDate = new Date(Date.now() - 3600000);
    await Report.findByIdAndUpdate(reportWithImageId, {
      $set: {
        'aiMetadata.status': 'completed',
        'aiMetadata.vision': {
          status: 'completed',
          summary: 'Previous pothole observation: deep crater in roadway',
          detectedIssue: 'pothole',
          confidence: 0.89,
          analyzedAt: previousDate,
          isStale: false
        }
      }
    });

    // 2. Current vision inference fails with 503, CivicFix succeeds
    const visionErr = new Error('Gemini Vision 503 Service Unavailable');
    visionErr.statusCode = 503;
    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(visionErr);
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('partial_success');

    // 3. Verify in database: previous analysis is preserved, but marked stale!
    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.vision.status).toBe('failed');
    expect(updated.aiMetadata.vision.isStale).toBe(true);
    expect(updated.aiMetadata.vision.summary).toBe('Previous pothole observation: deep crater in roadway');
    expect(updated.aiMetadata.vision.detectedIssue).toBe('pothole');
    expect(updated.aiMetadata.status).toBe('partial_success');
    expect(updated.aiMetadata.civicfix.recommendation).toBe('PROCEED');

    // Invariants: Citizen report status and evidence remain untouched
    expect(updated.status).toBe('submitted');
    expect(updated.images).toHaveLength(1);
    expect(updated.images[0].url).toContain('test_pothole_evidence.jpg');
  });

  it('8. Scenario 4: Vision-only partial success returns HTTP 200 when CivicFix analysis pre-exists', async () => {
    // Seed report with a pre-existing valid CivicFix analysis
    await Report.findByIdAndUpdate(reportWithImageId, {
      $set: {
        'aiMetadata.status': 'completed',
        'aiMetadata.civicfix': {
          recommendation: 'PROCEED',
          finalReason: 'Verified from text complaint',
          category: 'Roads/Potholes',
          isStale: false
        }
      }
    });

    const visionErr = new Error('Gemini Vision 503 Service Unavailable');
    visionErr.statusCode = 503;
    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(visionErr);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    // Must return HTTP 200 with partial_success because CivicFix is valid
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('partial_success');
    expect(res.body.message).toContain('Vision AI analysis unavailable; retained valid CivicFix analysis');

    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.status).toBe('partial_success');
    expect(updated.aiMetadata.vision.status).toBe('failed');
    expect(updated.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(updated.status).toBe('submitted');
  });

  it('9. Scenario 5: CivicFix-only partial success returns HTTP 200 when Vision analysis pre-exists', async () => {
    // Seed report with a pre-existing valid Vision analysis
    await Report.findByIdAndUpdate(reportWithImageId, {
      $set: {
        'aiMetadata.status': 'completed',
        'aiMetadata.vision': {
          status: 'completed',
          summary: 'Road crater verified in lane',
          detectedIssue: 'pothole',
          confidence: 0.94,
          isStale: false
        }
      }
    });

    const civicfixErr = new Error('CivicFix LLM 503 Service Unavailable');
    civicfixErr.statusCode = 503;
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockRejectedValue(civicfixErr);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'civicfix' });

    // Must return HTTP 200 with partial_success because Vision is valid
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('partial_success');
    expect(res.body.message).toContain('CivicFix analysis unavailable; retained valid Vision analysis');

    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.status).toBe('partial_success');
    expect(updated.aiMetadata.vision.status).toBe('completed');
    expect(updated.aiMetadata.vision.summary).toBe('Road crater verified in lane');
    expect(updated.status).toBe('submitted');
  });

  it('10. Vision fails with HTTP 429 rate limit, CivicFix succeeds -> returns HTTP 200 partial_success with upstream_rate_limited metadata', async () => {
    const visionRateLimitErr = new Error('Vision AI Service HTTP 429: Too Many Requests');
    visionRateLimitErr.statusCode = 429;
    visionRateLimitErr.failureCategory = 'upstream_rate_limited';
    visionRateLimitErr.isRetryable = false;
    visionRateLimitErr.sanitizedMessage = 'Vision AI perception service rate limit reached. Please wait a moment before retrying.';

    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(visionRateLimitErr);
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('partial_success');
    expect(res.body.message).toContain('partial success');

    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.status).toBe('partial_success');
    expect(updated.aiMetadata.vision.status).toBe('failed');
    expect(updated.aiMetadata.vision.failureCategory).toBe('upstream_rate_limited');
    expect(updated.aiMetadata.vision.isRetryable).toBe(false);
    expect(updated.aiMetadata.vision.errorMessage).toContain('rate limit reached');
    expect(updated.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(updated.status).toBe('submitted');
  });

  it('11. Vision fails with HTTP 503 wrapping provider RESOURCE_EXHAUSTED -> Express classifies as upstream_rate_limited and preserves partial_success', async () => {
    // Simulates upstream proxy/FastAPI returning 503 while wrapping provider-level RESOURCE_EXHAUSTED
    const wrappedRateLimitErr = new Error(
      'Vision Service Unavailable: Vision model inference failed: Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted. [RESOURCE_EXHAUSTED]'
    );
    wrappedRateLimitErr.statusCode = 503;
    wrappedRateLimitErr.failureCategory = 'upstream_rate_limited';
    wrappedRateLimitErr.isRetryable = false;
    wrappedRateLimitErr.sanitizedMessage = 'Vision AI perception service rate limit reached. Please wait a moment before retrying.';

    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(wrappedRateLimitErr);
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'comprehensive' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('partial_success');
    expect(res.body.message).toContain('partial success');

    const updated = await Report.findById(reportWithImageId);
    expect(updated.aiMetadata.status).toBe('partial_success');
    expect(updated.aiMetadata.vision.status).toBe('failed');
    // Provider-level 429 remains identifiable as upstream_rate_limited even when wrapped in HTTP 503
    expect(updated.aiMetadata.vision.failureCategory).toBe('upstream_rate_limited');
    expect(updated.aiMetadata.vision.isRetryable).toBe(false);
    expect(updated.aiMetadata.vision.errorMessage).toContain('rate limit reached');
    expect(updated.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(updated.status).toBe('submitted');
  });
});
