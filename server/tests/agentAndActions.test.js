const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Assignment = require('../src/models/Assignment');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const ActionProposal = require('../src/models/ActionProposal');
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

describe('Phase C & D — CivicOps Agent & Controlled Actions Test Suite', () => {
  let adminUser, adminToken;
  let supervisorUser, supervisorToken;
  let supervisorUser2, supervisorToken2;
  let authorityUser, authorityToken;
  let workerUser, workerToken;
  let citizenUser1, citizenToken1;
  let citizenUser2, citizenToken2;
  let incident, report1, report2;

  beforeEach(async () => {
    // 1. Users
    adminUser = await User.create({
      name: 'City Admin',
      email: 'admin@civicsense.gov',
      password: 'Password123',
      role: 'admin'
    });
    const resAdm = await request(app).post('/api/auth/login').send({
      email: 'admin@civicsense.gov',
      password: 'Password123'
    });
    adminToken = resAdm.body.data.token;

    supervisorUser = await User.create({
      name: 'Supervisor Steve',
      email: 'supervisor.steve@civicsense.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'supervisor.steve@civicsense.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    supervisorUser2 = await User.create({
      name: 'Supervisor Samantha',
      email: 'supervisor.samantha@civicsense.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resSup2 = await request(app).post('/api/auth/login').send({
      email: 'supervisor.samantha@civicsense.gov',
      password: 'Password123'
    });
    supervisorToken2 = resSup2.body.data.token;

    authorityUser = await User.create({
      name: 'Chief Roads Officer',
      email: 'authority.roads@civicsense.gov',
      password: 'Password123',
      role: 'authority',
      department: 'Roads & Infrastructure'
    });
    const resAuth = await request(app).post('/api/auth/login').send({
      email: 'authority.roads@civicsense.gov',
      password: 'Password123'
    });
    authorityToken = resAuth.body.data.token;

    workerUser = await User.create({
      name: 'Dave FieldWorker',
      email: 'dave@civicsense.gov',
      password: 'Password123',
      role: 'field_worker',
      department: 'Roads & Infrastructure',
      workerId: 'WRK-2026-0099',
      approvalStatus: 'approved',
      isActive: true
    });
    const resWk = await request(app).post('/api/auth/login').send({
      email: 'dave@civicsense.gov',
      password: 'Password123'
    });
    workerToken = resWk.body.data.token;

    citizenUser1 = await User.create({
      name: 'Citizen Alice',
      email: 'alice@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit1 = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password123'
    });
    citizenToken1 = resCit1.body.data.token;

    citizenUser2 = await User.create({
      name: 'Citizen Bob',
      email: 'bob@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit2 = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'Password123'
    });
    citizenToken2 = resCit2.body.data.token;

    // 2. Reports & Incident
    report1 = await Report.create({
      referenceId: 'REP-2026-0001',
      userId: citizenUser1._id,
      title: 'Pothole on 1st Street',
      description: 'Dangerous road crater',
      category: 'roads',
      location: { address: '1st Street & Elm' }
    });

    report2 = await Report.create({
      referenceId: 'REP-2026-0002',
      userId: citizenUser2._id,
      title: 'Water Leak on Oak',
      description: 'Burst municipal pipe',
      category: 'water',
      location: { address: 'Oak Ave & 4th' }
    });

    incident = await Incident.create({
      referenceId: 'INC-2026-0001',
      title: 'Pothole on 1st Street',
      category: 'roads',
      assignedDepartment: 'Roads & Infrastructure',
      status: 'open',
      priority: 'medium',
      primaryReportId: report1._id,
      reportIds: [report1._id],
      location: { address: '1st Street & Elm' },
      createdBy: adminUser._id
    });

    report1.incidentId = incident._id;
    await report1.save();
  });

  describe('1. Phase C: Read-Only Agent Intelligence & Authorization Boundaries', () => {
    it('should allow citizen to query their own report context', async () => {
      const res = await request(app)
        .post('/api/agent/query')
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({
          query: 'What is the current status of my report?',
          contextType: 'report',
          contextId: report1._id.toString()
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.isReadOnly).toBe(true);
      expect(res.body.data.verifiedFacts.length).toBeGreaterThan(0);
      expect(res.body.data.verifiedFacts[0]).toContain('REP-2026-0001');
    });

    it('should strictly forbid citizen from querying another citizen’s report', async () => {
      const res = await request(app)
        .post('/api/agent/query')
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({
          query: 'Show me details for this report',
          contextType: 'report',
          contextId: report2._id.toString() // Belongs to citizenUser2
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('Citizens may only inspect their own');
    });

    it('should allow supervisor to query officer incident context and department workload', async () => {
      const res = await request(app)
        .post('/api/agent/query')
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          query: 'Summarize status and field crew assignments',
          contextType: 'incident',
          contextId: incident._id.toString()
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.verifiedFacts.some((f) => f.includes('INC-2026-0001'))).toBe(true);
      // Officers receive suggested action blueprints
      expect(res.body.data.suggestedActionBlueprints.length).toBeGreaterThan(0);
      expect(res.body.data.suggestedActionBlueprints[0].actionType).toBe('assign_worker');
    });

    it('should reject unprivileged citizen from accessing officer incident intelligence', async () => {
      const res = await request(app)
        .post('/api/agent/query')
        .set('Authorization', `Bearer ${citizenToken1}`)
        .send({
          query: 'Summarize incident data',
          contextType: 'incident',
          contextId: incident._id.toString()
        });

      expect(res.status).toBe(403);
    });
  });

  describe('2. Phase D: Controlled Agent Actions Workflow', () => {
    let proposalId;

    it('should allow authority/supervisor to propose an action blueprint with schema validation', async () => {
      const res = await request(app)
        .post('/api/agent/actions/propose')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          actionType: 'assign_worker',
          targetEntity: {
            entityType: 'incident',
            entityId: incident._id.toString()
          },
          parameters: {
            workerId: workerUser._id.toString(),
            instructions: 'Inspect and patch surface pothole'
          },
          reason: 'Open road hazard requires immediate field intervention'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('pending_approval');
      expect(res.body.data.actionType).toBe('assign_worker');
      proposalId = res.body.data._id;
    });

    it('should reject invalid action parameters (missing required workerId)', async () => {
      const res = await request(app)
        .post('/api/agent/actions/propose')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          actionType: 'assign_worker',
          targetEntity: {
            entityType: 'incident',
            entityId: incident._id.toString()
          },
          parameters: {}, // Missing workerId
          reason: 'Dispatch attempt without worker'
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('workerId is required');
    });

    it('should allow supervisor to review and approve an action proposal', async () => {
      // Create proposal
      const prop = await ActionProposal.create({
        actionType: 'assign_worker',
        targetEntity: { entityType: 'incident', entityId: incident._id },
        parameters: { workerId: workerUser._id.toString() },
        reason: 'Dispatch authorized crew',
        proposedBy: authorityUser._id,
        proposedByRole: 'authority',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        idempotencyKey: 'test:prop:rev:1'
      });

      const resReview = await request(app)
        .post(`/api/agent/actions/${prop._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          decision: 'approved'
        });

      expect(resReview.status).toBe(200);
      expect(resReview.body.success).toBe(true);
      expect(resReview.body.data.status).toBe('approved');
      expect(resReview.body.data.approvedBy.toString()).toBe(supervisorUser._id.toString());
    });

    it('should allow supervisor to execute an approved action and re-validate resource state', async () => {
      // Create approved proposal
      const prop = await ActionProposal.create({
        actionType: 'assign_worker',
        targetEntity: { entityType: 'incident', entityId: incident._id },
        parameters: {
          workerId: workerUser._id.toString(),
          instructions: 'Fill road crater'
        },
        reason: 'Dispatch authorized crew',
        status: 'approved',
        proposedBy: authorityUser._id,
        proposedByRole: 'authority',
        approvedBy: supervisorUser._id,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        idempotencyKey: 'test:prop:exec:1'
      });

      const resExec = await request(app)
        .post(`/api/agent/actions/${prop._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(resExec.status).toBe(200);
      expect(resExec.body.success).toBe(true);
      expect(resExec.body.data.status).toBe('executed');
      expect(resExec.body.data.executionResult.assignmentId).toBeDefined();

      // Verify assignment was actually created in database
      const createdAsg = await Assignment.findById(resExec.body.data.executionResult.assignmentId);
      expect(createdAsg).not.toBeNull();
      expect(createdAsg.assignedWorkerId.toString()).toBe(workerUser._id.toString());

      // Attempting to re-execute should be blocked (replay protection / conflict)
      const resReplay = await request(app)
        .post(`/api/agent/actions/${prop._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(resReplay.status).toBe(409);
      expect(resReplay.body.error).toContain('already executed');
    });

    it('should block execution if proposal has expired', async () => {
      const prop = await ActionProposal.create({
        actionType: 'assign_worker',
        targetEntity: { entityType: 'incident', entityId: incident._id },
        parameters: { workerId: workerUser._id.toString() },
        reason: 'Dispatch authorized crew',
        status: 'approved',
        proposedBy: authorityUser._id,
        proposedByRole: 'authority',
        approvedBy: supervisorUser._id,
        expiresAt: new Date(Date.now() - 1000), // Expired 1s ago
        idempotencyKey: 'test:prop:exp:1'
      });

      const resExec = await request(app)
        .post(`/api/agent/actions/${prop._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(resExec.status).toBe(410);
      expect(resExec.body.error).toContain('expired');
    });

    describe('FIX 3 — Approval Separation of Duties', () => {
      it('should prevent a supervisor from approving their own action proposal', async () => {
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Supervisor self-dispatch',
          proposedBy: supervisorUser._id,
          proposedByRole: 'supervisor',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:sod:self:1'
        });

        const resSelfApprove = await request(app)
          .post(`/api/agent/actions/${prop._id}/review`)
          .set('Authorization', `Bearer ${supervisorToken}`)
          .send({ decision: 'approved' });

        expect(resSelfApprove.status).toBe(403);
        expect(resSelfApprove.body.error).toContain('Supervisors cannot approve their own action proposals');

        // Another supervisor CAN approve it
        const resOtherApprove = await request(app)
          .post(`/api/agent/actions/${prop._id}/review`)
          .set('Authorization', `Bearer ${supervisorToken2}`)
          .send({ decision: 'approved' });

        expect(resOtherApprove.status).toBe(200);
        expect(resOtherApprove.body.data.status).toBe('approved');
        expect(resOtherApprove.body.data.approvedBy.toString()).toBe(supervisorUser2._id.toString());
      });

      it('should allow administrators to approve their own proposals under superuser authority', async () => {
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Emergency admin dispatch',
          proposedBy: adminUser._id,
          proposedByRole: 'admin',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:sod:admin:1'
        });

        const resAdminApprove = await request(app)
          .post(`/api/agent/actions/${prop._id}/review`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ decision: 'approved' });

        expect(resAdminApprove.status).toBe(200);
        expect(resAdminApprove.body.data.status).toBe('approved');
      });
    });

    describe('FIX 7 — Rejection Notes & Reason Contract', () => {
      it('should persist rejection reason when provided as "notes" from frontend contract', async () => {
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Proposed worker assignment',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:notes:contract:1'
        });

        const resReject = await request(app)
          .post(`/api/agent/actions/${prop._id}/review`)
          .set('Authorization', `Bearer ${supervisorToken}`)
          .send({
            decision: 'rejected',
            notes: 'Budget limitations prevent dispatch today'
          });

        expect(resReject.status).toBe(200);
        expect(resReject.body.data.status).toBe('rejected');
        expect(resReject.body.data.rejectionReason).toBe('Budget limitations prevent dispatch today');

        const dbProp = await ActionProposal.findById(prop._id);
        expect(dbProp.rejectionReason).toBe('Budget limitations prevent dispatch today');
      });

      it('should persist rejection reason when provided as "reason"', async () => {
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Proposed worker assignment',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:reason:contract:1'
        });

        const resReject = await request(app)
          .post(`/api/agent/actions/${prop._id}/review`)
          .set('Authorization', `Bearer ${supervisorToken}`)
          .send({
            decision: 'rejected',
            reason: 'Assigned worker is on mandatory training'
          });

        expect(resReject.status).toBe(200);
        expect(resReject.body.data.rejectionReason).toBe('Assigned worker is on mandatory training');
      });
    });

    describe('FIX 2 — Atomic Action Execution & Concurrency', () => {
      it('should atomically claim execution and prevent concurrent execution race condition', async () => {
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: {
            workerId: workerUser._id.toString(),
            instructions: 'Single atomic dispatch execution'
          },
          reason: 'Critical road repair',
          status: 'approved',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          approvedBy: supervisorUser._id,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:atomic:exec:1'
        });

        // Fire 2 simultaneous execution requests
        const [res1, res2] = await Promise.all([
          request(app)
            .post(`/api/agent/actions/${prop._id}/execute`)
            .set('Authorization', `Bearer ${supervisorToken}`),
          request(app)
            .post(`/api/agent/actions/${prop._id}/execute`)
            .set('Authorization', `Bearer ${supervisorToken2}`)
        ]);

        const statuses = [res1.status, res2.status].sort();
        // Exactly one 200 OK and one 409 Conflict
        expect(statuses).toEqual([200, 409]);

        // Exactly 1 new assignment was created for this instruction
        const assignments = await Assignment.find({
          incidentId: incident._id,
          instructions: 'Single atomic dispatch execution'
        });
        expect(assignments.length).toBe(1);
      });

      it('should transition proposal to failed on unexpected execution error instead of remaining stuck', async () => {
        // Point target to non-existent incident
        const fakeIncidentId = new User()._id;
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: fakeIncidentId },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Dispatch on missing incident',
          status: 'approved',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          approvedBy: supervisorUser._id,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:fail:recovery:1'
        });

        const resExec = await request(app)
          .post(`/api/agent/actions/${prop._id}/execute`)
          .set('Authorization', `Bearer ${supervisorToken}`);

        expect(resExec.status).toBe(500);

        const updatedProp = await ActionProposal.findById(prop._id);
        expect(updatedProp.status).toBe('failed');
        expect(updatedProp.executionResult).toBeDefined();
        expect(updatedProp.executionResult.error).toBeDefined();
      });
    });

    describe('FIX 1 — Request-Rework Consistency', () => {
      it('should invoke resolutionService workflow and update resolution verification, cycle history, and IncidentAudit', async () => {
        // 1. Create completed assignment
        const asg = await Assignment.create({
          assignmentReferenceId: 'ASG-2026-REWORK-01',
          incidentId: incident._id,
          assignedWorkerId: workerUser._id,
          assignedBy: supervisorUser._id,
          department: 'Roads & Infrastructure',
          status: 'work_completed',
          priority: 'high',
          instructions: 'Repair pothole and seal edges',
          completedAt: new Date()
        });

        // 2. Create pending resolution
        const resolution = await Resolution.create({
          incidentId: incident._id,
          assignmentId: asg._id,
          submittedBy: workerUser._id,
          summary: 'Patched road crater',
          beforeImages: [{ url: 'https://example.com/before.jpg' }],
          afterImages: [{ url: 'https://example.com/after.jpg' }],
          verificationStatus: 'pending_supervisor',
          currentCycle: 1,
          submissionHistory: []
        });

        // 3. Propose rework action
        const prop = await ActionProposal.create({
          actionType: 'request_rework',
          targetEntity: { entityType: 'assignment', entityId: asg._id },
          parameters: {
            reworkNotes: 'Surface sealant is uneven. Please re-compact asphalt.'
          },
          reason: 'Defective asphalt patch identified during review',
          status: 'approved',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          approvedBy: supervisorUser._id,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:rework:wf:1'
        });

        // 4. Execute rework action
        const resExec = await request(app)
          .post(`/api/agent/actions/${prop._id}/execute`)
          .set('Authorization', `Bearer ${supervisorToken}`);

        expect(resExec.status).toBe(200);
        expect(resExec.body.success).toBe(true);
        expect(resExec.body.data.status).toBe('executed');

        // 5. Verify Resolution state & history
        const updatedRes = await Resolution.findById(resolution._id);
        expect(updatedRes.verificationStatus).toBe('rejected_by_supervisor');
        expect(updatedRes.verificationNotes).toBe('Surface sealant is uneven. Please re-compact asphalt.');
        expect(updatedRes.submissionHistory.length).toBe(1);
        expect(updatedRes.submissionHistory[0].rejectionReason).toBe('Surface sealant is uneven. Please re-compact asphalt.');
        expect(updatedRes.submissionHistory[0].supervisorDecision).toBe('rejected_by_supervisor');

        // 6. Verify Assignment state
        const updatedAsg = await Assignment.findById(asg._id);
        expect(updatedAsg.status).toBe('rework_required');

        // 7. Verify IncidentAudit entry
        const auditTrail = await IncidentAudit.find({
          incidentId: incident._id,
          action: 'resolution_rejected'
        });
        expect(auditTrail.length).toBeGreaterThanOrEqual(1);
        expect(auditTrail[0].reason).toContain('Surface sealant is uneven');
      });
    });

    describe('Fix 1 — Atomic Proposal Review Concurrency & Repeated Reviews', () => {
      it('should prevent simultaneous approve and reject reviews from conflicting and return 409 to the loser', async () => {
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Review concurrency test proposal',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:atomic:review:race:1'
        });

        // Two supervisors review simultaneously with opposing decisions
        const [resApprove, resReject] = await Promise.all([
          request(app)
            .post(`/api/agent/actions/${prop._id}/review`)
            .set('Authorization', `Bearer ${supervisorToken}`)
            .send({ decision: 'approved' }),
          request(app)
            .post(`/api/agent/actions/${prop._id}/review`)
            .set('Authorization', `Bearer ${supervisorToken2}`)
            .send({ decision: 'rejected', reason: 'Insufficient priority' })
        ]);

        const statuses = [resApprove.status, resReject.status].sort();
        expect(statuses).toEqual([200, 409]);

        // Winner's status is preserved, loser receives 409 Conflict
        const dbProp = await ActionProposal.findById(prop._id);
        expect(['approved', 'rejected']).toContain(dbProp.status);
      });

      it('should reject repeated reviews on already reviewed proposal with 409 Conflict', async () => {
        const prop = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Review repeat test proposal',
          status: 'approved',
          approvedBy: supervisorUser._id,
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:atomic:review:repeat:1'
        });

        const resRepeated = await request(app)
          .post(`/api/agent/actions/${prop._id}/review`)
          .set('Authorization', `Bearer ${supervisorToken2}`)
          .send({ decision: 'rejected', reason: 'Attempted overwrite' });

        expect(resRepeated.status).toBe(409);
        expect(resRepeated.body.error).toContain('cannot be reviewed');

        const dbProp = await ActionProposal.findById(prop._id);
        expect(dbProp.status).toBe('approved');
      });
    });

    describe('Fix 2 — Deterministic Notification Idempotency', () => {
      it('should generate stable deterministic idempotency keys for send_notification and prevent duplicate delivery', async () => {
        const prop = await ActionProposal.create({
          actionType: 'send_notification',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: {
            recipientId: workerUser._id.toString(),
            recipientRole: 'field_worker',
            title: 'Urgent Dispatch Alert',
            message: 'Proceed to repair site'
          },
          reason: 'Direct field alert dispatch',
          status: 'approved',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          approvedBy: supervisorUser._id,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:deterministic:notif:1'
        });

        const resExec = await request(app)
          .post(`/api/agent/actions/${prop._id}/execute`)
          .set('Authorization', `Bearer ${supervisorToken}`);

        expect(resExec.status).toBe(200);
        expect(resExec.body.data.executionResult.notificationId).toBeDefined();

        // Check the created Notification's idempotency key
        const Notification = require('../src/models/Notification');
        const notifDoc = await Notification.findById(resExec.body.data.executionResult.notificationId);
        expect(notifDoc).not.toBeNull();
        expect(notifDoc.idempotencyKey).toBe(`notif:action:${prop._id}:exec`);

        // Calling notificationService with the same key proves idempotency
        const notificationService = require('../src/services/notificationService');
        const duplicateAttempt = await notificationService.createNotification({
          recipient: workerUser._id,
          recipientRole: 'field_worker',
          type: 'work_dispatched',
          title: 'Urgent Dispatch Alert',
          message: 'Proceed to repair site',
          idempotencyKey: `notif:action:${prop._id}:exec`
        });

        expect(duplicateAttempt.created).toBe(false);
        expect(duplicateAttempt.duplicate).toBe(true);
        expect(duplicateAttempt.notification._id.toString()).toBe(notifDoc._id.toString());
      });
    });

    describe('Fix 4 — Crash Recovery Behavior & Failure Stage Clarification', () => {
      it('should distinguish definite execution error from unknown crash timeout and fail closed', async () => {
        // 1. Definite execution failure
        const fakeIncidentId = new User()._id;
        const failProp = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: fakeIncidentId },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Dispatch on non-existent incident',
          status: 'approved',
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          approvedBy: supervisorUser._id,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:definite:error:stage:1'
        });

        const resFail = await request(app)
          .post(`/api/agent/actions/${failProp._id}/execute`)
          .set('Authorization', `Bearer ${supervisorToken}`);

        expect(resFail.status).toBe(500);

        const dbFail = await ActionProposal.findById(failProp._id);
        expect(dbFail.status).toBe('failed');
        expect(dbFail.executionResult.failureStage).toBe('execution_error');

        // 2. Simulated crash timeout (stuck in 'executing' past 5m lease)
        const crashProp = await ActionProposal.create({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: incident._id },
          parameters: { workerId: workerUser._id.toString() },
          reason: 'Dispatch on crash simulation',
          status: 'executing',
          executedBy: supervisorUser._id,
          proposedBy: authorityUser._id,
          proposedByRole: 'authority',
          approvedBy: supervisorUser._id,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          idempotencyKey: 'test:crash:timeout:stage:1'
        });

        // Set updatedAt back by 6 minutes to simulate crashed worker process
        await ActionProposal.updateOne(
          { _id: crashProp._id },
          { $set: { updatedAt: new Date(Date.now() - 6 * 60 * 1000) } },
          { timestamps: false }
        );

        // Attempting to execute returns 409 Conflict and reclaims lease to 'failed' with 'unknown_crash_timeout'
        const resCrashRecover = await request(app)
          .post(`/api/agent/actions/${crashProp._id}/execute`)
          .set('Authorization', `Bearer ${supervisorToken}`);

        expect(resCrashRecover.status).toBe(409);

        const dbCrash = await ActionProposal.findById(crashProp._id);
        expect(dbCrash.status).toBe('failed');
        expect(dbCrash.executionResult.failureStage).toBe('unknown_crash_timeout');
        expect(dbCrash.executionResult.error).toContain('Outcome is unknown; manual reconciliation is required');

        // Re-executing a failed action is strictly rejected with 400 Bad Request
        const resRetryFailed = await request(app)
          .post(`/api/agent/actions/${crashProp._id}/execute`)
          .set('Authorization', `Bearer ${supervisorToken}`);

        expect(resRetryFailed.status).toBe(400);
        expect(resRetryFailed.body.error).toContain('must be "approved"');
      });

      it('should exclude expired proposals from pending_approval list and renew expired idempotencyKey on re-propose', async () => {
        const actionProposalService = require('../src/services/actionProposalService');
        const Report = require('../src/models/Report');

        const rep = await Report.create({
          userId: authorityUser._id,
          referenceId: 'CS-EXP-RENEW-01',
          title: 'Expired proposal test report',
          description: 'Street light out near main gate',
          category: 'streetlights',
          location: { address: 'Main Gate', coordinates: { latitude: 12.97, longitude: 77.59 } },
          status: 'submitted'
        });

        const key = `proposal:create_incident:report:${rep._id}`;
        const expiredProp = await ActionProposal.create({
          actionType: 'create_incident',
          targetEntity: { entityType: 'report', entityId: rep._id },
          parameters: { reportId: rep._id, title: rep.title, category: rep.category },
          reason: 'Initial triage proposal',
          origin: 'autonomous_agent',
          status: 'pending_approval',
          expiresAt: new Date(Date.now() - 60 * 1000),
          idempotencyKey: key
        });

        const listRes = await request(app)
          .get('/api/agent/actions?status=pending_approval')
          .set('Authorization', `Bearer ${supervisorToken}`);

        expect(listRes.status).toBe(200);
        expect(listRes.body.data.proposals.some((p) => p._id === expiredProp._id.toString())).toBe(false);

        const renewed = await actionProposalService.proposeAction({
          actionType: 'create_incident',
          targetEntity: { entityType: 'report', entityId: rep._id },
          parameters: { reportId: rep._id, title: rep.title, category: rep.category },
          reason: 'Renewed triage proposal after expiry',
          origin: 'autonomous_agent',
          idempotencyKey: key
        });

        expect(renewed._id.toString()).toBe(expiredProp._id.toString());
        expect(renewed.status).toBe('pending_approval');
        expect(renewed.expiresAt.getTime()).toBeGreaterThan(Date.now() + 24 * 60 * 60 * 1000);
      });
    });
  });
});
