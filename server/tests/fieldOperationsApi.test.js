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

describe('M4C.3 — Field Operations & Work Assignment REST API Suite', () => {
  let citizenUser, citizenToken;
  let fieldWorkerUser1, workerToken1;
  let fieldWorkerUser2, workerToken2;
  let supervisorUser, supervisorToken;
  let authorityUser, authorityToken;
  let adminUser, adminToken;
  let testReport, testIncident;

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

    // 2. Field Worker 1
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

    // 3. Field Worker 2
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
      referenceId: 'CS-20260924-R999',
      title: 'Water pipe burst flooding street',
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
      referenceId: 'INC-2026-0099',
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
  });

  describe('1. Authentication & RBAC Access Control', () => {
    it('should reject unauthenticated requests to assignment dispatch and worker endpoints with 401', async () => {
      const res1 = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .send({ instructions: 'Test' });
      expect(res1.statusCode).toBe(401);

      const res2 = await request(app).get('/api/assignments/my-tasks');
      expect(res2.statusCode).toBe(401);

      const res3 = await request(app).post('/api/assignments/6ab560df73121eeb88a10a8c/accept');
      expect(res3.statusCode).toBe(401);
    });

    it('should forbid citizens from dispatching assignments or accessing worker endpoints with 403', async () => {
      // Citizen tries to dispatch assignment
      const resDispatch = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          instructions: 'Citizen unauthorized dispatch',
          department: 'Water'
        });
      expect(resDispatch.statusCode).toBe(403);

      // Citizen tries to access worker tasks
      const resTasks = await request(app)
        .get('/api/assignments/my-tasks')
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(resTasks.statusCode).toBe(403);
    });

    it('should allow authority, supervisor, and admin to dispatch assignments', async () => {
      // 1. Authority dispatches
      const resAuth = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Repair valve'
        });
      expect(resAuth.statusCode).toBe(201);
      expect(resAuth.body.success).toBe(true);

      // Clear for supervisor test
      await Assignment.deleteMany({});
      await Incident.updateOne({ _id: testIncident._id }, { $set: { activeAssignmentId: null } });

      // 2. Supervisor dispatches
      const resSup = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Supervisor dispatched task'
        });
      expect(resSup.statusCode).toBe(201);
      expect(resSup.body.success).toBe(true);

      // Clear for admin test
      await Assignment.deleteMany({});
      await Incident.updateOne({ _id: testIncident._id }, { $set: { activeAssignmentId: null } });

      // 3. Admin dispatches
      const resAdm = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Admin dispatched task'
        });
      expect(resAdm.statusCode).toBe(201);
      expect(resAdm.body.success).toBe(true);
    });

    it('should forbid field workers from creating assignments on incidents with 403', async () => {
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          department: 'Water',
          instructions: 'Worker trying to dispatch'
        });
      expect(res.statusCode).toBe(403);
    });
  });

  describe('2. POST /api/incidents/:id/assignments (Create Assignment)', () => {
    it('should create an assignment successfully and set Incident.activeAssignmentId', async () => {
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          priority: 'high',
          instructions: 'Excavate 2x2m section, replace damaged PVC connector, backfill with sand.',
          scheduledDate: '2026-09-28T09:00:00.000Z',
          dueDate: '2026-09-30T18:00:00.000Z'
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.assignmentReferenceId).toMatch(/^ASN-\d{4}-\d{4}$/);
      expect(res.body.data.status).toBe('assigned');
      expect(res.body.data.priority).toBe('high');
      expect(res.body.data.assignedWorkerId).toBe(fieldWorkerUser1._id.toString());
      expect(res.body.data.assignedBy).toBe(authorityUser._id.toString());

      // Verify Incident.activeAssignmentId is updated
      const updatedIncident = await Incident.findById(testIncident._id);
      expect(updatedIncident.activeAssignmentId.toString()).toBe(res.body.data._id);

      // Verify IncidentAudit record
      const audit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'assignment_created'
      });
      expect(audit).toBeDefined();
      expect(audit.actorId.toString()).toBe(authorityUser._id.toString());
    });

    it('should reject assignment creation if incident does not exist with 404', async () => {
      const fakeId = '6ab560df73121eeb88a10a8c';
      const res = await request(app)
        .post(`/api/incidents/${fakeId}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water',
          instructions: 'Nonexistent incident'
        });
      expect(res.statusCode).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should reject assignment creation if incident is rejected with 409', async () => {
      testIncident.status = 'rejected';
      await testIncident.save();

      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water',
          instructions: 'Rejected incident dispatch'
        });
      expect(res.statusCode).toBe(409);
      expect(res.body.error).toMatch(/rejected incident/i);
    });

    it('should reject assignment creation if assignedWorkerId is not a field_worker with 422', async () => {
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water',
          assignedWorkerId: citizenUser._id, // Role is 'citizen'
          instructions: 'Assigning to a citizen'
        });
      expect(res.statusCode).toBe(422);
      expect(res.body.error).toMatch(/must have role 'field_worker'/i);
    });

    it('should reject duplicate active assignment creation on the same incident with 409', async () => {
      // Create first assignment
      await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'First assignment'
        });

      // Try creating second active assignment
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water',
          assignedWorkerId: fieldWorkerUser2._id,
          instructions: 'Second conflicting assignment'
        });

      expect(res.statusCode).toBe(409);
      expect(res.body.error).toMatch(/already has an active assignment/i);
    });

    it('should reject dispatch to a worker from a different department without override with 422', async () => {
      // Configure fieldWorkerUser2 with a different department
      await User.updateOne(
        { _id: fieldWorkerUser2._id },
        { $set: { department: 'Parks & Recreation' } }
      );

      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser2._id,
          instructions: 'Fix broken water main valve.'
        });

      expect(res.statusCode).toBe(422);
      expect(res.body.error).toMatch(/Department mismatch/i);
      expect(res.body.error).toMatch(/Cross-department dispatch requires an explicit override/i);
    });

    it('should reject cross-department dispatch when override is true but reason is missing or under 10 chars with 400', async () => {
      await User.updateOne(
        { _id: fieldWorkerUser2._id },
        { $set: { department: 'Parks & Recreation' } }
      );

      const resNoReason = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser2._id,
          instructions: 'Fix broken water main valve.',
          crossDepartmentOverride: true
        });

      expect(resNoReason.statusCode).toBe(400);
      expect(resNoReason.body.error).toMatch(/operational override reason of at least 10 characters/i);

      const resShortReason = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser2._id,
          instructions: 'Fix broken water main valve.',
          crossDepartmentOverride: true,
          crossDepartmentReason: 'Short'
        });

      expect(resShortReason.statusCode).toBe(400);
      expect(resShortReason.body.error).toMatch(/at least 10 characters/i);
    });

    it('should permit authorized cross-department dispatch with override flag, reason, and audit trail', async () => {
      await User.updateOne(
        { _id: fieldWorkerUser2._id },
        { $set: { department: 'Roads & Infrastructure' } }
      );

      const overrideReason = 'Emergency mutual aid dispatch for severe storm drainage backlog.';

      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser2._id,
          instructions: 'Excavate valve trench and assist drainage crew.',
          crossDepartmentOverride: true,
          crossDepartmentReason: overrideReason
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.crossDepartmentOverride).toBe(true);
      expect(res.body.data.crossDepartmentReason).toBe(overrideReason);

      // Verify Assignment document in DB
      const assignmentDoc = await Assignment.findById(res.body.data._id);
      expect(assignmentDoc.crossDepartmentOverride).toBe(true);
      expect(assignmentDoc.crossDepartmentReason).toBe(overrideReason);

      // Verify audit log has cross-department override noted
      const auditLog = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'assignment_created'
      });
      expect(auditLog).toBeDefined();
      expect(auditLog.reason).toContain('Cross-department override');
      expect(auditLog.reason).toContain(overrideReason);
      expect(auditLog.afterState.crossDepartmentOverride).toBe(true);
      expect(auditLog.afterState.crossDepartmentReason).toBe(overrideReason);
    });

    it('should prevent client from bypassing department check by sending worker department in request body', async () => {
      // testIncident.assignedDepartment is 'Water Supply Board'
      // fieldWorkerUser2 belongs to 'Roads & Infrastructure'
      await User.updateOne(
        { _id: fieldWorkerUser2._id },
        { $set: { department: 'Roads & Infrastructure' } }
      );

      // Client attempts to claim department is 'Roads & Infrastructure' in request body to match worker
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Roads & Infrastructure',
          assignedWorkerId: fieldWorkerUser2._id,
          instructions: 'Attempting to bypass department matching by sending matching worker department.'
        });

      // Must be rejected with 422 because incident is authoritatively 'Water Supply Board'
      expect(res.statusCode).toBe(422);
      expect(res.body.error).toMatch(/Department mismatch/i);
      expect(res.body.error).toMatch(/Water Supply Board/i);
      expect(res.body.error).toMatch(/Roads & Infrastructure/i);
    });

    it('should return field workers directory with workerId, department, isActive and approvalStatus', async () => {
      await User.updateOne(
        { _id: fieldWorkerUser1._id },
        { $set: { department: 'Water Supply Board', workerId: 'WRK-2026-0001', approvalStatus: 'approved' } }
      );

      const res = await request(app)
        .get('/api/assignments/workers')
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      const worker1 = res.body.data.find((w) => w._id.toString() === fieldWorkerUser1._id.toString());
      expect(worker1).toBeDefined();
      expect(worker1.name).toBe(fieldWorkerUser1.name);
      expect(worker1.workerId).toBe('WRK-2026-0001');
      expect(worker1.department).toBe('Water Supply Board');
      expect(worker1.isActive).toBe(true);
      expect(worker1.approvalStatus).toBe('approved');
    });
  });

  describe('3. GET /api/assignments/my-tasks (Field Worker My Tasks)', () => {
    let assignment1, assignment2;

    beforeEach(async () => {
      // Create assignment for Worker 1
      const res1 = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          priority: 'high',
          instructions: 'Task for Worker 1'
        });
      assignment1 = res1.body.data;
    });

    it('should return only tasks assigned to the authenticated worker', async () => {
      // Worker 1 fetches tasks
      const resW1 = await request(app)
        .get('/api/assignments/my-tasks')
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(resW1.statusCode).toBe(200);
      expect(resW1.body.success).toBe(true);
      expect(resW1.body.data.length).toBe(1);
      expect(resW1.body.data[0]._id).toBe(assignment1._id);
      expect(resW1.body.data[0].instructions).toBe('Task for Worker 1');

      // Verify sanitized incident projection (least privilege: NO citizen PII)
      const incidentInfo = resW1.body.data[0].incidentId;
      expect(incidentInfo.referenceId).toBe(testIncident.referenceId);
      expect(incidentInfo.title).toBe(testIncident.title);
      expect(incidentInfo.location.address).toBe('14th Cross, 5th Main, Sector 3, HSR Layout');
      expect(incidentInfo.user).toBeUndefined();
      expect(incidentInfo.email).toBeUndefined();
      expect(incidentInfo.phone).toBeUndefined();

      // Worker 2 fetches tasks (should see 0 tasks)
      const resW2 = await request(app)
        .get('/api/assignments/my-tasks')
        .set('Authorization', `Bearer ${workerToken2}`);

      expect(resW2.statusCode).toBe(200);
      expect(resW2.body.data.length).toBe(0);
    });

    it('should filter tasks by status and priority', async () => {
      const res = await request(app)
        .get('/api/assignments/my-tasks?status=assigned&priority=high')
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);

      const resEmpty = await request(app)
        .get('/api/assignments/my-tasks?status=work_completed')
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(resEmpty.statusCode).toBe(200);
      expect(resEmpty.body.data.length).toBe(0);
    });
  });

  describe('4. Status Transitions: Accept & Start', () => {
    let assignment;

    beforeEach(async () => {
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Valve fix'
        });
      assignment = res.body.data;
    });

    it('should allow assigned worker to accept the assignment (assigned -> accepted)', async () => {
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/accept`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('accepted');
      expect(res.body.data.acceptedAt).toBeDefined();

      // Audit logged
      const audit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'assignment_accepted'
      });
      expect(audit).toBeDefined();

      // Hard Invariant: Incident status remains unchanged
      const incident = await Incident.findById(testIncident._id);
      expect(incident.status).toBe('in_progress');
    });

    it('should forbid other workers from accepting someone else assignment with 403', async () => {
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/accept`)
        .set('Authorization', `Bearer ${workerToken2}`);

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toMatch(/only accept assignments assigned to you/i);
    });

    it('should reject repeated accept or invalid transition with 409', async () => {
      // First accept
      await request(app)
        .post(`/api/assignments/${assignment._id}/accept`)
        .set('Authorization', `Bearer ${workerToken1}`);

      // Second accept
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/accept`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.statusCode).toBe(409);
      expect(res.body.error).toMatch(/cannot accept assignment with status 'accepted'/i);
    });

    it('should allow assigned worker to start work (accepted -> in_progress)', async () => {
      // First accept
      await request(app)
        .post(`/api/assignments/${assignment._id}/accept`)
        .set('Authorization', `Bearer ${workerToken1}`);

      // Then start
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/start`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('in_progress');
      expect(res.body.data.startedAt).toBeDefined();

      // Audit logged
      const audit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'assignment_started'
      });
      expect(audit).toBeDefined();
    });

    it('should reject starting work directly from assigned without accepting with 409', async () => {
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/start`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.statusCode).toBe(409);
      expect(res.body.error).toMatch(/cannot start assignment with status 'assigned'/i);
    });
  });

  describe('5. Submit Resolution (POST /api/assignments/:id/resolution)', () => {
    let assignment;

    beforeEach(async () => {
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Replace damaged pipe'
        });
      assignment = res.body.data;

      // Transition to accepted -> in_progress
      await request(app)
        .post(`/api/assignments/${assignment._id}/accept`)
        .set('Authorization', `Bearer ${workerToken1}`);
      await request(app)
        .post(`/api/assignments/${assignment._id}/start`)
        .set('Authorization', `Bearer ${workerToken1}`);
    });

    it('should submit resolution successfully, transition assignment to work_completed, and create Resolution document', async () => {
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Excavated 2x2m trench, replaced burst 4-inch pipe with schedule 80 PVC, pressurized at 60 PSI with zero leaks, and compacted cold patch.',
          beforeImages: [
            {
              url: '/api/resolutions/res_test/evidence/before-1.webp',
              originalName: 'pothole_leak_before.jpg',
              mimeType: 'image/webp',
              size: 142000
            }
          ],
          afterImages: [
            {
              url: '/api/resolutions/res_test/evidence/after-1.webp',
              originalName: 'pothole_leak_after.jpg',
              mimeType: 'image/webp',
              size: 158000
            }
          ]
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.assignment.status).toBe('work_completed');
      expect(res.body.data.assignment.completedAt).toBeDefined();

      expect(res.body.data.resolution.verificationStatus).toBe('pending_supervisor');
      expect(res.body.data.resolution.closureStatus).toBe('open');
      expect(res.body.data.resolution.beforeImages.length).toBe(1);
      expect(res.body.data.resolution.afterImages.length).toBe(1);
      expect(res.body.data.resolution.submittedBy).toBe(fieldWorkerUser1._id.toString());

      // Audit logged
      const audit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'work_submitted'
      });
      expect(audit).toBeDefined();

      // CRITICAL HARD INVARIANT: Incident.status MUST NOT become resolved or closed
      const refreshedIncident = await Incident.findById(testIncident._id);
      expect(refreshedIncident.status).toBe('in_progress');
      expect(refreshedIncident.status).not.toBe('resolved');

      // CRITICAL HARD INVARIANT: Report.status MUST remain untouched
      const refreshedReport = await Report.findById(testReport._id);
      expect(refreshedReport.status).toBe('in_progress');
    });

    it('should forbid other workers from submitting resolution with 403', async () => {
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken2}`)
        .send({
          summary: 'Unauthorized worker trying to submit'
        });

      expect(res.statusCode).toBe(403);
    });

    it('should reject duplicate resolution submissions with 409', async () => {
      // First submission
      await request(app)
        .post(`/api/assignments/${assignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'First complete submission'
        });

      // Second duplicate submission
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Duplicate submission attempt'
        });

      expect(res.statusCode).toBe(409);
    });

    it('should reject resolution submission if summary is missing with 400', async () => {
      const res = await request(app)
        .post(`/api/assignments/${assignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: ''
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/summary is required/i);
    });
  });

  describe('6. GET /api/incidents/:id/assignments & GET /api/assignments/:id', () => {
    let assignment;

    beforeEach(async () => {
      const res = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Inspect site'
        });
      assignment = res.body.data;
    });

    it('should allow authority/supervisor to list all incident assignments with resolution details', async () => {
      const res = await request(app)
        .get(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0]._id).toBe(assignment._id);
      expect(res.body.data[0].assignedWorkerId.name).toBe('Bob Worker 1');
    });

    it('should allow authority, supervisor, and admin to view assignment details with 200', async () => {
      // Supervisor views assignment
      const resSup = await request(app)
        .get(`/api/assignments/${assignment._id}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resSup.statusCode).toBe(200);
      expect(resSup.body.success).toBe(true);
      expect(resSup.body.data._id).toBe(assignment._id);

      // Authority views assignment
      const resAuth = await request(app)
        .get(`/api/assignments/${assignment._id}`)
        .set('Authorization', `Bearer ${authorityToken}`);
      expect(resAuth.statusCode).toBe(200);
      expect(resAuth.body.success).toBe(true);
      expect(resAuth.body.data._id).toBe(assignment._id);

      // Admin views assignment
      const resAdm = await request(app)
        .get(`/api/assignments/${assignment._id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resAdm.statusCode).toBe(200);
      expect(resAdm.body.success).toBe(true);
      expect(resAdm.body.data._id).toBe(assignment._id);
    });

    it('should forbid citizens from viewing assignment details with 403', async () => {
      const resCit = await request(app)
        .get(`/api/assignments/${assignment._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(resCit.statusCode).toBe(403);
    });

    it('should retrieve single assignment details for assigned worker', async () => {
      const res = await request(app)
        .get(`/api/assignments/${assignment._id}`)
        .set('Authorization', `Bearer ${workerToken1}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data._id).toBe(assignment._id);
      expect(res.body.data.instructions).toBe('Inspect site');
    });

    it('should forbid unassigned worker from viewing another worker assignment details with 403', async () => {
      const res = await request(app)
        .get(`/api/assignments/${assignment._id}`)
        .set('Authorization', `Bearer ${workerToken2}`);

      expect(res.statusCode).toBe(403);
    });
  });

  describe('7. Pre-Merge Architecture Verification Tests', () => {
    it('Active Assignment Lifecycle: should correctly track activeAssignmentId through creation, acceptance, start, completion, and subsequent assignment creation', async () => {
      // Step A: Assignment 1 Created
      const resA1 = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Initial phase 1 repair'
        });
      expect(resA1.statusCode).toBe(201);
      const a1Id = resA1.body.data._id;

      let inc = await Incident.findById(testIncident._id);
      expect(inc.activeAssignmentId.toString()).toBe(a1Id);

      // Step B: Assignment 1 Accepted
      await request(app)
        .post(`/api/assignments/${a1Id}/accept`)
        .set('Authorization', `Bearer ${workerToken1}`);
      inc = await Incident.findById(testIncident._id);
      expect(inc.activeAssignmentId.toString()).toBe(a1Id);

      // Step C: Assignment 1 Started
      await request(app)
        .post(`/api/assignments/${a1Id}/start`)
        .set('Authorization', `Bearer ${workerToken1}`);
      inc = await Incident.findById(testIncident._id);
      expect(inc.activeAssignmentId.toString()).toBe(a1Id);

      // Step D: Assignment 1 Completed
      await request(app)
        .post(`/api/assignments/${a1Id}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Phase 1 pipe installation complete'
        });
      inc = await Incident.findById(testIncident._id);
      expect(inc.activeAssignmentId.toString()).toBe(a1Id);

      // Step E & F: Later assignment created (e.g. asphalt resurfacing or inspection)
      const resA2 = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          department: 'Road Maintenance',
          assignedWorkerId: fieldWorkerUser2._id,
          instructions: 'Phase 2 road asphalt patching'
        });
      expect(resA2.statusCode).toBe(201);
      const a2Id = resA2.body.data._id;

      inc = await Incident.findById(testIncident._id);
      expect(inc.activeAssignmentId.toString()).toBe(a2Id);
    });

    it('Atomicity & Compensation: should rollback Resolution creation if audit logging fails during standalone submission', async () => {
      // Create and start assignment
      const resA = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Atomicity test assignment'
        });
      const assignmentId = resA.body.data._id;

      await request(app).post(`/api/assignments/${assignmentId}/accept`).set('Authorization', `Bearer ${workerToken1}`);
      await request(app).post(`/api/assignments/${assignmentId}/start`).set('Authorization', `Bearer ${workerToken1}`);

      // Spy on IncidentAudit.create to simulate failure
      const originalCreate = IncidentAudit.create;
      jest.spyOn(IncidentAudit, 'create').mockImplementationOnce(() => {
        throw new Error('Simulated database audit write failure');
      });

      const resFail = await request(app)
        .post(`/api/assignments/${assignmentId}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Resolution during simulated crash'
        });

      expect(resFail.statusCode).toBe(500);

      // Verify compensation: Resolution must NOT exist, and Assignment must remain in_progress
      const orphanedRes = await Resolution.findOne({ assignmentId });
      expect(orphanedRes).toBeNull();

      const refreshedAssignment = await Assignment.findById(assignmentId);
      expect(refreshedAssignment.status).toBe('in_progress');

      // Restore mock
      IncidentAudit.create = originalCreate;
    });

    it('Duplicate Resolution: HTTP duplicate calls must be rejected and exactly one Resolution document must exist', async () => {
      const resA = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          instructions: 'Duplicate resolution test'
        });
      const assignmentId = resA.body.data._id;

      await request(app).post(`/api/assignments/${assignmentId}/accept`).set('Authorization', `Bearer ${workerToken1}`);
      await request(app).post(`/api/assignments/${assignmentId}/start`).set('Authorization', `Bearer ${workerToken1}`);

      // First submission
      const res1 = await request(app)
        .post(`/api/assignments/${assignmentId}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({ summary: 'First resolution submission' });
      expect(res1.statusCode).toBe(201);

      // Second duplicate submission
      const res2 = await request(app)
        .post(`/api/assignments/${assignmentId}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({ summary: 'Second resolution submission attempt' });
      expect(res2.statusCode).toBe(409);

      // Count resolution documents in DB
      const resCount = await Resolution.countDocuments({ assignmentId });
      expect(resCount).toBe(1);
    });

    it('Incident & Report Immutability: Resolution submission must NOT modify Incident/Report statuses or categories', async () => {
      const resA = await request(app)
        .post(`/api/incidents/${testIncident._id}/assignments`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          department: 'Water Supply Board',
          assignedWorkerId: fieldWorkerUser1._id,
          priority: 'high',
          instructions: 'Immutability check assignment'
        });
      const assignmentId = resA.body.data._id;

      await request(app).post(`/api/assignments/${assignmentId}/accept`).set('Authorization', `Bearer ${workerToken1}`);
      await request(app).post(`/api/assignments/${assignmentId}/start`).set('Authorization', `Bearer ${workerToken1}`);

      // Pre-resolution state checks
      const preInc = await Incident.findById(testIncident._id);
      const preRep = await Report.findById(testReport._id);
      expect(preInc.status).toBe('in_progress');
      expect(preInc.category).toBe('water');
      expect(preInc.priority).toBe('high');
      expect(preRep.status).toBe('in_progress');
      expect(preRep.category).toBe('water');

      // Submit resolution
      const resSub = await request(app)
        .post(`/api/assignments/${assignmentId}/resolution`)
        .set('Authorization', `Bearer ${workerToken1}`)
        .send({
          summary: 'Work completed check'
        });
      expect(resSub.statusCode).toBe(201);

      // Post-resolution state checks
      const postInc = await Incident.findById(testIncident._id);
      const postRep = await Report.findById(testReport._id);

      expect(postInc.status).toBe('in_progress');
      expect(postInc.status).not.toBe('resolved');
      expect(postInc.status).not.toBe('closed');
      expect(postInc.category).toBe('water');
      expect(postInc.priority).toBe('high');

      expect(postRep.status).toBe('in_progress');
      expect(postRep.category).toBe('water');
    });

    it('Public Registration: Self-registration with privileged roles must be rejected and citizen-only registration enforced', async () => {
      // 1. Privileged role registration attempt must be rejected with 400
      const resPrivileged = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Hacker User',
          email: 'hacker@attacker.com',
          password: 'Password123',
          role: 'admin' // Malicious attempt to self-escalate
        });

      expect(resPrivileged.statusCode).toBe(400);
      expect(resPrivileged.body.success).toBe(false);
      expect(JSON.stringify(resPrivileged.body)).toMatch(/citizen accounts only/i);

      const savedHacker = await User.findOne({ email: 'hacker@attacker.com' });
      expect(savedHacker).toBeNull();

      // 2. Legitimate citizen registration succeeds with 201
      const resCitizen = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Valid Citizen',
          email: 'valid.citizen@example.com',
          password: 'Password123',
          role: 'citizen'
        });

      expect(resCitizen.statusCode).toBe(201);
      expect(resCitizen.body.success).toBe(true);
      expect(resCitizen.body.data.user.role).toBe('citizen');

      const savedCitizen = await User.findOne({ email: 'valid.citizen@example.com' });
      expect(savedCitizen).toBeDefined();
      expect(savedCitizen.role).toBe('citizen');
    });
  });
});
