const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const User = require('../src/models/User');
const Report = require('../src/models/Report');
const Incident = require('../src/models/Incident');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const { deriveCitizenLifecycle } = require('../src/utils/lifecycleProjection');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('Citizen Lifecycle Projection & Worker Directory API', () => {
  let citizenToken, citizenUser;
  let authorityToken, authorityUser;
  let supervisorToken, supervisorUser;
  let workerUser, worker2User;

  beforeEach(async () => {
    // 1. Citizen
    citizenUser = await User.create({
      name: 'Citizen Jane',
      email: 'jane@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const citLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'jane@example.com', password: 'Password123' });
    citizenToken = citLogin.body.data.token;

    // 2. Authority
    authorityUser = await User.create({
      name: 'Officer Davis',
      email: 'davis@authority.gov',
      password: 'Password123',
      role: 'authority'
    });
    const authLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'davis@authority.gov', password: 'Password123' });
    authorityToken = authLogin.body.data.token;

    // 3. Supervisor
    supervisorUser = await User.create({
      name: 'Supervisor Vance',
      email: 'vance@supervisor.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const supLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'vance@supervisor.gov', password: 'Password123' });
    supervisorToken = supLogin.body.data.token;

    // 4. Field Workers
    workerUser = await User.create({
      name: 'Worker Bob',
      email: 'bob@field.gov',
      password: 'Password123',
      role: 'field_worker'
    });
    worker2User = await User.create({
      name: 'Worker Alice',
      email: 'alice@field.gov',
      password: 'Password123',
      role: 'field_worker'
    });
  });

  describe('Worker Directory API - GET /api/assignments/workers', () => {
    it('should return 200 and list of field workers for authority role', async () => {
      const res = await request(app)
        .get('/api/assignments/workers')
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(2);

      const names = res.body.data.map((w) => w.name);
      expect(names).toContain('Worker Bob');
      expect(names).toContain('Worker Alice');

      // Ensure roles are strictly field_worker and non-field-workers are excluded
      for (const worker of res.body.data) {
        expect(worker.role).toBe('field_worker');
      }
    });

    it('should return 200 for supervisor role', async () => {
      const res = await request(app)
        .get('/api/assignments/workers')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(2);
    });

    it('should deny access (403) for citizen role', async () => {
      const res = await request(app)
        .get('/api/assignments/workers')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should deny access (401) for unauthenticated request', async () => {
      const res = await request(app).get('/api/assignments/workers');

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('deriveCitizenLifecycle pure projection unit logic', () => {
    it('should project Step 1 (Submitted) for unlinked reports without mutating source status', () => {
      const report = { status: 'submitted', incidentId: null };
      const lifecycle = deriveCitizenLifecycle(report, null, null, null);

      expect(lifecycle.step).toBe(1);
      expect(lifecycle.status).toBe('submitted');
      expect(lifecycle.label).toBe('Submitted');
    });

    it('should project Step 2 (Under Review) when linked to an incident without active assignment', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'in_progress', assignedDepartment: 'Roads' };
      const lifecycle = deriveCitizenLifecycle(report, incident, null, null);

      expect(lifecycle.step).toBe(2);
      expect(lifecycle.status).toBe('under_review');
      expect(lifecycle.label).toBe('Under Review');
      expect(lifecycle.incidentReferenceId).toBe('INC-2026-0001');
      expect(lifecycle.assignedDepartment).toBe('Roads');
    });

    it('should project Step 3 (Assigned) when work order is dispatched', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'in_progress' };
      const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'assigned' };
      const lifecycle = deriveCitizenLifecycle(report, incident, assignment, null);

      expect(lifecycle.step).toBe(3);
      expect(lifecycle.status).toBe('assigned');
      expect(lifecycle.label).toBe('Assigned');
      expect(lifecycle.assignmentReferenceId).toBe('ASN-2026-0001');
    });

    it('should project Step 3 (In Progress) when assignment is accepted or in_progress', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'in_progress' };
      const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'in_progress' };
      const lifecycle = deriveCitizenLifecycle(report, incident, assignment, null);

      expect(lifecycle.step).toBe(3);
      expect(lifecycle.status).toBe('in_progress');
      expect(lifecycle.label).toBe('In Progress');
    });

    it('should keep Step 3 (In Progress) and NOT jump to Step 4 when work is completed pending verification', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'in_progress' };
      const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'work_completed' };
      const resolution = { verificationStatus: 'pending_supervisor' };
      const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

      expect(lifecycle.step).toBe(3);
      expect(lifecycle.status).toBe('in_progress');
      expect(lifecycle.label).toBe('Work Completed (Pending Verification)');
      expect(lifecycle.verificationStatus).toBe('pending_supervisor');
    });

    it('should keep Step 3 (Rework Required) when supervisor rejects resolution', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'in_progress' };
      const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'rework_required' };
      const resolution = { verificationStatus: 'rejected_by_supervisor' };
      const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

      expect(lifecycle.step).toBe(3);
      expect(lifecycle.status).toBe('in_progress');
      expect(lifecycle.label).toBe('Rework Required');
      expect(lifecycle.verificationStatus).toBe('rejected_by_supervisor');
    });

    it('should project Step 4 (Resolved) once supervisor verifies resolution', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'resolved' };
      const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'work_completed' };
      const resolution = { verificationStatus: 'verified', closureStatus: 'open' };
      const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

      expect(lifecycle.step).toBe(4);
      expect(lifecycle.status).toBe('resolved');
      expect(lifecycle.label).toBe('Resolved');
      expect(lifecycle.verificationStatus).toBe('verified');
    });

    it('should project Step 4 (Resolved & Closed) when officially closed', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'resolved' };
      const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'work_completed' };
      const resolution = { verificationStatus: 'verified', closureStatus: 'closed' };
      const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

      expect(lifecycle.step).toBe(4);
      expect(lifecycle.status).toBe('resolved');
      expect(lifecycle.label).toBe('Resolved & Closed');
    });

    it('should project Step 0 (Rejected) when incident is rejected', () => {
      const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
      const incident = { referenceId: 'INC-2026-0001', status: 'rejected' };
      const lifecycle = deriveCitizenLifecycle(report, incident, null, null);

      expect(lifecycle.step).toBe(0);
      expect(lifecycle.status).toBe('rejected');
      expect(lifecycle.label).toBe('Rejected / Closed');
    });

    describe('Step 4 Invariant & Inconsistent State Regression Tests', () => {
      it('Case 1: incident resolved but resolution unverified -> MUST NOT reach Step 4', () => {
        const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
        const incident = { referenceId: 'INC-2026-0001', status: 'resolved' };
        const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'work_completed' };
        const resolution = { verificationStatus: 'pending_supervisor', closureStatus: 'open' };

        const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

        expect(lifecycle.step).toBe(3);
        expect(lifecycle.status).toBe('in_progress');
        expect(lifecycle.label).toBe('Work Completed (Pending Verification)');
        expect(lifecycle.verificationStatus).toBe('pending_supervisor');
      });

      it('Case 2: resolution verified but incident not resolved -> MUST NOT reach Step 4', () => {
        const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
        const incident = { referenceId: 'INC-2026-0001', status: 'in_progress' };
        const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'work_completed' };
        const resolution = { verificationStatus: 'verified', closureStatus: 'open' };

        const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

        expect(lifecycle.step).toBe(3);
        expect(lifecycle.status).toBe('in_progress');
        expect(lifecycle.label).toBe('Repairs Verified (Pending Incident Resolution)');
        expect(lifecycle.verificationStatus).toBe('verified');
      });

      it('Case 3a: resolution missing completely while incident is resolved (without assignment) -> MUST NOT reach Step 4', () => {
        const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
        const incident = { referenceId: 'INC-2026-0001', status: 'resolved' };

        const lifecycle = deriveCitizenLifecycle(report, incident, null, null);

        expect(lifecycle.step).toBe(2);
        expect(lifecycle.status).toBe('under_review');
        expect(lifecycle.label).toBe('Under Review');
        expect(lifecycle.description).toMatch(/awaiting verified repair evidence/i);
      });

      it('Case 3b: resolution missing completely while incident is resolved (with assigned work order) -> MUST NOT reach Step 4', () => {
        const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
        const incident = { referenceId: 'INC-2026-0001', status: 'resolved' };
        const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'assigned' };

        const lifecycle = deriveCitizenLifecycle(report, incident, assignment, null);

        expect(lifecycle.step).toBe(3);
        expect(lifecycle.status).toBe('assigned');
        expect(lifecycle.label).toBe('Assigned');
      });

      it('Case 4: both conditions satisfied (incident resolved AND resolution verified) -> MUST reach Step 4', () => {
        const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
        const incident = { referenceId: 'INC-2026-0001', status: 'resolved' };
        const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'work_completed' };
        const resolution = { verificationStatus: 'verified', closureStatus: 'open' };

        const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

        expect(lifecycle.step).toBe(4);
        expect(lifecycle.status).toBe('resolved');
        expect(lifecycle.label).toBe('Resolved');
        expect(lifecycle.verificationStatus).toBe('verified');
        expect(lifecycle.description).toMatch(/repairs completed and verified/i);
      });

      it('Case 4b: both conditions satisfied AND officially closed -> MUST reach Step 4 Resolved & Closed', () => {
        const report = { status: 'submitted', incidentId: new mongoose.Types.ObjectId() };
        const incident = { referenceId: 'INC-2026-0001', status: 'resolved' };
        const assignment = { assignmentReferenceId: 'ASN-2026-0001', department: 'Roads', status: 'work_completed' };
        const resolution = { verificationStatus: 'verified', closureStatus: 'closed' };

        const lifecycle = deriveCitizenLifecycle(report, incident, assignment, resolution);

        expect(lifecycle.step).toBe(4);
        expect(lifecycle.status).toBe('resolved');
        expect(lifecycle.label).toBe('Resolved & Closed');
        expect(lifecycle.closureStatus).toBe('closed');
      });
    });
  });

  describe('End-to-End Report Endpoint Lifecycle Projection', () => {
    it('should project lifecycles across stages and keep Report.status intact in MongoDB', async () => {
      // 1. Citizen creates two reports (both potholes on same road)
      const r1 = await Report.create({
        userId: citizenUser._id,
        referenceId: 'CS-20261017-R001',
        title: 'Pothole 1 on 5th Cross',
        description: 'Large deep pothole',
        category: 'roads',
        location: { address: '5th Cross', coordinates: { latitude: 12.9, longitude: 77.5 } },
        status: 'submitted'
      });

      const r2 = await Report.create({
        userId: citizenUser._id,
        referenceId: 'CS-20261017-R002',
        title: 'Pothole 2 on 5th Cross',
        description: 'Second pothole near the corner',
        category: 'roads',
        location: { address: '5th Cross near corner', coordinates: { latitude: 12.9001, longitude: 77.5001 } },
        status: 'submitted'
      });

      // Verification Step 1: Citizen views unlinked report
      const resStep1 = await request(app)
        .get(`/api/reports/${r1._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resStep1.statusCode).toBe(200);
      expect(resStep1.body.data.report.status).toBe('submitted'); // DB source intact
      expect(resStep1.body.data.report.citizenLifecycle.step).toBe(1);
      expect(resStep1.body.data.report.citizenLifecycle.label).toBe('Submitted');

      // 2. Authority creates an incident from r1 and links r2
      const inc = await Incident.create({
        referenceId: 'INC-2026-0001',
        title: 'Pothole Cluster 5th Cross',
        category: 'roads',
        status: 'investigating',
        priority: 'high',
        location: { address: '5th Cross', coordinates: { latitude: 12.9, longitude: 77.5 } },
        primaryReportId: r1._id,
        reportIds: [r1._id, r2._id],
        assignedDepartment: 'Roads & Infrastructure',
        createdBy: authorityUser._id
      });

      await Report.updateOne({ _id: r1._id }, { $set: { incidentId: inc._id } });
      await Report.updateOne({ _id: r2._id }, { $set: { incidentId: inc._id } });

      // Verification Step 2: Under Review for both linked reports
      const resStep2_r1 = await request(app)
        .get(`/api/reports/${r1._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);
      const resStep2_r2 = await request(app)
        .get(`/api/reports/${r2._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resStep2_r1.body.data.report.citizenLifecycle.step).toBe(2);
      expect(resStep2_r1.body.data.report.citizenLifecycle.label).toBe('Under Review');
      expect(resStep2_r1.body.data.report.incidentId.referenceId).toBe('INC-2026-0001');

      // Both reports must derive identical lifecycle
      expect(resStep2_r2.body.data.report.citizenLifecycle.step).toBe(2);
      expect(resStep2_r2.body.data.report.citizenLifecycle.label).toBe('Under Review');
      expect(resStep2_r2.body.data.report.incidentId.referenceId).toBe('INC-2026-0001');

      // Crucial requirement: DB status must STILL be 'submitted'
      const checkR1Db = await Report.findById(r1._id);
      expect(checkR1Db.status).toBe('submitted');

      // 3. Authority dispatches work order to workerBob
      const assignment = await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0001',
        incidentId: inc._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: workerUser._id,
        assignedBy: authorityUser._id,
        status: 'assigned',
        instructions: 'Repair potholes with cold mix asphalt'
      });
      await Incident.updateOne({ _id: inc._id }, { $set: { activeAssignmentId: assignment._id, status: 'in_progress' } });

      // Verification Step 3: Assigned
      const resStep3 = await request(app)
        .get(`/api/reports/${r1._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resStep3.body.data.report.citizenLifecycle.step).toBe(3);
      expect(resStep3.body.data.report.citizenLifecycle.label).toBe('Assigned');
      expect(resStep3.body.data.report.citizenLifecycle.assignmentReferenceId).toBe('ASN-2026-0001');

      // 4. Worker completes work; resolution submitted pending supervisor verification
      await Assignment.updateOne({ _id: assignment._id }, { $set: { status: 'work_completed' } });
      const resolution = await Resolution.create({
        incidentId: inc._id,
        assignmentId: assignment._id,
        submittedBy: workerUser._id,
        summary: 'Both potholes filled with high-grade bitumen.',
        beforeImages: [{ url: '/evidence/before.jpg', originalName: 'before.jpg' }],
        afterImages: [{ url: '/evidence/after.jpg', originalName: 'after.jpg' }],
        verificationStatus: 'pending_supervisor',
        closureStatus: 'open'
      });

      // Must stay at Step 3 (Pending Verification) and NOT jump to Step 4
      const resPendingVerification = await request(app)
        .get(`/api/reports/${r1._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resPendingVerification.body.data.report.citizenLifecycle.step).toBe(3);
      expect(resPendingVerification.body.data.report.citizenLifecycle.label).toBe('Work Completed (Pending Verification)');
      expect(resPendingVerification.body.data.report.citizenLifecycle.verificationStatus).toBe('pending_supervisor');

      // 5. Supervisor verifies resolution
      await Resolution.updateOne(
        { _id: resolution._id },
        {
          $set: {
            verificationStatus: 'verified',
            verifiedBy: supervisorUser._id,
            verifiedAt: new Date(),
            verificationNotes: 'Repair verified compliant with municipal standards.'
          }
        }
      );
      await Incident.updateOne({ _id: inc._id }, { $set: { status: 'resolved', resolvedAt: new Date() } });

      // Verification Step 4: Resolved
      const resStep4 = await request(app)
        .get(`/api/reports/${r1._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resStep4.body.data.report.citizenLifecycle.step).toBe(4);
      expect(resStep4.body.data.report.citizenLifecycle.label).toBe('Resolved');
      expect(resStep4.body.data.report.citizenLifecycle.verificationStatus).toBe('verified');

      // Verify getUserReports list projection also reflects Step 4
      const resList = await request(app)
        .get('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resList.statusCode).toBe(200);
      const rep1InList = resList.body.data.reports.find((r) => r.referenceId === 'CS-20261017-R001');
      const rep2InList = resList.body.data.reports.find((r) => r.referenceId === 'CS-20261017-R002');
      expect(rep1InList.citizenLifecycle.step).toBe(4);
      expect(rep2InList.citizenLifecycle.step).toBe(4);

      // Final check: Report.status in MongoDB was NEVER mutated
      const finalR1 = await Report.findById(r1._id);
      const finalR2 = await Report.findById(r2._id);
      expect(finalR1.status).toBe('submitted');
      expect(finalR2.status).toBe('submitted');
    });

    it('should NEVER project Step 4 via HTTP API if incident is prematurely resolved without verified repair resolution', async () => {
      // 1. Citizen submits report
      const rep = await Report.create({
        userId: citizenUser._id,
        referenceId: 'CS-20261017-R999',
        title: 'Broken Water Main',
        description: 'Flooding street',
        category: 'water',
        location: { address: '99 Boulevard', coordinates: { latitude: 12.91, longitude: 77.51 } },
        status: 'submitted'
      });

      // 2. Incident created and immediately/prematurely marked resolved by authority without work order or verification evidence
      const inc = await Incident.create({
        referenceId: 'INC-2026-9999',
        title: 'Water Main Incident',
        category: 'water',
        status: 'resolved',
        resolvedAt: new Date(),
        priority: 'high',
        location: { address: '99 Boulevard', coordinates: { latitude: 12.91, longitude: 77.51 } },
        primaryReportId: rep._id,
        reportIds: [rep._id],
        createdBy: authorityUser._id
      });
      await Report.updateOne({ _id: rep._id }, { $set: { incidentId: inc._id } });

      // 3. Citizen fetches report detail
      const res = await request(app)
        .get(`/api/reports/${rep._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      // Invariant: MUST NOT reach Step 4 Resolved because repair evidence/verification is completely missing
      expect(res.body.data.report.citizenLifecycle.step).not.toBe(4);
      expect(res.body.data.report.citizenLifecycle.step).toBe(2);
      expect(res.body.data.report.citizenLifecycle.label).toBe('Under Review');
      expect(res.body.data.report.citizenLifecycle.description).toMatch(/awaiting verified repair evidence/i);
    });

    it('should accurately explain the distinction between intake report status and linked incident status via lifecycleExplanation', async () => {
      // 1. Citizen submits report (report.status === 'submitted')
      const rep = await Report.create({
        userId: citizenUser._id,
        referenceId: 'CS-20261017-R1000',
        title: 'Dangerous Sinkhole on 5th Ave',
        description: 'Sinkhole collapsing pavement',
        category: 'roads',
        location: { address: '5th Ave & 2nd St', coordinates: { latitude: 12.92, longitude: 77.52 } },
        status: 'submitted'
      });

      // 2. Incident created and resolved with verified repair resolution
      const inc = await Incident.create({
        referenceId: 'INC-2026-1000',
        title: 'Dangerous Sinkhole on 5th Ave',
        category: 'roads',
        status: 'resolved',
        resolvedAt: new Date(),
        priority: 'high',
        location: { address: '5th Ave & 2nd St', coordinates: { latitude: 12.92, longitude: 77.52 } },
        primaryReportId: rep._id,
        reportIds: [rep._id],
        createdBy: authorityUser._id
      });
      await Report.updateOne({ _id: rep._id }, { $set: { incidentId: inc._id } });

      const asg = await Assignment.create({
        assignmentReferenceId: 'ASG-2026-1000',
        incidentId: inc._id,
        assignedWorkerId: workerUser._id,
        assignedBy: supervisorUser._id,
        department: 'Roads & Infrastructure',
        status: 'work_completed',
        priority: 'high',
        instructions: 'Repair sinkhole',
        completedAt: new Date()
      });

      await Resolution.create({
        assignmentId: asg._id,
        incidentId: inc._id,
        submittedBy: workerUser._id,
        verificationStatus: 'verified',
        closureStatus: 'closed',
        citizenFeedback: { status: 'confirmed' },
        summary: 'Sinkhole repaired and paved',
        beforeImages: [{ url: '/api/resolutions/1/before.jpg', filename: 'before.jpg' }],
        afterImages: [{ url: '/api/resolutions/1/after.jpg', filename: 'after.jpg' }]
      });

      // 3. Citizen fetches report detail
      const res = await request(app)
        .get(`/api/reports/${rep._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      const lifecycle = res.body.data.report.citizenLifecycle;
      expect(lifecycle.step).toBe(4);
      expect(lifecycle.status).toBe('resolved');
      expect(lifecycle.reportStatus).toBe('submitted');
      expect(lifecycle.incidentStatus).toBe('resolved');
      expect(lifecycle.lifecycleExplanation).toMatch(/Intake report record is submitted; operational incident has been fully resolved and verified/i);
    });
  });
});
