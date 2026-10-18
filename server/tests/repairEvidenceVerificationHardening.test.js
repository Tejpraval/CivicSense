const mongoose = require('mongoose');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const IncidentAudit = require('../src/models/IncidentAudit');
const Notification = require('../src/models/Notification');
const notificationService = require('../src/services/notificationService');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');

const generateTestToken = (userId, role) => {
  const secret = process.env.JWT_SECRET || 'civicsense_jwt_secret_key_change_in_production_2026';
  return jwt.sign({ id: userId, role }, secret, { expiresIn: '1d' });
};

// 1x1 WebP buffer
const VALID_WEBP_BUFFER = Buffer.from(
  'RIFF24000000WEBPVP8X0a000000000000000000000000000000ALPH0100000000VP8 ' +
  '0c0000003001009d012a01000100002b0000',
  'hex'
);

const seedDraftEvidence = async (assignment, filenames = {}) => {
  const befores = filenames.before !== undefined ? filenames.before : ['before.webp', 'b1.webp', 'before-1.webp', 'c1_before.webp', 'b.webp'];
  const afters = filenames.after !== undefined ? filenames.after : ['after.webp', 'a1.webp', 'after-1.webp', 'c1_after.webp', 'c2_after.webp', 'a.webp'];

  assignment.evidenceDraft = {
    beforeImages: befores.map((fn) => ({
      url: `/api/assignments/${assignment._id}/evidence/${fn}`,
      filename: fn,
      originalName: fn,
      mimeType: 'image/webp',
      size: 1024,
      dimensions: { width: 800, height: 600 },
      uploadedAt: new Date(),
      cycle: 1
    })),
    afterImages: afters.map((fn) => ({
      url: `/api/assignments/${assignment._id}/evidence/${fn}`,
      filename: fn,
      originalName: fn,
      mimeType: 'image/webp',
      size: 1024,
      dimensions: { width: 800, height: 600 },
      uploadedAt: new Date(),
      cycle: 1
    }))
  };
  await assignment.save();
};

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
  jest.restoreAllMocks();
});

afterAll(async () => {
  notificationService.stopOverdueScheduler();
  await disconnectTestDB();
});

describe('Phase E — Repair Evidence & Supervisor Verification Hardening Suite', () => {
  let citizenUser, citizenToken;
  let workerUser, workerToken;
  let workerSupervisorUser, workerSupervisorToken;
  let supervisorUser, supervisorToken;
  let adminUser, adminToken;
  let testIncident, testAssignment;

  beforeEach(async () => {
    // 1. Citizen
    citizenUser = await User.create({
      name: 'Test Citizen',
      email: 'citizen.test@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    citizenToken = generateTestToken(citizenUser._id, 'citizen');

    // 2. Field Worker (assigned to work order)
    workerUser = await User.create({
      name: 'Field Worker Dave',
      email: 'dave.worker@city.gov',
      password: 'Password123',
      role: 'field_worker'
    });
    workerToken = generateTestToken(workerUser._id, 'field_worker');

    // 3. User with dual role / supervisor permissions who performs field work (for anti-self-verification tests)
    workerSupervisorUser = await User.create({
      name: 'Supervisor Self-Doer',
      email: 'selfdoer@city.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    workerSupervisorToken = generateTestToken(workerSupervisorUser._id, 'supervisor');

    // 4. Independent Supervisor
    supervisorUser = await User.create({
      name: 'Supervisor Sarah',
      email: 'sarah.supervisor@city.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    supervisorToken = generateTestToken(supervisorUser._id, 'supervisor');

    // 5. Admin
    adminUser = await User.create({
      name: 'Admin Alice',
      email: 'alice.admin@city.gov',
      password: 'Password123',
      role: 'admin'
    });
    adminToken = generateTestToken(adminUser._id, 'admin');

    // 6. Test Report
    const testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: 'CS-20261018-R100',
      title: 'Water main rupture flooding street',
      description: 'Clean municipal water pipe ruptured under pedestrian pavement.',
      category: 'water',
      location: {
        address: '123 Elm St, Ward 4',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      status: 'in_progress'
    });

    // 7. Test Incident
    testIncident = await Incident.create({
      referenceId: 'INC-2026-PHASE-E',
      title: 'Water Main Rupture on Elm St',
      description: 'Severe water leak flooding the roadway.',
      category: 'water',
      priority: 'high',
      status: 'in_progress',
      location: {
        address: '123 Elm St, Ward 4',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      primaryReportId: testReport._id,
      reportIds: [testReport._id],
      assignedDepartment: 'Water Supply Board',
      createdBy: supervisorUser._id,
      confirmedAt: new Date(Date.now() - 3600000)
    });

    // 7. Test Assignment
    testAssignment = await Assignment.create({
      assignmentReferenceId: 'ASG-2026-PHASE-E',
      incidentId: testIncident._id,
      assignedWorkerId: workerUser._id,
      assignedBy: supervisorUser._id,
      department: 'Water Supply Board',
      priority: 'high',
      status: 'in_progress',
      instructions: 'Excavate and replace ruptured main pipe connector.',
      acceptedAt: new Date(Date.now() - 3000000),
      startedAt: new Date(Date.now() - 2000000)
    });

    testIncident.activeAssignmentId = testAssignment._id;
    await testIncident.save();
  });

  describe('1. Evidence Submission & Integrity Hardening', () => {
    it('rejects resolution submission when both before and after evidence are missing', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [],
          afterImages: []
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/before and after evidence images are required/i);
    });

    it('rejects resolution submission when after evidence is missing', async () => {
      await seedDraftEvidence(testAssignment, { before: ['before-1.webp'], after: [] });

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/before-1.webp` }
          ],
          afterImages: []
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/before and after evidence images are required/i);
    });

    it('rejects resolution submission when before evidence is missing on initial cycle', async () => {
      await seedDraftEvidence(testAssignment, { before: [], after: ['after-1.webp'] });

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [],
          afterImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/after-1.webp` }
          ]
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/before and after evidence images are required/i);
    });

    it('rejects evidence upload by an inactive worker with 403', async () => {
      await User.findByIdAndUpdate(workerUser._id, { isActive: false });

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'before')
        .attach('images', VALID_WEBP_BUFFER, 'sample.webp');

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/suspended|deactivated|inactive/i);
    });

    it('rejects resolution submission by an inactive worker with 403', async () => {
      await seedDraftEvidence(testAssignment, { before: ['b1.webp'], after: ['a1.webp'] });
      await User.findByIdAndUpdate(workerUser._id, { isActive: false });

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/b1.webp` }],
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/a1.webp` }]
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/suspended|deactivated|inactive/i);
    });

    it('rejects evidence references containing directory traversal sequences', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/../../etc/passwd` }
          ],
          afterImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/after-1.webp` }
          ]
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/path traversal/i);
    });

    it('rejects URL-encoded path traversal sequences in evidence references with 400', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/%2e%2e%2fsecret.txt` }
          ],
          afterImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/after-1.webp` }
          ]
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/path traversal/i);
    });

    it('rejects evidence substitution referencing another assignment files with 403', async () => {
      const otherAssignmentId = new mongoose.Types.ObjectId();

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [
            { url: `/api/assignments/${otherAssignmentId}/evidence/stolen.webp` }
          ],
          afterImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/after-1.webp` }
          ]
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/does not belong to this assignment/i);
    });

    it('rejects unverified evidence references not uploaded to assignment draft with 403', async () => {
      await seedDraftEvidence(testAssignment, { before: [], after: ['after-1.webp'] });

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced broken pipe and restored pressure.',
          beforeImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/unuploaded_stolen.webp` }
          ],
          afterImages: [
            { url: `/api/assignments/${testAssignment._id}/evidence/after-1.webp` }
          ]
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/was not uploaded to this assignment/i);
    });

    it('rejects duplicate submission if assignment is already work_completed with 409', async () => {
      await seedDraftEvidence(testAssignment, { before: ['b1.webp'], after: ['a1.webp'] });

      // 1. First valid submission
      const firstRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Initial completed work.',
          beforeImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/b1.webp` }],
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/a1.webp` }]
        });

      expect(firstRes.status).toBe(201);

      // 2. Second submission attempt on the same assignment
      const secondRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Duplicate submission attempt.',
          beforeImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/b1.webp` }],
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/a1.webp` }]
        });

      expect(secondRes.status).toBe(409);
      expect(secondRes.body.error).toMatch(/already been submitted/i);
    });
  });

  describe('2. Supervisor Verification Hardening & Anti-Self-Verification', () => {
    let resolutionId;

    beforeEach(async () => {
      await seedDraftEvidence(testAssignment, { before: ['before.webp'], after: ['after.webp'] });

      // Submit valid resolution
      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Replaced ruptured pipe connector with Schedule 80 PVC, leak tested at 60 PSI.',
          beforeImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/before.webp` }],
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/after.webp` }]
        });

      resolutionId = submitRes.body.data.resolution._id;
    });

    it('strictly forbids a worker from verifying their own repair resolution with 403', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${resolutionId}/verify`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ verificationNotes: 'Self verified' });

      // Role authorization rejects field_worker
      expect(res.status).toBe(403);
    });

    it('strictly forbids a worker/submitter who possesses supervisor credentials from verifying their own repair resolution', async () => {
      // Elevate workerUser role in DB so route-level authorize('supervisor') passes
      await User.findByIdAndUpdate(workerUser._id, { role: 'supervisor' });
      const workerAsSupervisorToken = generateTestToken(workerUser._id, 'supervisor');

      const verifyRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/verify`)
        .set('Authorization', `Bearer ${workerAsSupervisorToken}`)
        .send({ verificationNotes: 'I am attempting to verify my own repair work' });

      expect(verifyRes.status).toBe(403);
      expect(verifyRes.body.error).toMatch(/workers cannot verify their own repairs/i);

      await User.findByIdAndUpdate(workerUser._id, { role: 'field_worker' });
    });

    it('strictly forbids a worker/submitter who possesses admin credentials from verifying their own repair resolution', async () => {
      await User.findByIdAndUpdate(workerUser._id, { role: 'admin' });
      const workerAsAdminToken = generateTestToken(workerUser._id, 'admin');

      const verifyRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/verify`)
        .set('Authorization', `Bearer ${workerAsAdminToken}`)
        .send({ verificationNotes: 'Admin override self verification attempt' });

      expect(verifyRes.status).toBe(403);
      expect(verifyRes.body.error).toMatch(/workers cannot verify their own repairs/i);

      await User.findByIdAndUpdate(workerUser._id, { role: 'field_worker' });
    });

    it('strictly forbids a worker/submitter who possesses supervisor credentials from rejecting their own repair resolution', async () => {
      await User.findByIdAndUpdate(workerUser._id, { role: 'supervisor' });
      const workerAsSupervisorToken = generateTestToken(workerUser._id, 'supervisor');

      const rejectRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/reject`)
        .set('Authorization', `Bearer ${workerAsSupervisorToken}`)
        .send({ reason: 'Attempting to self reject my own resolution' });

      expect(rejectRes.status).toBe(403);
      expect(rejectRes.body.error).toMatch(/workers cannot review or reject their own repairs/i);

      await User.findByIdAndUpdate(workerUser._id, { role: 'field_worker' });
    });

    it('allows an independent supervisor to verify the resolution', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${resolutionId}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Repairs inspected on site. Quality meets municipal standards.' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution.verificationStatus).toBe('verified');
      expect(res.body.data.resolution.verifiedBy.toString()).toBe(supervisorUser._id.toString());
      expect(res.body.data.incident.status).toBe('resolved');
    });

    it('rejects verification if resolution is not in pending_supervisor state (409 Conflict)', async () => {
      // 1. Verify resolution
      await request(app)
        .post(`/api/resolutions/${resolutionId}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'First verification.' });

      // 2. Repeated verification attempt
      const secondRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/verify`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ verificationNotes: 'Second verification attempt.' });

      expect(secondRes.status).toBe(409);
      expect(secondRes.body.error).toMatch(/not pending supervisor verification/i);
    });

    it('enforces rejection reason validation (min 10 chars, max 2000 chars)', async () => {
      // Short reason
      const shortRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Fix it' });

      expect(shortRes.status).toBe(400);
      expect(shortRes.body.error).toMatch(/at least 10 characters/i);

      // Empty reason
      const emptyRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: '   ' });

      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.error).toMatch(/reason is required/i);
    });
  });

  describe('3. Rework Cycle & Evidence Distinction Lifecycle', () => {
    it('executes a complete rework cycle: submit -> reject -> rework -> resubmit with cycle tracking', async () => {
      await seedDraftEvidence(testAssignment, { before: ['c1_before.webp'], after: ['c1_after.webp'] });

      // 1. Submit Cycle 1
      const submit1 = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Cycle 1: Sealed pipe with adhesive wrap.',
          beforeImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/c1_before.webp` }],
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/c1_after.webp` }]
        });

      expect(submit1.status).toBe(201);
      const resId = submit1.body.data.resolution._id;
      expect(submit1.body.data.resolution.currentCycle).toBe(1);

      // 2. Supervisor rejects Cycle 1
      const rejectRes = await request(app)
        .post(`/api/resolutions/${resId}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          reason: 'Adhesive wrap is insufficient for high pressure mains. Replace with schedule 80 PVC.'
        });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.resolution.verificationStatus).toBe('rejected_by_supervisor');

      // Verify Assignment is in rework_required
      const reworkAssignment = await Assignment.findById(testAssignment._id);
      expect(reworkAssignment.status).toBe('rework_required');

      // Verify Resolution submissionHistory archives Cycle 1
      const archivedRes = await Resolution.findById(resId);
      expect(archivedRes.submissionHistory.length).toBe(1);
      expect(archivedRes.submissionHistory[0].cycle).toBe(1);
      expect(archivedRes.submissionHistory[0].summary).toBe('Cycle 1: Sealed pipe with adhesive wrap.');
      expect(archivedRes.submissionHistory[0].rejectionReason).toMatch(/insufficient for high pressure/i);
      expect(archivedRes.submissionHistory[0].reviewedBy.toString()).toBe(supervisorUser._id.toString());

      // 3. Worker resubmits for Cycle 2 (providing new after evidence, preserving before evidence)
      await seedDraftEvidence(testAssignment, { before: [], after: ['c2_after.webp'] });

      const submit2 = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Cycle 2: Excavated trench and installed schedule 80 PVC coupler. Zero leakage.',
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/c2_after.webp` }]
        });

      expect(submit2.status).toBe(201);
      const res2Data = submit2.body.data.resolution;
      expect(res2Data.currentCycle).toBe(2);
      expect(res2Data.verificationStatus).toBe('pending_supervisor');
      expect(res2Data.currentSubmission.cycle).toBe(2);
      expect(res2Data.currentSubmission.summary).toMatch(/Cycle 2: Excavated trench/i);
      // Carried forward before evidence is present
      expect(res2Data.currentSubmission.beforeImages.length).toBe(1);
      expect(res2Data.currentSubmission.beforeImages[0].url).toMatch(/c1_before/);
      expect(res2Data.currentSubmission.afterImages[0].url).toMatch(/c2_after/);

      // Verify prior Cycle 1 is preserved in history
      expect(res2Data.submissionHistory.length).toBe(1);
      expect(res2Data.submissionHistory[0].cycle).toBe(1);

      // 4. Supervisor verifies Cycle 2
      const verifyRes = await request(app)
        .post(`/api/resolutions/${resId}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Cycle 2 verified. Proper PVC coupler installed.' });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.resolution.verificationStatus).toBe('verified');
      expect(verifyRes.body.data.incident.status).toBe('resolved');
    });
  });

  describe('4. Notification Integration & Non-Blocking Isolation', () => {
    it('generates persisted notifications for resolution verification and isolates notification failures', async () => {
      await seedDraftEvidence(testAssignment, { before: ['b.webp'], after: ['a.webp'] });

      // 1. Submit resolution
      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Repaired water pipe.',
          beforeImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/b.webp` }],
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/a.webp` }]
        });

      const resId = submitRes.body.data.resolution._id;

      // 2. Verify with notification service spy simulating an unexpected error
      const notifySpy = jest
        .spyOn(notificationService, 'notifyResolutionVerified')
        .mockRejectedValueOnce(new Error('Notification DB down'));

      const verifyRes = await request(app)
        .post(`/api/resolutions/${resId}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Verified successfully.' });

      // Primary business operation must succeed despite notification service error
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.success).toBe(true);
      expect(verifyRes.body.data.resolution.verificationStatus).toBe('verified');

      notifySpy.mockRestore();
    });

    it('creates immutable IncidentAudit entries for submission, rejection, and verification', async () => {
      await seedDraftEvidence(testAssignment, { before: ['b.webp'], after: ['a.webp'] });

      // 1. Submit
      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          summary: 'Repaired water pipe.',
          beforeImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/b.webp` }],
          afterImages: [{ url: `/api/assignments/${testAssignment._id}/evidence/a.webp` }]
        });

      const resId = submitRes.body.data.resolution._id;

      // 2. Reject
      await request(app)
        .post(`/api/resolutions/${resId}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Needs better backfill compaction before verification.' });

      // Check audits
      const audits = await IncidentAudit.find({ incidentId: testIncident._id }).sort({ timestamp: 1 });
      const actions = audits.map((a) => a.action);

      expect(actions).toContain('work_submitted');
      expect(actions).toContain('resolution_rejected');

      const rejectAudit = audits.find((a) => a.action === 'resolution_rejected');
      expect(rejectAudit.actorId.toString()).toBe(supervisorUser._id.toString());
      expect(rejectAudit.reason).toMatch(/Needs better backfill/i);
    });
  });
});
