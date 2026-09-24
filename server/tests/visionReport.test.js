const request = require('supertest');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const aiService = require('../src/services/aiService');
const Report = require('../src/models/Report');
const User = require('../src/models/User');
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

describe('Vision AI Report Analysis API - POST /api/reports/:id/analyze with analysisType: "vision"', () => {
  let citizenToken, citizen2Token, authorityToken;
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
      { name: 'standing_water', value: false, confidence: 0.95 },
      { name: 'severe_cratering', value: true, confidence: 0.90 }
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

  beforeEach(async () => {
    // Register Citizen 1
    const res1 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Vision Test Citizen',
        email: 'citizen.vision@example.com',
        password: 'Password123'
      });
    citizenToken = res1.body.data.token;
    citizenUser = res1.body.data.user;

    // Register Citizen 2 (unauthorized)
    const res2 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Unauthorized Citizen',
        email: 'other.vision@example.com',
        password: 'Password123'
      });
    citizen2Token = res2.body.data.token;

    // Provision Authority Officer
    await User.create({
      name: 'Officer Vision',
      email: 'officer.vision@authority.gov',
      password: 'Password123',
      role: 'authority'
    });
    const res3 = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'officer.vision@authority.gov',
        password: 'Password123'
      });
    authorityToken = res3.body.data.token;

    // Citizen 1 creates a report WITH an image attached
    const reportWithImage = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Deep Pothole Near Intersection',
      description: 'Severe road surface damage with exposed aggregate.',
      category: 'roads',
      location: { address: 'Intersection of 5th and Main' },
      images: [
        {
          url: '/uploads/reports/evidence-test-01.jpg',
          originalName: 'pothole.jpg',
          mimeType: 'image/jpeg',
          size: 102400
        }
      ],
      status: 'submitted',
      aiMetadata: {
        status: 'not_analyzed'
      }
    });
    reportWithImageId = reportWithImage._id.toString();

    // Citizen 1 creates a report WITHOUT images
    const reportNoImage = await Report.create({
      userId: citizenUser._id,
      referenceId: generateReferenceId(),
      title: 'Streetlight Broken',
      description: 'Dark street corner with no lamp post working.',
      category: 'streetlights',
      location: { address: 'Corner of 2nd Ave' },
      images: [],
      status: 'submitted',
      aiMetadata: {
        status: 'not_analyzed'
      }
    });
    reportWithoutImageId = reportNoImage._id.toString();

  });

  // --------------------------------------------------------------------------
  // Test 1: Authenticated owner can request vision analysis
  // --------------------------------------------------------------------------
  it('1. should allow authenticated owner to successfully analyze report with Vision AI', async () => {
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Vision AI analysis completed successfully');
    expect(res.body.data.report.aiMetadata.vision).toBeDefined();
    expect(res.body.data.report.aiMetadata.vision.status).toBe('completed');
    expect(res.body.data.report.aiMetadata.vision.model).toBe('llava:7b');
  });

  // --------------------------------------------------------------------------
  // Test 2: Unauthenticated request rejected (401)
  // --------------------------------------------------------------------------
  it('2. should reject unauthenticated request with 401 Unauthorized', async () => {
    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .send({ analysisType: 'vision' });

    expect(res.status).toBe(401);
  });

  // --------------------------------------------------------------------------
  // Test 3: Unauthorized citizen rejected (403)
  // --------------------------------------------------------------------------
  it('3. should reject unauthorized citizen attempting to analyze another citizen\'s report with 403 Forbidden', async () => {
    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizen2Token}`)
      .send({ analysisType: 'vision' });

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('Access denied');
  });

  // --------------------------------------------------------------------------
  // Test 4: Report without images handled correctly (400 Bad Request)
  // --------------------------------------------------------------------------
  it('4. should reject vision analysis on a report without images with 400 Bad Request', async () => {
    const res = await request(app)
      .post(`/api/reports/${reportWithoutImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('no image evidence');
  });

  // --------------------------------------------------------------------------
  // Test 5: FastAPI failure handled correctly
  // --------------------------------------------------------------------------
  it('5. should handle FastAPI service failure safely and persist failed vision status without corrupting report', async () => {
    const offlineError = new Error('Vision AI Service unavailable');
    offlineError.statusCode = 503;
    jest.spyOn(aiService, 'analyzeReportVision').mockRejectedValue(offlineError);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe('Vision AI Analysis Failed');

    // Verify persisted failure in MongoDB
    const persisted = await Report.findById(reportWithImageId);
    expect(persisted.aiMetadata.vision.status).toBe('failed');
    expect(persisted.aiMetadata.vision.errorMessage).toBe('Vision AI Service unavailable');
  });

  // --------------------------------------------------------------------------
  // Test 6: Vision metadata persisted correctly in MongoDB
  // --------------------------------------------------------------------------
  it('6. should persist complete structured vision metadata accurately in MongoDB', async () => {
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);

    await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    const persisted = await Report.findById(reportWithImageId);
    const v = persisted.aiMetadata.vision;
    expect(v.status).toBe('completed');
    expect(v.summary).toBe(mockVisionAnalysis.summary);
    expect(v.relevance).toBe('RELEVANT');
    expect(v.detectedIssue).toBe('pothole');
    expect(v.suggestedCategory).toBe('roads');
    expect(v.categoryMatchesReport).toBe(true);
    expect(v.contradictionDetected).toBe(false);
    expect(v.attributes.length).toBe(2);
    expect(v.quality.usability).toBe('USABLE');
    expect(v.quality.isBlurry).toBe(false);
    expect(v.confidence).toBe(0.92);
    expect(v.model).toBe('llava:7b');
    expect(v.promptVersion).toBe('vision-v1');
    expect(v.analyzedAt).toBeInstanceOf(Date);
  });

  // --------------------------------------------------------------------------
  // Test 7: Existing CivicFix metadata remains intact
  // --------------------------------------------------------------------------
  it('7. should preserve existing CivicFix metadata completely when running Vision analysis', async () => {
    // First, set up existing CivicFix metadata on the report
    await Report.findByIdAndUpdate(reportWithImageId, {
      $set: {
        'aiMetadata.status': 'completed',
        'aiMetadata.civicfix': {
          recommendation: 'PROCEED',
          finalReason: 'Evidence is sufficient',
          category: 'Roads/Potholes'
        }
      }
    });

    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    expect(res.status).toBe(200);

    const persisted = await Report.findById(reportWithImageId);
    // CivicFix metadata must remain intact
    expect(persisted.aiMetadata.civicfix).toBeDefined();
    expect(persisted.aiMetadata.civicfix.recommendation).toBe('PROCEED');
    expect(persisted.aiMetadata.civicfix.category).toBe('Roads/Potholes');
    // Vision metadata must also be populated
    expect(persisted.aiMetadata.vision.status).toBe('completed');
  });

  // --------------------------------------------------------------------------
  // Test 8: Report category remains unchanged (Taxonomy Rule)
  // --------------------------------------------------------------------------
  it('8. should NEVER overwrite citizen-selected Report.category even if Vision suggests another category', async () => {
    const divergentVision = {
      ...mockVisionAnalysis,
      suggested_category: 'drainage', // Divergent from citizen's 'roads' category
      category_matches_report: false
    };
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(divergentVision);

    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    expect(res.status).toBe(200);

    const persisted = await Report.findById(reportWithImageId);
    // Citizen category MUST remain 'roads'
    expect(persisted.category).toBe('roads');
    // Vision metadata records the suggested category for evidentiary review
    expect(persisted.aiMetadata.vision.suggestedCategory).toBe('drainage');
    expect(persisted.aiMetadata.vision.categoryMatchesReport).toBe(false);
  });

  // --------------------------------------------------------------------------
  // Test 9: Report status remains unchanged (Lifecycle Rule)
  // --------------------------------------------------------------------------
  it('9. should NEVER alter Report.status during Vision AI analysis', async () => {
    jest.spyOn(aiService, 'analyzeReportVision').mockResolvedValue(mockVisionAnalysis);

    await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ analysisType: 'vision' });

    const persisted = await Report.findById(reportWithImageId);
    expect(persisted.status).toBe('submitted');
  });

  // --------------------------------------------------------------------------
  // Test 10: Backward compatibility with existing CivicFix analyze flow
  // --------------------------------------------------------------------------
  it('10. should maintain 100% backward compatibility when analysisType is omitted (defaults to CivicFix)', async () => {
    const mockCivicFixResponse = {
      success: true,
      analysis: {
        recommendation: 'PROCEED',
        final_reason: 'Valid civic complaint',
        category: 'Roads/Potholes'
      },
      classification: {
        category: 'roads',
        confidence: 0.95,
        normalizedDescription: 'Pothole defect',
        attributes: {},
        model: 'llama3.2:3b',
        promptVersion: 'classification-v1'
      }
    };
    jest.spyOn(aiService, 'analyzeReportWithCivicFix').mockResolvedValue(mockCivicFixResponse);

    // Call without body or analysisType
    const res = await request(app)
      .post(`/api/reports/${reportWithImageId}/analyze`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({});

    expect(res.status).toBe(200);
    expect(aiService.analyzeReportWithCivicFix).toHaveBeenCalled();

    const persisted = await Report.findById(reportWithImageId);
    expect(persisted.aiMetadata.civicfix).toBeDefined();
    expect(persisted.aiMetadata.civicfix.recommendation).toBe('PROCEED');
  });
});
