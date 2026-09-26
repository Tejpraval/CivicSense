const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const IncidentAudit = require('../src/models/IncidentAudit');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('M4C.4 — Supervisor / Authority Resolution Verification REST API Suite', () => {
  let citizenUser, citizenToken;
  let fieldWorkerUser1, workerToken1;
  let fieldWorkerUser2, workerToken2;
  let supervisorUser, supervisorToken;
  let authorityUser, authorityToken;
  let adminUser, adminToken;
  let testReport, testIncident, testAssignment, testResolution;

  beforeEach(async () => {
    // 1. Citizen
    citizenUser = await User.create({
      name: 'John Citizen',
      email: 'citizen.john@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'citizen.john@example.com',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    // 2. Field Worker 1 (Assigned Worker & Resolution Submitter)
    fieldWorkerUser1 = await User.create({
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

    // 3. Field Worker 2 (Unassigned Worker)
    fieldWorkerUser2 = await User.create({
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

    // 4. Supervisor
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

    // 5. Authority Officer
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

    // 6. Admin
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

    // 7. Test Report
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

    // 8. Test Incident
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

    // 9. Test Assignment
    testAssignment = await Assignment.create({
      assignmentReferenceId: 'ASN-2026-0042',
      incidentId: testIncident._id,
      department: 'Water Supply Board',
      assignedWorkerId: fieldWorkerUser1._id,
      assignedBy: authorityUser._id,
      priority: 'high',
      status: 'work_completed',
      instructions: 'Excavate 2x2m section, replace damaged PVC connector, backfill with sand.',
      acceptedAt: new Date(Date.now() - 3600000),
      startedAt: new Date(Date.now() - 3000000),
      completedAt: new Date(Date.now() - 1000000)
    });

    // Link active assignment to incident
    testIncident.activeAssignmentId = testAssignment._id;
    await testIncident.save();

    // 10. Test Resolution (pending_supervisor)
    testResolution = await Resolution.create({
      incidentId: testIncident._id,
      assignmentId: testAssignment._id,
      submittedBy: fieldWorkerUser1._id,
      summary: 'Excavated 2x2m trench, replaced burst 4-inch pipe with schedule 80 PVC, pressurized at 60 PSI with zero leaks, and compacted cold patch.',
      beforeImages: [
        {
          url: '/api/resolutions/res_test/evidence/before-1.webp',
          originalName: 'leak_before.jpg',
          mimeType: 'image/webp',
          size: 142000
        }
      ],
      afterImages: [
        {
          url: '/api/resolutions/res_test/evidence/after-1.webp',
          originalName: 'leak_after.jpg',
          mimeType: 'image/webp',
          size: 158000
        }
      ],
      verificationStatus: 'pending_supervisor',
      citizenFeedback: { status: 'pending' },
      closureStatus: 'open',
      aiVerificationAssistance: {
        confidenceScore: 0.94,
        detectedChanges: 'Pipe connector replaced; no water pooling visible; surface backfilled.',
        isPlausibleFix: true,
        analyzedAt: new Date()
      }
    });
  });

  describe('1. Authentication & RBAC Access Control', () => {
    it('should reject unauthenticated requests to verification endpoints with 401', async () => {
      const res1 = await request(app).get('/api/resolutions/pending');
      expect(res1.statusCode).toBe(401);

      const res2 = await request(app).get(`/api/resolutions/${testResolution._id}`);
      expect(res2.statusCode).toBe(401);

      const res3 = await request(app).post(`/api/resolutions/${testResolution._id}/verify`);
      expect(res3.statusCode).toBe(401);

      const res4 = await request(app).post(`/api/resolutions/${testResolution._id}/reject`).send({ reason: 'Rework needed' });
      expect(res4.statusCode).toBe(401);
    });

    it('should forbid citizens from accessing pending queue, resolution detail, and verify/reject endpoints with 403', async () => {
      // Citizen pending queue
      const res1 = await request(app)
        .get('/api/resolutions/pending')
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(res1.statusCode).toBe(403);

      // Citizen resolution detail
      const res2 = await request(app)
        .get(`/api/resolutions/${testResolution._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(res2.statusCode).toBe(403);

      // Citizen verify
      const res3 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ verificationNotes: 'Citizen trying to verify' });
      expect(res3.statusCode).toBe(403);

      // Citizen reject
      const res4 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reason: 'Citizen trying to reject' });
      expect(res4.statusCode).toBe(403);
    });

    it('should forbid field workers from accessing pending queue, verify, and reject endpoints with 403', async () => {
      // Field worker pending queue
      const res1 = await request(app)
        .get('/api/resolutions/pending')
        .set('Authorization', `Bearer ${workerToken1}`);
      expect(res1.statusCode).toBe(403);

      // Field worker verify
      const res2 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({ verificationNotes: 'Worker trying to self-verify' });
      expect(res2.statusCode).toBe(403);

      // Field worker reject
      const res3 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({ reason: 'Worker trying to reject' });
      expect(res3.statusCode).toBe(403);
    });

    it('should permit supervisor, authority, and admin to access pending queue', async () => {
      // Supervisor
      const resSup = await request(app)
        .get('/api/resolutions/pending')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resSup.statusCode).toBe(200);
      expect(resSup.body.success).toBe(true);
      expect(resSup.body.data.length).toBe(1);

      // Authority
      const resAuth = await request(app)
        .get('/api/resolutions/pending')
        .set('Authorization', `Bearer ${authorityToken}`);
      expect(resAuth.statusCode).toBe(200);
      expect(resAuth.body.success).toBe(true);

      // Admin
      const resAdm = await request(app)
        .get('/api/resolutions/pending')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resAdm.statusCode).toBe(200);
      expect(resAdm.body.success).toBe(true);
    });
  });

  describe('2. GET /api/resolutions/pending (Pending Verification Queue)', () => {
    it('should list only resolutions in pending_supervisor verification status with data minimization', async () => {
      const res = await request(app)
        .get('/api/resolutions/pending')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(1);

      const item = res.body.data[0];
      expect(item._id).toBe(testResolution._id.toString());
      expect(item.verificationStatus).toBe('pending_supervisor');
      expect(item.summary).toContain('Excavated 2x2m trench');
      expect(item.beforeImages.length).toBe(1);
      expect(item.afterImages.length).toBe(1);

      // Context population
      expect(item.incidentId.referenceId).toBe('INC-2026-0042');
      expect(item.incidentId.title).toBe('Water pipe rupture at Sector 3');
      expect(item.assignmentId.assignmentReferenceId).toBe('ASN-2026-0042');
      expect(item.submittedBy.name).toBe('Bob Worker 1');

      // Data minimization (Zero Citizen PII)
      expect(item.incidentId.user).toBeUndefined();
      expect(item.incidentId.phone).toBeUndefined();
      expect(item.submittedBy.password).toBeUndefined();
    });

    it('should support department and priority filters', async () => {
      const res1 = await request(app)
        .get('/api/resolutions/pending?department=Water%20Supply%20Board&priority=high')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(res1.statusCode).toBe(200);
      expect(res1.body.data.length).toBe(1);

      const res2 = await request(app)
        .get('/api/resolutions/pending?department=Road%20Department')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(res2.statusCode).toBe(200);
      expect(res2.body.data.length).toBe(0);
    });
  });

  describe('3. GET /api/resolutions/:id (Resolution Detail)', () => {
    it('should allow supervisor/authority/admin to view resolution detail with enriched context', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution._id).toBe(testResolution._id.toString());
      expect(res.body.data.incident.referenceId).toBe('INC-2026-0042');
      expect(res.body.data.assignment.assignmentReferenceId).toBe('ASN-2026-0042');
      expect(Array.isArray(res.body.data.auditTrail)).toBe(true);
    });

    it('should allow submitting field worker to view their own resolution', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution._id).toBe(testResolution._id.toString());
    });

    it('should forbid unassigned/different field worker from viewing someone else resolution with 403', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}`)
        .set('Authorization', `Bearer ${workerToken2}`);

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toMatch(/only view resolutions submitted by you/i);
    });

    it('should reject invalid resolution ID format with 400', async () => {
      const res = await request(app)
        .get('/api/resolutions/invalid_id_123')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/invalid resolution id/i);
    });

    it('should return 404 for non-existent resolution ID', async () => {
      const fakeId = '6ab560df73121eeb88a10a8c';
      const res = await request(app)
        .get(`/api/resolutions/${fakeId}`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.statusCode).toBe(404);
      expect(res.body.error).toMatch(/resolution not found/i);
    });
  });

  describe('4. POST /api/resolutions/:id/verify (Verify Resolution & Resolve Incident)', () => {
    it('should verify resolution, mark incident as resolved, preserve assignment and report state, and log audits', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          verificationNotes: 'On-site inspection completed. Water valve replacement conforms to municipal engineering code.'
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution.verificationStatus).toBe('verified');
      expect(res.body.data.resolution.verifiedBy).toBe(supervisorUser._id.toString());
      expect(res.body.data.resolution.verifiedAt).toBeDefined();
      expect(res.body.data.resolution.verificationNotes).toBe('On-site inspection completed. Water valve replacement conforms to municipal engineering code.');

      // 1. Incident status is resolved atomically
      expect(res.body.data.incident.status).toBe('resolved');
      expect(res.body.data.incident.resolvedAt).toBeDefined();

      const refreshedIncident = await Incident.findById(testIncident._id);
      expect(refreshedIncident.status).toBe('resolved');
      expect(refreshedIncident.resolvedAt).toBeDefined();

      // 2. Assignment remains work_completed
      const refreshedAssignment = await Assignment.findById(testAssignment._id);
      expect(refreshedAssignment.status).toBe('work_completed');

      // 3. Resolution closureStatus remains open (M4C.6 citizen verification boundary)
      const refreshedResolution = await Resolution.findById(testResolution._id);
      expect(refreshedResolution.closureStatus).toBe('open');
      expect(refreshedResolution.citizenFeedback.status).toBe('pending');

      // 4. Invariant: Citizen Report.status and Report.category remain UNTOUCHED
      const refreshedReport = await Report.findById(testReport._id);
      expect(refreshedReport.status).toBe('in_progress');
      expect(refreshedReport.status).not.toBe('resolved');
      expect(refreshedReport.category).toBe('water');

      // 5. Invariant: Incident category and priority remain UNTOUCHED
      expect(refreshedIncident.category).toBe('water');
      expect(refreshedIncident.priority).toBe('high');

      // 6. Audit logs recorded
      const audits = await IncidentAudit.find({ incidentId: testIncident._id }).sort({ timestamp: -1 });
      const verifyAudit = audits.find((a) => a.action === 'resolution_verified');
      const resolveAudit = audits.find((a) => a.action === 'incident_resolved');

      expect(verifyAudit).toBeDefined();
      expect(verifyAudit.actorId.toString()).toBe(supervisorUser._id.toString());
      expect(verifyAudit.actorRole).toBe('supervisor');

      expect(resolveAudit).toBeDefined();
      expect(resolveAudit.actorId.toString()).toBe(supervisorUser._id.toString());
      expect(resolveAudit.afterState.status).toBe('resolved');
    });

    it('should reject verification if resolution is already verified with 409', async () => {
      // First verification
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'First verification' });

      // Second verification attempt
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Duplicate verification' });

      expect(res.statusCode).toBe(409);
      expect(res.body.error).toMatch(/not pending supervisor verification/i);
    });
  });

  describe('5. POST /api/resolutions/:id/reject (Reject Resolution & Request Rework)', () => {
    it('should reject resolution, transition assignment to rework_required, leave incident in_progress, and log audit', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          reason: 'Cold-mix asphalt patch was not compacted level with curb line. Re-excavate edges and compact with vibratory roller.'
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution.verificationStatus).toBe('rejected_by_supervisor');
      expect(res.body.data.resolution.verificationNotes).toBe('Cold-mix asphalt patch was not compacted level with curb line. Re-excavate edges and compact with vibratory roller.');
      expect(res.body.data.assignment.status).toBe('rework_required');

      // 1. Assignment status transitions to rework_required
      const refreshedAssignment = await Assignment.findById(testAssignment._id);
      expect(refreshedAssignment.status).toBe('rework_required');

      // 2. Incident status remains in_progress (NOT resolved, NOT rejected)
      const refreshedIncident = await Incident.findById(testIncident._id);
      expect(refreshedIncident.status).toBe('in_progress');
      expect(refreshedIncident.resolvedAt).toBeNull();

      // 3. Citizen Report remains in_progress
      const refreshedReport = await Report.findById(testReport._id);
      expect(refreshedReport.status).toBe('in_progress');

      // 4. Audit log recorded
      const rejectAudit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'resolution_rejected'
      });
      expect(rejectAudit).toBeDefined();
      expect(rejectAudit.actorId.toString()).toBe(supervisorUser._id.toString());
      expect(rejectAudit.afterState.assignmentStatus).toBe('rework_required');
    });

    it('should reject resolution rejection if reason is missing or shorter than 10 characters with 400', async () => {
      // Missing reason
      const resMissing = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({});
      expect(resMissing.statusCode).toBe(400);
      expect(resMissing.body.error).toMatch(/reason is required/i);

      // Too short reason (< 10 chars)
      const resShort = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Redo it' });
      expect(resShort.statusCode).toBe(400);
      expect(resShort.body.error).toMatch(/at least 10 characters/i);
    });

    it('should enable field worker to restart work on assignment (rework_required -> in_progress)', async () => {
      // Supervisor rejects
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Re-excavate edges and recompact asphalt.' });

      // Worker checks my tasks
      const resTasks = await request(app)
        .get('/api/assignments/my-tasks?status=rework_required')
        .set('Authorization', `Bearer ${workerToken1}`);
      expect(resTasks.statusCode).toBe(200);
      expect(resTasks.body.data.length).toBe(1);

      // Worker starts rework
      const resStart = await request(app)
        .post(`/api/assignments/${testAssignment._id}/start`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(resStart.statusCode).toBe(200);
      expect(resStart.body.data.status).toBe('in_progress');

      const refreshedAssignment = await Assignment.findById(testAssignment._id);
      expect(refreshedAssignment.status).toBe('in_progress');
    });
  });

  describe('6. Concurrency & Conflicting Decision Tests', () => {
    it('should reject verification if resolution was already rejected with 409', async () => {
      // Supervisor 1 rejects
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Edge compaction was incomplete.' });

      // Supervisor 2 attempts to verify
      const resVerify = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ verificationNotes: 'Looks acceptable to me.' });

      expect(resVerify.statusCode).toBe(409);
      expect(resVerify.body.error).toMatch(/not pending supervisor verification/i);
    });

    it('should reject rejection if resolution was already verified with 409', async () => {
      // Supervisor 1 verifies
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Work approved.' });

      // Supervisor 2 attempts to reject
      const resReject = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ reason: 'I disagree with the repair approach.' });

      expect(resReject.statusCode).toBe(409);
      expect(resReject.body.error).toMatch(/not pending supervisor verification/i);
    });
  });

  describe('7. Failure & Standalone Rollback Compensation Tests', () => {
    it('should rollback verification if incident update fails during standalone execution', async () => {
      // Spy on Incident.findOneAndUpdate to simulate failure
      const originalFindOneAndUpdate = Incident.findOneAndUpdate;
      jest.spyOn(Incident, 'findOneAndUpdate').mockImplementationOnce(() => {
        throw new Error('Simulated database crash during incident resolution update');
      });

      const resFail = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Verification during failure' });

      expect(resFail.statusCode).toBe(500);

      // Verify compensation rollback: Resolution remains pending_supervisor and Incident remains in_progress
      const refreshedResolution = await Resolution.findById(testResolution._id);
      expect(refreshedResolution.verificationStatus).toBe('pending_supervisor');
      expect(refreshedResolution.verifiedBy).toBeNull();

      const refreshedIncident = await Incident.findById(testIncident._id);
      expect(refreshedIncident.status).toBe('in_progress');
      expect(refreshedIncident.resolvedAt).toBeNull();

      // Restore mock
      Incident.findOneAndUpdate = originalFindOneAndUpdate;
    });

    it('should rollback rejection if assignment update fails during standalone execution', async () => {
      // Spy on Assignment.findByIdAndUpdate to simulate failure
      const originalFindByIdAndUpdate = Assignment.findByIdAndUpdate;
      jest.spyOn(Assignment, 'findByIdAndUpdate').mockImplementationOnce(() => {
        throw new Error('Simulated database crash during assignment rework update');
      });

      const resFail = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Re-excavate edges and recompact asphalt.' });

      expect(resFail.statusCode).toBe(500);

      // Verify compensation rollback: Resolution remains pending_supervisor and Assignment remains work_completed
      const refreshedResolution = await Resolution.findById(testResolution._id);
      expect(refreshedResolution.verificationStatus).toBe('pending_supervisor');

      const refreshedAssignment = await Assignment.findById(testAssignment._id);
      expect(refreshedAssignment.status).toBe('work_completed');

      // Restore mock
      Assignment.findByIdAndUpdate = originalFindByIdAndUpdate;
    });
  });

  describe('8. State Consistency & Incompatible Incident State Tests', () => {
    it('should reject verification if incident has subsequently become rejected with 409 and not alter incident status', async () => {
      // Incident becomes rejected in parallel or before verification
      testIncident.status = 'rejected';
      testIncident.rejectedAt = new Date();
      await testIncident.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Attempting to verify on a rejected incident' });

      expect(res.statusCode).toBe(409);
      expect(res.body.error).toMatch(/incompatible status 'rejected'/i);

      // Verify incident remains rejected and NOT resolved
      const refreshedIncident = await Incident.findById(testIncident._id);
      expect(refreshedIncident.status).toBe('rejected');
      expect(refreshedIncident.status).not.toBe('resolved');
      expect(refreshedIncident.resolvedAt).toBeNull();
    });

    it('should reject resolution rejection if incident has subsequently become rejected with 409', async () => {
      // Incident becomes rejected
      testIncident.status = 'rejected';
      testIncident.rejectedAt = new Date();
      await testIncident.save();

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Attempting rework on a rejected incident' });

      expect(res.statusCode).toBe(409);
      expect(res.body.error).toMatch(/cannot reject resolution for a rejected incident/i);

      // Verify assignment was NOT moved to rework_required
      const refreshedAssignment = await Assignment.findById(testAssignment._id);
      expect(refreshedAssignment.status).toBe('work_completed');
    });
  });
});
