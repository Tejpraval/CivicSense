const request = require('supertest');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const IncidentAudit = require('../src/models/IncidentAudit');
const aiService = require('../src/services/aiService');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const { PRIVATE_RESOLUTION_UPLOAD_DIR } = require('../src/middleware/upload');

let VALID_PNG_BUFFER;
let VALID_JPEG_BUFFER;

const getErrorMessage = (res) => {
  return (
    res.body?.message ||
    res.body?.error ||
    (Array.isArray(res.body?.details) ? res.body.details[0] : res.body?.details) ||
    ''
  );
};

beforeAll(async () => {
  await connectTestDB();
  VALID_PNG_BUFFER = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 128, b: 255 } }
  })
    .png()
    .toBuffer();

  VALID_JPEG_BUFFER = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 255, g: 128, b: 0 } }
  })
    .jpeg()
    .toBuffer();
});

afterEach(async () => {
  await clearTestDB();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await disconnectTestDB();
  // Cleanup test uploads in private resolution dir
  if (fs.existsSync(PRIVATE_RESOLUTION_UPLOAD_DIR)) {
    const files = fs.readdirSync(PRIVATE_RESOLUTION_UPLOAD_DIR);
    for (const f of files) {
      if (f.startsWith('evidence-') || f.startsWith('test-')) {
        try {
          fs.unlinkSync(path.join(PRIVATE_RESOLUTION_UPLOAD_DIR, f));
        } catch (e) {}
      }
    }
  }
});

describe('M4C.5 — Secure Resolution Evidence Pipeline & Vision-Assisted Field Verification Suite', () => {
  let citizenUser, citizenToken;
  let assignedWorker, workerToken1;
  let unassignedWorker, workerToken2;
  let supervisorUser, supervisorToken;
  let authorityUser, authorityToken;
  let adminUser, adminToken;
  let testReport, testIncident, testAssignment;

  beforeEach(async () => {
    // 1. Users
    citizenUser = await User.create({
      name: 'Jane Citizen',
      email: 'jane.citizen@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'jane.citizen@example.com',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    assignedWorker = await User.create({
      name: 'Bob Worker 1',
      email: 'worker1@cityworks.gov',
      password: 'Password123',
      role: 'field_worker'
    });
    const resW1 = await request(app).post('/api/auth/login').send({
      email: 'worker1@cityworks.gov',
      password: 'Password123'
    });
    workerToken1 = resW1.body.data.token;

    unassignedWorker = await User.create({
      name: 'Charlie Worker 2',
      email: 'worker2@cityworks.gov',
      password: 'Password123',
      role: 'field_worker'
    });
    const resW2 = await request(app).post('/api/auth/login').send({
      email: 'worker2@cityworks.gov',
      password: 'Password123'
    });
    workerToken2 = resW2.body.data.token;

    supervisorUser = await User.create({
      name: 'Sarah Supervisor',
      email: 'supervisor.sarah@cityworks.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'supervisor.sarah@cityworks.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    authorityUser = await User.create({
      name: 'Arthur Authority',
      email: 'officer.arthur@citygov.org',
      password: 'Password123',
      role: 'authority'
    });
    const resAuth = await request(app).post('/api/auth/login').send({
      email: 'officer.arthur@citygov.org',
      password: 'Password123'
    });
    authorityToken = resAuth.body.data.token;

    adminUser = await User.create({
      name: 'Admin Chief',
      email: 'admin.chief@citygov.org',
      password: 'Password123',
      role: 'admin'
    });
    const resAdm = await request(app).post('/api/auth/login').send({
      email: 'admin.chief@citygov.org',
      password: 'Password123'
    });
    adminToken = resAdm.body.data.token;

    // 2. Test Report
    testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: 'CS-20260926-R100',
      title: 'Water main rupture flooding street',
      description: 'Clean municipal water pipe ruptured under pedestrian pavement.',
      category: 'water',
      location: {
        address: '14th Cross, 5th Main, Sector 3, HSR Layout',
        coordinates: { latitude: 12.9116, longitude: 77.6389 },
        geo: { type: 'Point', coordinates: [77.6389, 12.9116] }
      },
      status: 'in_progress'
    });

    // 3. Test Incident
    testIncident = await Incident.create({
      referenceId: 'INC-2026-0042',
      title: 'Water pipe rupture at Sector 3',
      category: 'water',
      status: 'in_progress',
      priority: 'high',
      location: {
        address: '14th Cross, 5th Main, Sector 3, HSR Layout',
        coordinates: { latitude: 12.9116, longitude: 77.6389 },
        geo: { type: 'Point', coordinates: [77.6389, 12.9116] }
      },
      primaryReportId: testReport._id,
      reportIds: [testReport._id],
      assignedDepartment: 'Water Supply Board',
      createdBy: authorityUser._id
    });

    // 4. Test Assignment
    testAssignment = await Assignment.create({
      assignmentReferenceId: 'ASN-2026-0042',
      incidentId: testIncident._id,
      department: 'Water Supply Board',
      assignedWorkerId: assignedWorker._id,
      assignedBy: authorityUser._id,
      priority: 'high',
      status: 'in_progress',
      instructions: 'Excavate 2x2m section, replace damaged PVC connector, backfill with sand.',
      acceptedAt: new Date(Date.now() - 3600000),
      startedAt: new Date(Date.now() - 3000000)
    });

    testIncident.activeAssignmentId = testAssignment._id;
    await testIncident.save();
  });

  describe('1. Draft Evidence Upload & Ingestion Security', () => {
    it('rejects unauthenticated upload requests with 401', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'sample.png');

      expect(res.status).toBe(401);
    });

    it('rejects unauthorized field workers with 403', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken2}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'sample.png');

      expect(res.status).toBe(403);
      expect(getErrorMessage(res)).toMatch(/assigned to you/i);
    });

    it('rejects citizens and supervisors from uploading evidence with 403', async () => {
      const resCit = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'sample.png');
      expect(resCit.status).toBe(403);

      const resSup = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'sample.png');
      expect(resSup.status).toBe(403);
    });

    it('rejects upload with missing or invalid evidence type', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'invalid_type')
        .attach('images', VALID_PNG_BUFFER, 'sample.png');

      expect(res.status).toBe(400);
      expect(getErrorMessage(res)).toMatch(/before|after/i);
    });

    it('rejects upload with no images attached', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before');

      expect(res.status).toBe(400);
      expect(getErrorMessage(res)).toMatch(/image/i);
    });

    it('rejects non-image fake payload disguised as image (magic bytes check)', async () => {
      const fakeBuffer = Buffer.from('PLAIN_TEXT_CONTENT_NOT_AN_IMAGE');
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', fakeBuffer, 'fake.png');

      expect(res.status).toBe(400);
      expect(getErrorMessage(res)).toMatch(/invalid|signature|binary|format|file upload error/i);
    });

    it('successfully uploads valid before evidence and sanitizes image into private storage', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .field('caption', 'Pipe before starting excavation work')
        .attach('images', VALID_PNG_BUFFER, 'before1.png');

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.uploadedCount).toBe(1);
      expect(res.body.data.evidenceDraft.beforeImages.length).toBe(1);

      const uploadedDescriptor = res.body.data.evidenceDraft.beforeImages[0];
      expect(uploadedDescriptor.filename).toMatch(/\.webp$/);
      expect(uploadedDescriptor.mimeType).toBe('image/webp');
      expect(uploadedDescriptor.caption).toBe('Pipe before starting excavation work');

      // Verify assignment document
      const updatedAssignment = await Assignment.findById(testAssignment._id);
      expect(updatedAssignment.evidenceDraft.beforeImages.length).toBe(1);
      expect(updatedAssignment.evidenceDraft.afterImages.length).toBe(0);
    });

    it('enforces maximum 3 images per type limit', async () => {
      // Upload 2 before images first
      await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'b1.png')
        .attach('images', VALID_PNG_BUFFER, 'b2.png');

      // Attempt to upload 2 more (total 4 > 3)
      const resOverflow = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'b3.png')
        .attach('images', VALID_PNG_BUFFER, 'b4.png');

      expect(resOverflow.status).toBe(400);
      expect(getErrorMessage(resOverflow)).toMatch(/maximum limit of 3|exceed/i);
    });

    it('rejects evidence upload when assignment is not in active state', async () => {
      testAssignment.status = 'work_completed';
      await testAssignment.save();

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'b1.png');

      expect(res.status).toBe(409);
      expect(getErrorMessage(res)).toMatch(/status 'work_completed'|must be 'in_progress'/i);
    });

    it('cleans up written files from private storage when database save fails downstream', async () => {
      const filesBefore = fs.readdirSync(PRIVATE_RESOLUTION_UPLOAD_DIR);

      // Force Assignment.prototype.save to reject
      jest.spyOn(Assignment.prototype, 'save').mockRejectedValueOnce(new Error('Simulated Database Failure'));

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'fail_test.png');

      expect(res.status).toBe(500);

      const filesAfter = fs.readdirSync(PRIVATE_RESOLUTION_UPLOAD_DIR);
      // Verify no orphaned files were left behind
      expect(filesAfter.length).toBe(filesBefore.length);
    });
  });

  describe('2. Draft Image Retrieval & Access Boundary', () => {
    let beforeFilename;

    beforeEach(async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'b1.png');

      beforeFilename = res.body.data.evidenceDraft.beforeImages[0].filename;
    });

    it('allows assigned worker and admin to stream draft image', async () => {
      const resWorker = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(resWorker.status).toBe(200);
      expect(resWorker.headers['content-type']).toMatch(/image\/webp/);
      expect(resWorker.headers['x-content-type-options']).toBe('nosniff');

      const resAdmin = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resAdmin.status).toBe(200);
    });

    it('rejects unauthorized worker and citizen with 403', async () => {
      const resW2 = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${workerToken2}`);

      expect(resW2.status).toBe(403);

      const resCit = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resCit.status).toBe(403);
    });

    it('rejects path traversal attempts with 400', async () => {
      const res = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/..%2f..%2fsecret.txt`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect([400, 404]).toContain(res.status);
    });

    it('returns 404 if filename does not exist in assignment draft', async () => {
      const res = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/non_existent_file.webp`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.status).toBe(404);
    });
  });

  describe('3. Resolution Submission & Option C Versioning Lifecycle', () => {
    let beforeFilename, afterFilename;

    beforeEach(async () => {
      // 1. Upload before image
      const resBefore = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'before.png');
      beforeFilename = resBefore.body.data.evidenceDraft.beforeImages[0].filename;

      // 2. Upload after image
      const resAfter = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'after')
        .attach('images', VALID_JPEG_BUFFER, 'after.jpg');
      afterFilename = resAfter.body.data.evidenceDraft.afterImages[0].filename;
    });

    it('submits resolution, transfers draft into currentSubmission, and clears evidenceDraft', async () => {
      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Excavated 2x2m section, replaced damaged PVC connector, backfilled with sand.'
        });

      expect(submitRes.status).toBe(201);
      expect(submitRes.body.success).toBe(true);

      const resolutionData = submitRes.body.data.resolution;
      expect(resolutionData.currentCycle).toBe(1);
      expect(resolutionData.verificationStatus).toBe('pending_supervisor');
      expect(resolutionData.currentSubmission.summary).toBe(
        'Excavated 2x2m section, replaced damaged PVC connector, backfilled with sand.'
      );
      expect(resolutionData.currentSubmission.beforeImages.length).toBe(1);
      expect(resolutionData.currentSubmission.afterImages.length).toBe(1);
      expect(resolutionData.currentSubmission.beforeImages[0].url).toBe(
        `/api/resolutions/${resolutionData._id}/images/${beforeFilename}`
      );
      expect(resolutionData.currentSubmission.afterImages[0].url).toBe(
        `/api/resolutions/${resolutionData._id}/images/${afterFilename}`
      );

      // Verify Assignment evidenceDraft is cleared and status is work_completed
      const updatedAssignment = await Assignment.findById(testAssignment._id);
      expect(updatedAssignment.status).toBe('work_completed');
      expect(updatedAssignment.evidenceDraft.beforeImages.length).toBe(0);
      expect(updatedAssignment.evidenceDraft.afterImages.length).toBe(0);

      // Compatibility fallback: legacy draft URL /api/assignments/:id/evidence/:filename streams submitted evidence
      const legacyDraftRes = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${workerToken1}`);
      expect(legacyDraftRes.status).toBe(200);
      expect(legacyDraftRes.headers['content-type']).toMatch(/image\/webp/);

      // Verify unassociated filename returns 404
      const unknownRes = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/unknown-not-found.webp`)
        .set('Authorization', `Bearer ${workerToken1}`);
      expect(unknownRes.status).toBe(404);

      // Verify submitted image retrieval works via GET /api/resolutions/:id/images/:filename
      const subImageRes = await request(app)
        .get(`/api/resolutions/${resolutionData._id}/images/${beforeFilename}`)
        .set('Authorization', `Bearer ${workerToken1}`);
      expect(subImageRes.status).toBe(200);
      expect(subImageRes.headers['content-type']).toMatch(/image\/webp/);

      const supImageRes = await request(app)
        .get(`/api/resolutions/${resolutionData._id}/images/${afterFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(supImageRes.status).toBe(200);
    });

    it('supports rejection rework cycle (Option C archiving and cycle increment)', async () => {
      // 1. Submit Cycle 1
      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Cycle 1 Work Summary'
        });
      const resolutionId = submitRes.body.data.resolution._id;

      // 2. Supervisor rejects resolution
      const rejectRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          reason: 'Pipe connector sealing not tight enough, rework required.'
        });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.resolution.verificationStatus).toBe('rejected_by_supervisor');

      // Verify history archiving
      const rejectedResolution = await Resolution.findById(resolutionId);
      expect(rejectedResolution.submissionHistory.length).toBe(1);
      expect(rejectedResolution.submissionHistory[0].cycle).toBe(1);
      expect(rejectedResolution.submissionHistory[0].summary).toBe('Cycle 1 Work Summary');
      expect(rejectedResolution.submissionHistory[0].rejectionReason).toBe(
        'Pipe connector sealing not tight enough, rework required.'
      );
      expect(rejectedResolution.submissionHistory[0].beforeImages[0].filename).toBe(beforeFilename);

      // Verify Assignment is now rework_required
      const reworkAssignment = await Assignment.findById(testAssignment._id);
      expect(reworkAssignment.status).toBe('rework_required');
      expect(reworkAssignment.evidenceDraft.beforeImages.length).toBe(0);

      // 3. Worker uploads new after evidence for Cycle 2
      const newAfterUpload = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'after')
        .field('caption', 'Replaced sealing with industrial gasket')
        .attach('images', VALID_JPEG_BUFFER, 'cycle2_after.jpg');

      const cycle2AfterFilename = newAfterUpload.body.data.evidenceDraft.afterImages[0].filename;

      // 4. Worker submits Cycle 2 resolution
      const submit2Res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Replaced sealing with industrial grade gasket and verified pressure.'
        });

      expect(submit2Res.status).toBe(201);
      const res2Data = submit2Res.body.data.resolution;
      expect(res2Data.currentCycle).toBe(2);
      expect(res2Data.verificationStatus).toBe('pending_supervisor');
      expect(res2Data.currentSubmission.summary).toBe(
        'Replaced sealing with industrial grade gasket and verified pressure.'
      );
      expect(res2Data.currentSubmission.afterImages[0].filename).toBe(cycle2AfterFilename);

      // 5. Verify historical Cycle 1 image is still accessible
      const histRes = await request(app)
        .get(`/api/resolutions/${resolutionId}/images/${beforeFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(histRes.status).toBe(200);

      // 6. Verify Cycle 2 image is accessible
      const cycle2Res = await request(app)
        .get(`/api/resolutions/${resolutionId}/images/${cycle2AfterFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(cycle2Res.status).toBe(200);
    });
  });

  describe('4. Vision AI Comparative Assessment & Advisory Invariants', () => {
    let resolutionId;

    beforeEach(async () => {
      // Upload evidence and submit
      await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'before')
        .attach('images', VALID_PNG_BUFFER, 'before.png');

      await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .field('type', 'after')
        .attach('images', VALID_JPEG_BUFFER, 'after.jpg');

      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Repaired burst water pipe and backfilled pavement.'
        });

      resolutionId = submitRes.body.data.resolution._id;
    });

    it('rejects field workers and citizens from triggering vision analysis with 403', async () => {
      const resWorker = await request(app)
        .post(`/api/resolutions/${resolutionId}/analyze-vision`)
        .set('Authorization', `Bearer ${workerToken1}`);
      expect(resWorker.status).toBe(403);

      const resCit = await request(app)
        .post(`/api/resolutions/${resolutionId}/analyze-vision`)
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(resCit.status).toBe(403);
    });

    it('executes vision comparative analysis and attaches advisory result to currentSubmission', async () => {
      jest.spyOn(aiService, 'compareResolutionEvidence').mockResolvedValue({
        status: 'completed',
        summary: 'Photo comparison confirms burst water pipe has been replaced and trench is backfilled.',
        detectedIssue: 'Water pipe rupture',
        detectedFix: 'PVC pipe replacement and backfill',
        isPlausibleFix: true,
        confidence: 0.91,
        contradictionDetected: false,
        contradictionReason: null,
        quality: {
          usability: 'USABLE',
          isBlurry: false,
          isLowLight: false,
          isObstructed: false,
          qualityNotes: null
        },
        relevance: 'RELEVANT',
        model: 'llava:7b',
        promptVersion: 'm4c5-resolution-v1',
        analyzedAt: new Date()
      });

      const res = await request(app)
        .post(`/api/resolutions/${resolutionId}/analyze-vision`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.aiVerificationAssistance.status).toBe('completed');
      expect(res.body.data.aiVerificationAssistance.isPlausibleFix).toBe(true);
      expect(res.body.data.aiVerificationAssistance.confidence).toBe(0.91);

      // Verify DB persistence
      const savedRes = await Resolution.findById(resolutionId);
      expect(savedRes.currentSubmission.aiVerificationAssistance.status).toBe('completed');
      expect(savedRes.currentSubmission.aiVerificationAssistance.isPlausibleFix).toBe(true);

      // Verify AI did NOT auto-verify or close incident
      expect(savedRes.verificationStatus).toBe('pending_supervisor');
      const inc = await Incident.findById(testIncident._id);
      expect(inc.status).toBe('in_progress');
    });

    it('gracefully handles vision AI service failure without blocking supervisor review', async () => {
      jest.spyOn(aiService, 'compareResolutionEvidence').mockResolvedValue({
        status: 'failed',
        summary: 'Vision service unavailable',
        error: 'Connection to AI service failed'
      });

      const res = await request(app)
        .post(`/api/resolutions/${resolutionId}/analyze-vision`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.aiVerificationAssistance.status).toBe('failed');

      // Supervisor can still verify manually
      const verifyRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          notes: 'Manually verified on site despite AI service outage.'
        });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.resolution.verificationStatus).toBe('verified');
      expect(verifyRes.body.data.resolution.closureStatus).toBe('open');
      const inc = await Incident.findById(testIncident._id);
      expect(inc.status).toBe('resolved');
    });
  });
});
