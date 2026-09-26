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
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const { PRIVATE_RESOLUTION_UPLOAD_DIR } = require('../src/middleware/upload');

let VALID_WEBP_BUFFER;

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
  VALID_WEBP_BUFFER = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 128, b: 255 } }
  })
    .webp()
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

describe('M4C.6 — Citizen Resolution Verification, Feedback & Closure API Suite', () => {
  let citizenUser1, citizenToken1;
  let citizenUser2, citizenToken2;
  let workerUser, workerToken;
  let supervisorUser, supervisorToken;
  let authorityUser, authorityToken;
  let adminUser, adminToken;

  let testIncident;
  let testReport1;
  let testReport2;
  let testAssignment;
  let testResolution;
  let testImageFilename;

  beforeEach(async () => {
    // 1. Create Users
    citizenUser1 = await User.create({
      name: 'Alice Citizen',
      email: 'alice.citizen@example.com',
      password: 'Password123!',
      role: 'citizen'
    });
    const resCit1 = await request(app).post('/api/auth/login').send({
      email: 'alice.citizen@example.com',
      password: 'Password123!'
    });
    citizenToken1 = resCit1.body.data.token;

    citizenUser2 = await User.create({
      name: 'Bob Unrelated',
      email: 'bob.unrelated@example.com',
      password: 'Password123!',
      role: 'citizen'
    });
    const resCit2 = await request(app).post('/api/auth/login').send({
      email: 'bob.unrelated@example.com',
      password: 'Password123!'
    });
    citizenToken2 = resCit2.body.data.token;

    workerUser = await User.create({
      name: 'Dave Worker',
      email: 'dave.worker@example.com',
      password: 'Password123!',
      role: 'field_worker'
    });
    const resWrk = await request(app).post('/api/auth/login').send({
      email: 'dave.worker@example.com',
      password: 'Password123!'
    });
    workerToken = resWrk.body.data.token;

    supervisorUser = await User.create({
      name: 'Sarah Supervisor',
      email: 'sarah.supervisor@example.com',
      password: 'Password123!',
      role: 'supervisor'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'sarah.supervisor@example.com',
      password: 'Password123!'
    });
    supervisorToken = resSup.body.data.token;

    authorityUser = await User.create({
      name: 'Arthur Authority',
      email: 'arthur.authority@example.com',
      password: 'Password123!',
      role: 'authority'
    });
    const resAuth = await request(app).post('/api/auth/login').send({
      email: 'arthur.authority@example.com',
      password: 'Password123!'
    });
    authorityToken = resAuth.body.data.token;

    adminUser = await User.create({
      name: 'Adam Admin',
      email: 'adam.admin@example.com',
      password: 'Password123!',
      role: 'admin'
    });
    const resAdm = await request(app).post('/api/auth/login').send({
      email: 'adam.admin@example.com',
      password: 'Password123!'
    });
    adminToken = resAdm.body.data.token;

    // 3. Primary Report (owned by citizen1)
    testReport1 = await Report.create({
      referenceId: 'REP-2026-0001',
      userId: citizenUser1._id,
      title: 'Pothole on Main St',
      description: 'Severe pothole blocking traffic lanes.',
      category: 'roads',
      status: 'in_progress',
      location: {
        address: '100 Main St',
        coordinates: { latitude: 37.7749, longitude: -122.4194 }
      }
    });

    // 4. Secondary Report (owned by citizen2 for another incident)
    testReport2 = await Report.create({
      referenceId: 'REP-2026-0002',
      userId: citizenUser2._id,
      title: 'Broken streetlight on 5th Ave',
      description: 'Streetlight completely dark at night.',
      category: 'streetlights',
      status: 'submitted',
      location: {
        address: '500 5th Ave',
        coordinates: { latitude: 37.7833, longitude: -122.4167 }
      }
    });

    // 5. Incident (linked to report1, status: resolved)
    testIncident = await Incident.create({
      referenceId: 'INC-2026-0001',
      title: 'Main Street Road Damage',
      category: 'roads',
      status: 'resolved',
      priority: 'high',
      location: {
        address: '100 Main St',
        coordinates: { latitude: 37.7749, longitude: -122.4194 },
        geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
      },
      primaryReportId: testReport1._id,
      reportIds: [testReport1._id],
      assignedDepartment: 'Roads & Infrastructure',
      createdBy: authorityUser._id,
      resolvedAt: new Date()
    });

    testReport1.incidentId = testIncident._id;
    await testReport1.save();

    // 6. Assignment
    testAssignment = await Assignment.create({
      assignmentReferenceId: 'ASN-2026-0001',
      incidentId: testIncident._id,
      department: 'Roads & Infrastructure',
      assignedWorkerId: workerUser._id,
      assignedBy: supervisorUser._id,
      priority: 'high',
      status: 'work_completed',
      instructions: 'Fill pothole and verify asphalt smoothness'
    });

    // 7. Write test evidence image to disk
    testImageFilename = `evidence-test-${Date.now()}.webp`;
    if (!fs.existsSync(PRIVATE_RESOLUTION_UPLOAD_DIR)) {
      fs.mkdirSync(PRIVATE_RESOLUTION_UPLOAD_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(PRIVATE_RESOLUTION_UPLOAD_DIR, testImageFilename), VALID_WEBP_BUFFER);

    // 8. Resolution (Verified, Open closureStatus, Pending citizenFeedback)
    testResolution = await Resolution.create({
      incidentId: testIncident._id,
      assignmentId: testAssignment._id,
      submittedBy: workerUser._id,
      summary: 'Pothole excavated, cold-mix asphalt laid and roller compacted.',
      currentCycle: 1,
      currentSubmission: {
        cycle: 1,
        summary: 'Pothole excavated, cold-mix asphalt laid and roller compacted.',
        beforeImages: [],
        afterImages: [
          {
            url: `/api/resolutions/test/images/${testImageFilename}`,
            filename: testImageFilename,
            originalName: 'after_pothole_fix.jpg',
            mimeType: 'image/webp',
            size: VALID_WEBP_BUFFER.length,
            uploadedAt: new Date()
          }
        ],
        submittedAt: new Date()
      },
      verificationStatus: 'verified',
      verifiedBy: supervisorUser._id,
      verifiedAt: new Date(),
      verificationNotes: 'High quality patch, approved.',
      closureStatus: 'open',
      citizenFeedback: {
        status: 'pending',
        respondedBy: null,
        respondedAt: null,
        feedbackRating: null,
        disputeReason: null
      }
    });

    testIncident.activeAssignmentId = testAssignment._id;
    await testIncident.save();
  });

  describe('1. Authentication & Role-Based Authorization Guards', () => {
    it('rejects unauthenticated confirm requests with 401', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(401);
    });

    it('rejects unauthenticated dispute requests with 401', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .send({ disputeReason: 'The road is still damaged.' });

      expect(res.status).toBe(401);
    });

    it('rejects authority confirmation with 403 (citizen-only action)', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(403);
    });

    it('rejects supervisor confirmation with 403 (citizen-only action)', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(403);
    });

    it('rejects field worker confirmation with 403 (citizen-only action)', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(403);
    });

    it('rejects admin confirmation with 403 (only genuine citizen report owners can confirm)', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(403);
    });
  });

  describe('2. Citizen Ownership Security Boundaries', () => {
    it('allows citizen who owns a linked report to confirm the resolution', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 5, comments: 'Excellent work!' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('rejects unrelated citizen who does not own a report for this incident with 403', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken2}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(403);
      expect(getErrorMessage(res)).toMatch(/Access denied|not own a report/i);
    });

    it('rejects unrelated citizen from disputing with 403', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken2}`)
        .send({ disputeReason: 'Pothole was not filled properly.' });

      expect(res.status).toBe(403);
      expect(getErrorMessage(res)).toMatch(/Access denied|not own a report/i);
    });
  });

  describe('3. Citizen Confirmation API & State Transitions', () => {
    it('successfully confirms verified resolution, marks closureStatus as closed, and preserves incident as resolved', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 4, comments: 'Well done, asphalt is flat.' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution.closureStatus).toBe('closed');
      expect(res.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(res.body.data.resolution.citizenFeedback.feedbackRating).toBe(4);
      expect(res.body.data.resolution.citizenFeedback.respondedBy.toString()).toBe(citizenUser1._id.toString());

      // Verify Database state
      const dbResolution = await Resolution.findById(testResolution._id);
      expect(dbResolution.closureStatus).toBe('closed');
      expect(dbResolution.citizenFeedback.status).toBe('confirmed');
      expect(dbResolution.citizenFeedback.feedbackRating).toBe(4);

      // Verify Incident state is preserved as resolved (NEVER closed)
      const dbIncident = await Incident.findById(testIncident._id);
      expect(dbIncident.status).toBe('resolved');

      // Verify Report status, category, and priority remain completely unmodified
      const dbReport = await Report.findById(testReport1._id);
      expect(dbReport.status).toBe('in_progress');
      expect(dbReport.category).toBe('roads');
      expect(dbIncident.priority).toBe('high');
      expect(dbIncident.category).toBe('roads');

      // Verify IncidentAudit entries
      const audits = await IncidentAudit.find({ incidentId: testIncident._id }).sort({ timestamp: -1 });
      const confirmAudit = audits.find((a) => a.action === 'citizen_confirmed');
      const closeAudit = audits.find((a) => a.action === 'resolution_closed');

      expect(confirmAudit).toBeDefined();
      expect(confirmAudit.actorId.toString()).toBe(citizenUser1._id.toString());
      expect(confirmAudit.actorRole).toBe('citizen');
      expect(confirmAudit.afterState.feedbackRating).toBe(4);

      expect(closeAudit).toBeDefined();
      expect(closeAudit.afterState.closureStatus).toBe('closed');
    });

    it('allows confirmation without optional rating or comments', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.resolution.closureStatus).toBe('closed');
      expect(res.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(res.body.data.resolution.citizenFeedback.feedbackRating).toBeNull();
    });
  });

  describe('4. Citizen Dispute API & Investigation State Machine', () => {
    it('successfully disputes verified resolution and transitions Incident from resolved to investigating', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({
          disputeReason: 'The patch has already sunk and water is collecting again.'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution.closureStatus).toBe('open');
      expect(res.body.data.resolution.citizenFeedback.status).toBe('disputed');
      expect(res.body.data.resolution.citizenFeedback.disputeReason).toBe(
        'The patch has already sunk and water is collecting again.'
      );
      expect(res.body.data.incident.status).toBe('investigating');

      // Verify DB Resolution
      const dbResolution = await Resolution.findById(testResolution._id);
      expect(dbResolution.closureStatus).toBe('open');
      expect(dbResolution.citizenFeedback.status).toBe('disputed');
      expect(dbResolution.citizenFeedback.disputeReason).toBe(
        'The patch has already sunk and water is collecting again.'
      );

      // Verify DB Incident status transition
      const dbIncident = await Incident.findById(testIncident._id);
      expect(dbIncident.status).toBe('investigating');

      // Verify IncidentAudit entry
      const disputeAudit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'citizen_disputed'
      });
      expect(disputeAudit).toBeDefined();
      expect(disputeAudit.actorId.toString()).toBe(citizenUser1._id.toString());
      expect(disputeAudit.actorRole).toBe('citizen');
      expect(disputeAudit.beforeState.incidentStatus).toBe('resolved');
      expect(disputeAudit.afterState.incidentStatus).toBe('investigating');
      expect(disputeAudit.afterState.disputeReason).toBe(
        'The patch has already sunk and water is collecting again.'
      );
    });
  });

  describe('5. Invalid Transitions & Precondition Enforcements', () => {
    it('rejects confirmation with 409 when resolution is still pending_supervisor', async () => {
      testResolution.verificationStatus = 'pending_supervisor';
      await testResolution.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(409);
      expect(getErrorMessage(res)).toMatch(/pending_supervisor|Must be 'verified'/i);
    });

    it('rejects dispute with 409 when resolution was rejected_by_supervisor', async () => {
      testResolution.verificationStatus = 'rejected_by_supervisor';
      await testResolution.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ disputeReason: 'The patch is not smooth.' });

      expect(res.status).toBe(409);
      expect(getErrorMessage(res)).toMatch(/rejected_by_supervisor|Must be 'verified'/i);
    });

    it('rejects confirmation with 409 if resolution is already closed', async () => {
      testResolution.closureStatus = 'closed';
      testResolution.citizenFeedback.status = 'confirmed';
      await testResolution.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(409);
      expect(getErrorMessage(res)).toMatch(/already closed/i);
    });

    it('rejects dispute with 409 if resolution is already closed', async () => {
      testResolution.closureStatus = 'closed';
      testResolution.citizenFeedback.status = 'confirmed';
      await testResolution.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ disputeReason: 'I changed my mind.' });

      expect(res.status).toBe(409);
      expect(getErrorMessage(res)).toMatch(/already closed/i);
    });

    it('rejects confirmation with 409 if resolution feedback was already disputed', async () => {
      testResolution.citizenFeedback.status = 'disputed';
      await testResolution.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 5 });

      expect(res.status).toBe(409);
      expect(getErrorMessage(res)).toMatch(/already been submitted with status 'disputed'/i);
    });

    it('rejects dispute with 409 if incident is not in resolved status', async () => {
      testIncident.status = 'in_progress';
      await testIncident.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ disputeReason: 'The issue is not fixed.' });

      expect(res.status).toBe(409);
      expect(getErrorMessage(res)).toMatch(/Incident must be 'resolved'/i);
    });
  });

  describe('6. Request Body Validation', () => {
    it('rejects invalid rating values (< 1 or > 5 or non-integer) with 400', async () => {
      const res1 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 6 });

      expect(res1.status).toBe(400);
      expect(getErrorMessage(res1)).toMatch(/rating must be an integer between 1 and 5/i);

      const res2 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 0 });

      expect(res2.status).toBe(400);

      const res3 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ feedbackRating: 'five' });

      expect(res3.status).toBe(400);
    });

    it('rejects overlong comments (> 2000 characters) with 400', async () => {
      const longComments = 'a'.repeat(2001);
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ comments: longComments });

      expect(res.status).toBe(400);
      expect(getErrorMessage(res)).toMatch(/cannot exceed 2000 characters/i);
    });

    it('rejects missing or short dispute reason (< 10 characters) with 400', async () => {
      const res1 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({});

      expect(res1.status).toBe(400);
      expect(getErrorMessage(res1)).toMatch(/Dispute reason is required/i);

      const res2 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ disputeReason: 'Short' });

      expect(res2.status).toBe(400);
      expect(getErrorMessage(res2)).toMatch(/at least 10 characters long/i);
    });

    it('rejects overlong dispute reason (> 2000 characters) with 400', async () => {
      const longReason = 'x'.repeat(2001);
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({ disputeReason: longReason });

      expect(res.status).toBe(400);
      expect(getErrorMessage(res)).toMatch(/cannot exceed 2000 characters/i);
    });
  });

  describe('7. Concurrency & Race Condition Defense', () => {
    it('handles simultaneous confirm calls safely — exactly one succeeds, second gets 409', async () => {
      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/resolutions/${testResolution._id}/confirm`)
          .set('Authorization', `Bearer ${citizenToken1}`)
          .send({ feedbackRating: 5 }),
        request(app)
          .post(`/api/resolutions/${testResolution._id}/confirm`)
          .set('Authorization', `Bearer ${citizenToken1}`)
          .send({ feedbackRating: 5 })
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);
    });

    it('handles simultaneous dispute calls safely — exactly one succeeds, second gets 409', async () => {
      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/resolutions/${testResolution._id}/dispute`)
          .set('Authorization', `Bearer ${citizenToken1}`)
          .send({ disputeReason: 'Dispute attempt 1 - pothole not filled' }),
        request(app)
          .post(`/api/resolutions/${testResolution._id}/dispute`)
          .set('Authorization', `Bearer ${citizenToken1}`)
          .send({ disputeReason: 'Dispute attempt 2 - road is still bad' })
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);
    });

    it('handles confirm vs dispute race condition safely — exactly one succeeds, second gets 409', async () => {
      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/resolutions/${testResolution._id}/confirm`)
          .set('Authorization', `Bearer ${citizenToken1}`)
          .send({ feedbackRating: 5 }),
        request(app)
          .post(`/api/resolutions/${testResolution._id}/dispute`)
          .set('Authorization', `Bearer ${citizenToken1}`)
          .send({ disputeReason: 'Dispute attempt - road is still bad' })
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);
    });
  });

  describe('8. Citizen Resolution Evidence Access', () => {
    it('allows linked citizen to stream resolution evidence photo', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}/images/${testImageFilename}`)
        .set('Authorization', `Bearer ${citizenToken1}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/webp/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });

    it('rejects unrelated citizen from streaming resolution evidence photo with 403', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}/images/${testImageFilename}`)
        .set('Authorization', `Bearer ${citizenToken2}`);

      expect(res.status).toBe(403);
      expect(getErrorMessage(res)).toMatch(/Access denied/i);
    });

    it('rejects path traversal in filename parameter with 400', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}/images/..%2F..%2Fsecrets.txt`)
        .set('Authorization', `Bearer ${citizenToken1}`);

      expect(res.status).toBe(400);
      expect(getErrorMessage(res)).toMatch(/Invalid filename/i);
    });

    it('rejects unreferenced filename with 404', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}/images/unrelated-file.webp`)
        .set('Authorization', `Bearer ${citizenToken1}`);

      expect(res.status).toBe(404);
      expect(getErrorMessage(res)).toMatch(/Image not associated with this resolution/i);
    });

    it('preserves supervisor and authority access to resolution images', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}/images/${testImageFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/webp/);
    });
  });

  describe('9. Get Resolution For Report Endpoint', () => {
    it('allows linked citizen to retrieve active resolution for their report', async () => {
      const res = await request(app)
        .get(`/api/resolutions/report/${testReport1._id}`)
        .set('Authorization', `Bearer ${citizenToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution).toBeDefined();
      expect(res.body.data.resolution._id.toString()).toBe(testResolution._id.toString());
      expect(res.body.data.incident).toBeDefined();
      expect(res.body.data.incident.referenceId).toBe('INC-2026-0001');
    });

    it('rejects citizen from querying resolution for another citizen report with 403', async () => {
      const res = await request(app)
        .get(`/api/resolutions/report/${testReport1._id}`)
        .set('Authorization', `Bearer ${citizenToken2}`);

      expect(res.status).toBe(403);
      expect(getErrorMessage(res)).toMatch(/Access denied/i);
    });

    it('returns null resolution safely when report is not linked to any incident', async () => {
      const res = await request(app)
        .get(`/api/resolutions/report/${testReport2._id}`)
        .set('Authorization', `Bearer ${citizenToken2}`);

      expect(res.status).toBe(200);
      expect(res.body.data.resolution).toBeNull();
      expect(res.body.data.message).toMatch(/not linked to any municipal incident/i);
    });

    it('returns 404 when querying resolution for nonexistent report ID', async () => {
      const nonExistentId = '507f1f77bcf86cd799439011';
      const res = await request(app)
        .get(`/api/resolutions/report/${nonExistentId}`)
        .set('Authorization', `Bearer ${citizenToken1}`);

      expect(res.status).toBe(404);
      expect(getErrorMessage(res)).toMatch(/Report not found/i);
    });
  });
});
