const request = require('supertest');
const path = require('path');
const { Readable } = require('stream');
const sharp = require('sharp');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const Report = require('../src/models/Report');
const aiService = require('../src/services/aiService');
const storageService = require('../src/services/storage');
const S3StorageProvider = require('../src/services/storage/s3StorageProvider');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand
} = require('@aws-sdk/client-s3');

/**
 * Creates an in-memory S3 test double simulating the AWS S3 SDK v3 client.
 */
const createMockS3Client = () => {
  const store = new Map();
  const calls = [];
  let nextGetError = null;

  const client = {
    store,
    calls,
    setGetError: (err) => {
      nextGetError = err;
    },
    send: jest.fn(async (command) => {
      calls.push(command);

      if (command instanceof PutObjectCommand) {
        const { Bucket, Key, Body, ContentType } = command.input;
        store.set(`${Bucket}/${Key}`, {
          body: Buffer.isBuffer(Body) ? Body : Buffer.from(Body),
          contentType: ContentType || 'image/webp'
        });
        return { $metadata: { httpStatusCode: 200 } };
      }

      if (command instanceof GetObjectCommand) {
        if (nextGetError) {
          const err = nextGetError;
          nextGetError = null;
          throw err;
        }

        const { Bucket, Key } = command.input;
        const entry = store.get(`${Bucket}/${Key}`);
        if (!entry) {
          const err = new Error('NoSuchKey: The specified key does not exist.');
          err.name = 'NoSuchKey';
          err.$metadata = { httpStatusCode: 404 };
          throw err;
        }
        return {
          Body: Readable.from(entry.body),
          ContentType: entry.contentType,
          ContentLength: entry.body.length,
          $metadata: { httpStatusCode: 200 }
        };
      }

      if (command instanceof DeleteObjectCommand) {
        const { Bucket, Key } = command.input;
        store.delete(`${Bucket}/${Key}`);
        return { $metadata: { httpStatusCode: 204 } };
      }

      throw new Error(`Unhandled mock command: ${command.constructor.name}`);
    })
  };

  return client;
};

describe('Resolution Evidence Retrieval & S3 Vision AI Regression Suite', () => {
  let sampleImageBuffer;
  let mockS3Client;
  let testS3Provider;
  let originalFetch;
  const testBucket = 'civicsense-evidence-private';

  let workerUser, workerToken;
  let otherWorkerUser, otherWorkerToken;
  let supervisorUser, supervisorToken;
  let adminUser, adminToken;
  let citizenOwnerUser, citizenOwnerToken;
  let citizenOtherUser, citizenOtherToken;

  let testIncident;
  let testAssignment;
  let testReport;

  beforeAll(async () => {
    await connectTestDB();
    originalFetch = global.fetch;

    sampleImageBuffer = await sharp({
      create: {
        width: 120,
        height: 120,
        channels: 4,
        background: { r: 50, g: 150, b: 220, alpha: 1 }
      }
    })
      .webp({ quality: 80 })
      .toBuffer();
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    storageService.resetStorageProvider(null);
    await disconnectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
    mockS3Client = createMockS3Client();
    testS3Provider = new S3StorageProvider({
      s3Client: mockS3Client,
      bucket: testBucket,
      region: 'us-east-1'
    });
    storageService.resetStorageProvider(testS3Provider);

    process.env.AI_SERVICE_URL = 'http://localhost:8000/api/v1';
    process.env.AI_SERVICE_TOKEN = 'test-ai-token-2026';

    // 1. Provision Field Worker (Assigned)
    const resWorker = await request(app).post('/api/auth/register').send({
      name: 'Assigned Field Worker',
      email: 'worker.assigned@test.com',
      password: 'Password123'
    });
    workerUser = await User.findByIdAndUpdate(
      resWorker.body.data.user._id || resWorker.body.data.user.id,
      { role: 'field_worker', approvalStatus: 'approved', department: 'water_sewage' },
      { returnDocument: 'after' }
    );
    const loginWorker = await request(app).post('/api/auth/login').send({
      email: 'worker.assigned@test.com',
      password: 'Password123'
    });
    workerToken = loginWorker.body.data.token;

    // 2. Provision Other Field Worker
    const resOtherWorker = await request(app).post('/api/auth/register').send({
      name: 'Other Field Worker',
      email: 'worker.other@test.com',
      password: 'Password123'
    });
    otherWorkerUser = await User.findByIdAndUpdate(
      resOtherWorker.body.data.user._id || resOtherWorker.body.data.user.id,
      { role: 'field_worker', approvalStatus: 'approved', department: 'roads_transport' },
      { returnDocument: 'after' }
    );
    const loginOtherWorker = await request(app).post('/api/auth/login').send({
      email: 'worker.other@test.com',
      password: 'Password123'
    });
    otherWorkerToken = loginOtherWorker.body.data.token;

    // 3. Provision Supervisor
    const resSup = await request(app).post('/api/auth/register').send({
      name: 'Supervisor User',
      email: 'supervisor@test.com',
      password: 'Password123'
    });
    supervisorUser = await User.findByIdAndUpdate(
      resSup.body.data.user._id || resSup.body.data.user.id,
      { role: 'supervisor', department: 'water_sewage' },
      { returnDocument: 'after' }
    );
    const loginSup = await request(app).post('/api/auth/login').send({
      email: 'supervisor@test.com',
      password: 'Password123'
    });
    supervisorToken = loginSup.body.data.token;

    // 4. Provision Admin
    const resAdmin = await request(app).post('/api/auth/register').send({
      name: 'Admin User',
      email: 'admin@test.com',
      password: 'Password123'
    });
    adminUser = await User.findByIdAndUpdate(
      resAdmin.body.data.user._id || resAdmin.body.data.user.id,
      { role: 'admin' },
      { returnDocument: 'after' }
    );
    const loginAdmin = await request(app).post('/api/auth/login').send({
      email: 'admin@test.com',
      password: 'Password123'
    });
    adminToken = loginAdmin.body.data.token;

    // 5. Provision Citizen Owner (linked report)
    const resCitOwner = await request(app).post('/api/auth/register').send({
      name: 'Citizen Owner',
      email: 'citizen.owner@test.com',
      password: 'Password123'
    });
    citizenOwnerUser = resCitOwner.body.data.user;
    citizenOwnerToken = resCitOwner.body.data.token;

    // 6. Provision Citizen Other (no linked report)
    const resCitOther = await request(app).post('/api/auth/register').send({
      name: 'Citizen Other',
      email: 'citizen.other@test.com',
      password: 'Password123'
    });
    citizenOtherUser = resCitOther.body.data.user;
    citizenOtherToken = resCitOther.body.data.token;

    // 1. Create Linked Citizen Report first
    testReport = await Report.create({
      userId: citizenOwnerUser._id || citizenOwnerUser.id,
      referenceId: 'REP-REG-001',
      title: 'Water Main Break on 5th Street',
      description: 'Severe water leak flooding the roadway.',
      category: 'water',
      location: {
        address: '500 5th Street',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      status: 'in_progress'
    });

    // 2. Create Incident with required fields
    testIncident = await Incident.create({
      referenceId: 'INC-2026-9042',
      title: 'Water Main Break on 5th Street',
      description: 'Severe water leak flooding the roadway.',
      category: 'water',
      priority: 'high',
      status: 'in_progress',
      department: 'water_sewage',
      assignedDepartment: 'water_sewage',
      primaryReportId: testReport._id,
      reportIds: [testReport._id],
      createdBy: supervisorUser._id,
      location: {
        address: '500 5th Street',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      }
    });

    // Link report to incident
    testReport.incidentId = testIncident._id;
    await testReport.save();

    // 3. Create Active Assignment assigned to workerUser
    testAssignment = await Assignment.create({
      assignmentReferenceId: 'ASN-2026-9042',
      incidentId: testIncident._id,
      assignedWorkerId: workerUser._id,
      assignedBy: supervisorUser._id,
      department: 'water_sewage',
      priority: 'high',
      status: 'in_progress',
      instructions: 'Excavate and repair the cracked pipe.',
      acceptedAt: new Date(Date.now() - 3600000),
      startedAt: new Date(Date.now() - 3000000),
      evidenceDraft: {
        beforeImages: [],
        afterImages: []
      }
    });

    testIncident.activeAssignmentId = testAssignment._id;
    await testIncident.save();
  });

  describe('Fix 1 & Fix 2: Evidence URLs & Secure Retrieval Lifecycle', () => {
    it('1. Newly submitted resolution images receive canonical resolution URLs', async () => {
      // Worker uploads before and after evidence
      const uploadBefore = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'before')
        .attach('images', sampleImageBuffer, 'before_pipe.webp');
      expect(uploadBefore.status).toBe(201);
      const beforeFilename = uploadBefore.body.data.evidenceDraft.beforeImages[0].filename;

      const uploadAfter = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'after')
        .attach('images', sampleImageBuffer, 'after_pipe.webp');
      expect(uploadAfter.status).toBe(201);
      const afterFilename = uploadAfter.body.data.evidenceDraft.afterImages[0].filename;

      // Submit resolution
      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced ruptured iron pipe with PVC coupling and restored pavement.'
        });

      expect(submitRes.status).toBe(201);
      const resolution = submitRes.body.data.resolution;

      // Verify canonical resolution endpoint on both root arrays and currentSubmission
      expect(resolution.beforeImages[0].url).toBe(
        `/api/resolutions/${resolution._id}/images/${beforeFilename}`
      );
      expect(resolution.afterImages[0].url).toBe(
        `/api/resolutions/${resolution._id}/images/${afterFilename}`
      );
      expect(resolution.currentSubmission.beforeImages[0].url).toBe(
        `/api/resolutions/${resolution._id}/images/${beforeFilename}`
      );
      expect(resolution.currentSubmission.afterImages[0].url).toBe(
        `/api/resolutions/${resolution._id}/images/${afterFilename}`
      );

      // Verify draft evidence is cleared on Assignment
      const updatedAssignment = await Assignment.findById(testAssignment._id);
      expect(updatedAssignment.status).toBe('work_completed');
      expect(updatedAssignment.evidenceDraft.beforeImages.length).toBe(0);
      expect(updatedAssignment.evidenceDraft.afterImages.length).toBe(0);
    });

    it('2. Existing resolutions with legacy draft URLs can retrieve submitted evidence after draft cleanup', async () => {
      const beforeFilename = 'evidence-legacy-before-001.webp';
      const afterFilename = 'evidence-legacy-after-001.webp';

      // Save images directly in mock S3 under private/resolutions
      mockS3Client.store.set(`${testBucket}/private/resolutions/${beforeFilename}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });
      mockS3Client.store.set(`${testBucket}/private/resolutions/${afterFilename}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      // Legacy resolution with legacy draft URLs and cleared assignment draft
      const legacyResolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: workerUser._id,
        summary: 'Legacy work completed',
        beforeImages: [
          {
            url: `/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`,
            filename: beforeFilename,
            mimeType: 'image/webp'
          }
        ],
        afterImages: [
          {
            url: `/api/assignments/${testAssignment._id}/evidence/${afterFilename}`,
            filename: afterFilename,
            mimeType: 'image/webp'
          }
        ],
        currentCycle: 1,
        currentSubmission: {
          cycle: 1,
          summary: 'Legacy work completed',
          beforeImages: [
            {
              url: `/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`,
              filename: beforeFilename,
              mimeType: 'image/webp'
            }
          ],
          afterImages: [
            {
              url: `/api/assignments/${testAssignment._id}/evidence/${afterFilename}`,
              filename: afterFilename,
              mimeType: 'image/webp'
            }
          ],
          submittedAt: new Date()
        },
        verificationStatus: 'pending_supervisor'
      });

      // Worker requests legacy draft URL: should locate resolution and stream object
      const workerReq = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${workerToken}`);
      expect(workerReq.status).toBe(200);
      expect(workerReq.headers['content-type']).toMatch(/image\/webp/);

      // Supervisor requests legacy draft URL: should also succeed
      const supReq = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${afterFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(supReq.status).toBe(200);
      expect(supReq.headers['content-type']).toMatch(/image\/webp/);
    });

    it('3. Authorized citizens can retrieve images for their own linked reports', async () => {
      const beforeFilename = 'evidence-citizen-linked-before.webp';
      const afterFilename = 'evidence-citizen-linked-after.webp';

      mockS3Client.store.set(`${testBucket}/private/resolutions/${beforeFilename}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });
      mockS3Client.store.set(`${testBucket}/private/resolutions/${afterFilename}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: workerUser._id,
        summary: 'Repair verified for citizen',
        beforeImages: [
          {
            url: `/api/resolutions/dummy/images/${beforeFilename}`,
            filename: beforeFilename,
            mimeType: 'image/webp'
          }
        ],
        afterImages: [
          {
            url: `/api/resolutions/dummy/images/${afterFilename}`,
            filename: afterFilename,
            mimeType: 'image/webp'
          }
        ],
        currentCycle: 1,
        verificationStatus: 'pending_supervisor'
      });

      // Canonical resolution endpoint with citizenOwnerToken
      const citRes = await request(app)
        .get(`/api/resolutions/${resolution._id}/images/${beforeFilename}`)
        .set('Authorization', `Bearer ${citizenOwnerToken}`);
      expect(citRes.status).toBe(200);
      expect(citRes.headers['content-type']).toMatch(/image\/webp/);

      // Legacy assignment evidence route with citizenOwnerToken (linked incident ownership)
      const citLegacyRes = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${afterFilename}`)
        .set('Authorization', `Bearer ${citizenOwnerToken}`);
      expect(citLegacyRes.status).toBe(200);
      expect(citLegacyRes.headers['content-type']).toMatch(/image\/webp/);
    });

    it("4. Citizens cannot retrieve images for another citizen's report", async () => {
      const beforeFilename = 'evidence-unauthorized-citizen.webp';

      mockS3Client.store.set(`${testBucket}/private/resolutions/${beforeFilename}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: workerUser._id,
        summary: 'Repair for incident 1',
        beforeImages: [
          {
            url: `/api/resolutions/dummy/images/${beforeFilename}`,
            filename: beforeFilename,
            mimeType: 'image/webp'
          }
        ],
        afterImages: [],
        currentCycle: 1,
        verificationStatus: 'pending_supervisor'
      });

      // CitizenOther has no linked report for testIncident
      const unauthCitRes = await request(app)
        .get(`/api/resolutions/${resolution._id}/images/${beforeFilename}`)
        .set('Authorization', `Bearer ${citizenOtherToken}`);
      expect(unauthCitRes.status).toBe(403);
      expect(unauthCitRes.body.error).toContain('Access denied');

      const unauthCitLegacy = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${citizenOtherToken}`);
      expect(unauthCitLegacy.status).toBe(403);
      expect(unauthCitLegacy.body.error).toContain('Access denied');
    });

    it('5. Existing authorized staff access continues to work', async () => {
      const testFile = 'evidence-staff-access.webp';

      mockS3Client.store.set(`${testBucket}/private/resolutions/${testFile}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: workerUser._id,
        summary: 'Staff access test',
        beforeImages: [
          {
            url: `/api/resolutions/dummy/images/${testFile}`,
            filename: testFile,
            mimeType: 'image/webp'
          }
        ],
        afterImages: [],
        currentCycle: 1,
        verificationStatus: 'pending_supervisor'
      });

      // Supervisor access
      const supRes = await request(app)
        .get(`/api/resolutions/${resolution._id}/images/${testFile}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(supRes.status).toBe(200);

      // Admin access
      const adminRes = await request(app)
        .get(`/api/resolutions/${resolution._id}/images/${testFile}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);

      // Other worker (unassigned and not submitter) denied
      const otherWorkerRes = await request(app)
        .get(`/api/resolutions/${resolution._id}/images/${testFile}`)
        .set('Authorization', `Bearer ${otherWorkerToken}`);
      expect(otherWorkerRes.status).toBe(403);
    });

    it('6. Unknown filenames and images not belonging to the resolution are rejected', async () => {
      const existingFile = 'evidence-in-res.webp';
      mockS3Client.store.set(`${testBucket}/private/resolutions/${existingFile}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: workerUser._id,
        summary: 'Rejection test',
        beforeImages: [
          {
            url: `/api/resolutions/dummy/images/${existingFile}`,
            filename: existingFile,
            mimeType: 'image/webp'
          }
        ],
        afterImages: [],
        currentCycle: 1,
        verificationStatus: 'pending_supervisor'
      });

      // Unrelated filename not attached to resolution
      const resUnknown = await request(app)
        .get(`/api/resolutions/${resolution._id}/images/foreign-unrelated-file.webp`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resUnknown.status).toBe(404);
      expect(resUnknown.body.error).toContain('Image not associated');

      const legacyUnknown = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/foreign-unrelated-file.webp`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(legacyUnknown.status).toBe(404);

      // Path traversal
      const resTraversal = await request(app)
        .get(`/api/resolutions/${resolution._id}/images/..%2F..%2Fetc%2Fpasswd`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resTraversal.status).toBe(400);
    });

    it('7. Existing evidence upload and draft retrieval behavior remains intact', async () => {
      // 1. Worker uploads draft evidence
      const uploadRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'before')
        .attach('images', sampleImageBuffer, 'draft_sample.webp');
      expect(uploadRes.status).toBe(201);
      const draftFilename = uploadRes.body.data.evidenceDraft.beforeImages[0].filename;

      // 2. Assigned worker can stream draft evidence
      const workerDraftStream = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${draftFilename}`)
        .set('Authorization', `Bearer ${workerToken}`);
      expect(workerDraftStream.status).toBe(200);

      // 3. Supervisor can view in-progress draft evidence
      const supDraftStream = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${draftFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(supDraftStream.status).toBe(200);

      // 4. Citizens CANNOT view in-progress draft evidence
      const citDraftStream = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${draftFilename}`)
        .set('Authorization', `Bearer ${citizenOwnerToken}`);
      expect(citDraftStream.status).toBe(403);
      expect(citDraftStream.body.error).toContain('Access denied');

      // 5. Unassigned worker CANNOT view in-progress draft evidence
      const otherWorkerDraft = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${draftFilename}`)
        .set('Authorization', `Bearer ${otherWorkerToken}`);
      expect(otherWorkerDraft.status).toBe(403);
    });
  });

  describe('Fix 3: Vision AI S3 Streaming & Graceful Degradation', () => {
    it('8. S3-backed Vision AI comparison loads actual image bytes through the storage abstraction', async () => {
      const beforeFilename = 's3-vision-before.webp';
      const afterFilename = 's3-vision-after.webp';

      // Seed S3 mock with valid image bytes
      mockS3Client.store.set(`${testBucket}/private/resolutions/${beforeFilename}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });
      mockS3Client.store.set(`${testBucket}/private/resolutions/${afterFilename}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: workerUser._id,
        summary: 'Fixed broken underground conduit',
        beforeImages: [
          {
            url: `/api/resolutions/dummy/images/${beforeFilename}`,
            filename: beforeFilename,
            mimeType: 'image/webp'
          }
        ],
        afterImages: [
          {
            url: `/api/resolutions/dummy/images/${afterFilename}`,
            filename: afterFilename,
            mimeType: 'image/webp'
          }
        ],
        currentCycle: 1,
        currentSubmission: {
          cycle: 1,
          summary: 'Fixed broken underground conduit',
          beforeImages: [
            {
              url: `/api/resolutions/dummy/images/${beforeFilename}`,
              filename: beforeFilename,
              mimeType: 'image/webp'
            }
          ],
          afterImages: [
            {
              url: `/api/resolutions/dummy/images/${afterFilename}`,
              filename: afterFilename,
              mimeType: 'image/webp'
            }
          ],
          submittedAt: new Date()
        },
        verificationStatus: 'pending_supervisor'
      });

      let capturedPayload = null;
      global.fetch = jest.fn(async (url, opts) => {
        if (url.includes('/vision/compare-resolution')) {
          capturedPayload = JSON.parse(opts.body);
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              analysis: {
                status: 'completed',
                summary: 'Comparative analysis shows water leak remediated with new PVC joints.',
                detected_issue: 'Water main fracture',
                detected_fix: 'PVC joint replacement',
                is_plausible_fix: true,
                confidence: 0.93,
                quality: {
                  usability: 'USABLE',
                  is_blurry: false,
                  is_low_light: false,
                  is_obstructed: false,
                  quality_notes: null
                },
                relevance: 'RELEVANT',
                contradiction_detected: false,
                contradiction_reason: null,
                uncertainty_notes: null,
                model: 'llava:7b',
                prompt_version: 'm4c5-resolution-v1',
                analyzed_at: new Date().toISOString()
              }
            })
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      });

      // Supervisor triggers Vision AI advisory analysis
      const res = await request(app)
        .post(`/api/resolutions/${resolution._id}/analyze-vision`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.aiVerificationAssistance.status).toBe('completed');
      expect(res.body.data.aiVerificationAssistance.isPlausibleFix).toBe(true);
      expect(res.body.data.aiVerificationAssistance.confidence).toBe(0.93);

      // Verify that FastAPI received the actual base64 image bytes retrieved from S3
      expect(capturedPayload).toBeDefined();
      expect(capturedPayload.before_images.length).toBe(1);
      expect(capturedPayload.after_images.length).toBe(1);
      expect(capturedPayload.before_images[0].data).toBe(sampleImageBuffer.toString('base64'));
      expect(capturedPayload.after_images[0].data).toBe(sampleImageBuffer.toString('base64'));

      // Verify Resolution state preserved in pending_supervisor
      const updatedRes = await Resolution.findById(resolution._id);
      expect(updatedRes.verificationStatus).toBe('pending_supervisor');
    });

    it('9. Missing S3 objects produce a controlled degraded/error result rather than a crash or false success', async () => {
      const missingBeforeFilename = 's3-missing-before.webp';
      const missingAfterFilename = 's3-missing-after.webp';

      // Deliberately do NOT add objects to mockS3Client

      const resolution = await Resolution.create({
        incidentId: testIncident._id,
        assignmentId: testAssignment._id,
        submittedBy: workerUser._id,
        summary: 'Resolution with missing S3 files',
        beforeImages: [
          {
            url: `/api/resolutions/dummy/images/${missingBeforeFilename}`,
            filename: missingBeforeFilename,
            mimeType: 'image/webp'
          }
        ],
        afterImages: [
          {
            url: `/api/resolutions/dummy/images/${missingAfterFilename}`,
            filename: missingAfterFilename,
            mimeType: 'image/webp'
          }
        ],
        currentCycle: 1,
        currentSubmission: {
          cycle: 1,
          summary: 'Resolution with missing S3 files',
          beforeImages: [
            {
              url: `/api/resolutions/dummy/images/${missingBeforeFilename}`,
              filename: missingBeforeFilename,
              mimeType: 'image/webp'
            }
          ],
          afterImages: [
            {
              url: `/api/resolutions/dummy/images/${missingAfterFilename}`,
              filename: missingAfterFilename,
              mimeType: 'image/webp'
            }
          ],
          submittedAt: new Date()
        },
        verificationStatus: 'pending_supervisor'
      });

      // Supervisor triggers Vision AI analysis on resolution with missing files
      const res = await request(app)
        .post(`/api/resolutions/${resolution._id}/analyze-vision`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      // Expect controlled graceful degradation (HTTP 200 with degraded status)
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('degraded');
      expect(res.body.data.aiVerificationAssistance.status).toBe('degraded');
      expect(res.body.data.aiVerificationAssistance.uncertaintyNotes).toContain('not found on server');

      // Invariants: Resolution must NOT be automatically verified or rejected
      const updatedRes = await Resolution.findById(resolution._id);
      expect(updatedRes.verificationStatus).toBe('pending_supervisor');
      expect(updatedRes.aiVerificationAssistance.status).toBe('degraded');
    });
  });
});
