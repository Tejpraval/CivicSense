const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Assignment = require('../src/models/Assignment');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const FollowUpEvent = require('../src/models/FollowUpEvent');
const Notification = require('../src/models/Notification');
const Resolution = require('../src/models/Resolution');
const followUpEngine = require('../src/services/followUpEngine');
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

describe('Phase B — Event-Driven Follow-Up Engine Test Suite', () => {
  let adminUser, adminToken;
  let supervisorUser, supervisorToken;
  let workerUser, workerToken;
  let citizenUser, citizenToken;
  let incident, assignment;

  beforeEach(async () => {
    // 1. Users
    adminUser = await User.create({
      name: 'System Admin',
      email: 'admin@civicsense.gov',
      password: 'Password123',
      role: 'admin'
    });
    const resAdmin = await request(app).post('/api/auth/login').send({
      email: 'admin@civicsense.gov',
      password: 'Password123'
    });
    adminToken = resAdmin.body.data.token;

    supervisorUser = await User.create({
      name: 'Supervisor Sarah',
      email: 'supervisor@civicsense.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'supervisor@civicsense.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    workerUser = await User.create({
      name: 'Marcus Worker',
      email: 'marcus@civicsense.gov',
      password: 'Password123',
      role: 'field_worker',
      department: 'Roads & Infrastructure',
      workerId: 'WRK-2026-0001',
      approvalStatus: 'approved',
      isActive: true
    });
    const resWk = await request(app).post('/api/auth/login').send({
      email: 'marcus@civicsense.gov',
      password: 'Password123'
    });
    workerToken = resWk.body.data.token;

    citizenUser = await User.create({
      name: 'Jane Citizen',
      email: 'jane@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'jane@example.com',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    // 2. Report, Incident & Assignment
    const report = await Report.create({
      referenceId: 'REP-2026-0101',
      userId: citizenUser._id,
      title: 'Broken Culvert on 5th Ave',
      description: 'Dangerous culvert breakage',
      category: 'roads',
      location: { address: '5th Ave & Elm' }
    });

    incident = await Incident.create({
      referenceId: 'INC-2026-0101',
      title: 'Broken Culvert on 5th Ave',
      category: 'roads',
      status: 'in_progress',
      priority: 'high',
      assignedDepartment: 'Roads & Infrastructure',
      primaryReportId: report._id,
      reportIds: [report._id],
      location: { address: '5th Ave & Elm' },
      createdBy: adminUser._id
    });

    assignment = await Assignment.create({
      assignmentReferenceId: 'ASG-2026-0101',
      incidentId: incident._id,
      assignedWorkerId: workerUser._id,
      assignedBy: supervisorUser._id,
      department: 'Roads & Infrastructure',
      status: 'in_progress',
      priority: 'high',
      instructions: 'Repair broken culvert on 5th Ave',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000) // 1 day overdue
    });
  });

  describe('1. Idempotent Event Publishing', () => {
    it('should publish a new event and prevent duplicate publication on identical idempotencyKey', async () => {
      const key = `test:event:1`;
      const res1 = await followUpEngine.publishEvent({
        eventType: 'assignment_overdue',
        entityType: 'assignment',
        entityId: assignment._id,
        rule: 'OVERDUE_WORK_ORDER',
        payload: { referenceId: assignment.assignmentReferenceId },
        idempotencyKey: key
      });

      expect(res1.created).toBe(true);
      expect(res1.duplicate).toBe(false);
      expect(res1.event.status).toBe('pending');

      const res2 = await followUpEngine.publishEvent({
        eventType: 'assignment_overdue',
        entityType: 'assignment',
        entityId: assignment._id,
        rule: 'OVERDUE_WORK_ORDER',
        payload: { referenceId: assignment.assignmentReferenceId },
        idempotencyKey: key
      });

      expect(res2.created).toBe(false);
      expect(res2.duplicate).toBe(true);
      expect(res2.event._id.toString()).toBe(res1.event._id.toString());

      const count = await FollowUpEvent.countDocuments({ idempotencyKey: key });
      expect(count).toBe(1);
    });
  });

  describe('2. Deterministic Rule Evaluators', () => {
    it('should detect overdue work orders and create deduplicated follow-up events', async () => {
      const result = await followUpEngine.evaluateOverdueWorkOrders();
      expect(result.evaluatedCount).toBe(1);
      expect(result.eventsCreated).toBe(1);

      // Re-running evaluation on same day should not duplicate events
      const result2 = await followUpEngine.evaluateOverdueWorkOrders();
      expect(result2.evaluatedCount).toBe(1);
      expect(result2.eventsCreated).toBe(0);
    });

    it('should ignore overdue work orders if associated incident is already resolved', async () => {
      incident.status = 'resolved';
      await incident.save();

      const result = await followUpEngine.evaluateOverdueWorkOrders();
      expect(result.evaluatedCount).toBe(0);
      expect(result.eventsCreated).toBe(0);
    });

    it('should detect completed work orders missing required resolution evidence', async () => {
      assignment.status = 'work_completed';
      assignment.completedAt = new Date(Date.now() - 45 * 60 * 1000); // 45m ago (> 30m grace)
      await assignment.save();

      const result = await followUpEngine.evaluateMissingEvidence({ graceMinutes: 30 });
      expect(result.evaluatedCount).toBe(1);
      expect(result.eventsCreated).toBe(1);
    });

    it('should detect unactioned rework orders exceeding threshold window', async () => {
      await Assignment.updateOne(
        { _id: assignment._id },
        {
          $set: {
            status: 'rework_required',
            updatedAt: new Date(Date.now() - 50 * 60 * 60 * 1000)
          }
        },
        { timestamps: false }
      );

      const result = await followUpEngine.evaluatePendingRework({ ageHours: 48 });
      expect(result.evaluatedCount).toBe(1);
      expect(result.eventsCreated).toBe(1);
    });
  });

  describe('3. Batch Queue Processing & Bounded Retries', () => {
    it('should process pending events in queue and update status to processed', async () => {
      await followUpEngine.publishEvent({
        eventType: 'assignment_overdue',
        entityType: 'assignment',
        entityId: assignment._id,
        rule: 'OVERDUE_WORK_ORDER',
        payload: {
          assignmentReferenceId: assignment.assignmentReferenceId,
          department: assignment.department,
          dueDate: assignment.dueDate,
          status: assignment.status,
          workerId: workerUser._id,
          supervisorId: supervisorUser._id
        },
        idempotencyKey: 'test:proc:1'
      });

      const procRes = await followUpEngine.processPendingEvents({ batchSize: 10 });
      expect(procRes.processedCount).toBe(1);
      expect(procRes.failedCount).toBe(0);

      const updated = await FollowUpEvent.findOne({ idempotencyKey: 'test:proc:1' });
      expect(updated.status).toBe('processed');
      expect(updated.processedAt).not.toBeNull();
      expect(updated.attempts).toBe(1);
    });
  });

  describe('4. Follow-Up Engine REST Endpoints & Authorization', () => {
    it('should reject unauthenticated and citizen requests with 401 and 403', async () => {
      const resUnauth = await request(app).get('/api/follow-up/events');
      expect(resUnauth.status).toBe(401);

      const resCitizen = await request(app)
        .get('/api/follow-up/events')
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(resCitizen.status).toBe(403);

      const resWorker = await request(app)
        .get('/api/follow-up/events')
        .set('Authorization', `Bearer ${workerToken}`);
      expect(resWorker.status).toBe(403);
    });

    it('should allow supervisor to trigger reconciliation and inspect queue stats', async () => {
      const resReconcile = await request(app)
        .post('/api/follow-up/reconcile')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(resReconcile.status).toBe(200);
      expect(resReconcile.body.success).toBe(true);
      expect(resReconcile.body.data.reconciledAt).toBeDefined();

      const resStats = await request(app)
        .get('/api/follow-up/stats')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(resStats.status).toBe(200);
      expect(resStats.body.success).toBe(true);
      expect(resStats.body.data.total).toBeGreaterThanOrEqual(1);

      const resEvents = await request(app)
        .get('/api/follow-up/events')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(resEvents.status).toBe(200);
      expect(resEvents.body.success).toBe(true);
      expect(Array.isArray(resEvents.body.data.events)).toBe(true);
    });
  });

  describe('5. FIX 4 — Duplicate Overdue Scheduling Prevention', () => {
    it('should prove one overdue assignment produces no duplicate notifications in a day across multiple reconciliation passes', async () => {
      // First pass
      await followUpEngine.reconcileAllRules();

      const countAfterFirstPass = await Notification.countDocuments({
        'relatedEntity.entityType': 'assignment',
        'relatedEntity.entityId': assignment._id,
        type: 'work_overdue'
      });
      // 1 for worker, 1 for supervisor
      expect(countAfterFirstPass).toBe(2);

      // Second pass on same day
      await followUpEngine.reconcileAllRules();

      const countAfterSecondPass = await Notification.countDocuments({
        'relatedEntity.entityType': 'assignment',
        'relatedEntity.entityId': assignment._id,
        type: 'work_overdue'
      });
      // Still exactly 2 - zero duplicates created
      expect(countAfterSecondPass).toBe(2);
    });
  });

  describe('6. FIX 5 — Stale Processing Locks, Safe Recovery & Concurrency', () => {
    it('should safely recover stale processing events whose lock lease has expired', async () => {
      // Create an event that was left in 'processing' 25 minutes ago
      const staleEvent = await FollowUpEvent.create({
        eventType: 'assignment_overdue',
        entityType: 'assignment',
        entityId: assignment._id,
        rule: 'OVERDUE_WORK_ORDER',
        status: 'processing',
        attempts: 1,
        lastAttemptAt: new Date(Date.now() - 25 * 60 * 1000), // 25 mins ago (> 15m default lease)
        payload: {
          assignmentReferenceId: assignment.assignmentReferenceId,
          workerId: workerUser._id,
          supervisorId: supervisorUser._id
        },
        idempotencyKey: 'test:stale:recover:1'
      });

      const procRes = await followUpEngine.processPendingEvents({ batchSize: 10 });
      expect(procRes.processedCount).toBe(1);

      const recovered = await FollowUpEvent.findById(staleEvent._id);
      expect(recovered.status).toBe('processed');
      expect(recovered.attempts).toBe(2);
      expect(recovered.processedAt).not.toBeNull();
    });

    it('should preserve fresh processing locks and not claim actively running events', async () => {
      // Create an event claimed 30 seconds ago (fresh lock)
      const freshEvent = await FollowUpEvent.create({
        eventType: 'assignment_overdue',
        entityType: 'assignment',
        entityId: assignment._id,
        rule: 'OVERDUE_WORK_ORDER',
        status: 'processing',
        attempts: 1,
        lastAttemptAt: new Date(Date.now() - 30 * 1000), // 30s ago (< 15m lease)
        payload: {
          assignmentReferenceId: assignment.assignmentReferenceId,
          workerId: workerUser._id
        },
        idempotencyKey: 'test:fresh:lock:1'
      });

      const procRes = await followUpEngine.processPendingEvents({ batchSize: 10 });
      expect(procRes.processedCount).toBe(0);

      const stillProcessing = await FollowUpEvent.findById(freshEvent._id);
      expect(stillProcessing.status).toBe('processing');
      expect(stillProcessing.attempts).toBe(1);
    });

    it('should atomically handle concurrent queue claims without double processing', async () => {
      // Create 3 pending events
      for (let i = 1; i <= 3; i++) {
        await FollowUpEvent.create({
          eventType: 'assignment_overdue',
          entityType: 'assignment',
          entityId: assignment._id,
          rule: 'OVERDUE_WORK_ORDER',
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(Date.now() - 1000),
          payload: {
            assignmentReferenceId: assignment.assignmentReferenceId,
            workerId: workerUser._id
          },
          idempotencyKey: `test:concurrent:queue:${i}`
        });
      }

      // 2 workers processing simultaneously
      const [res1, res2] = await Promise.all([
        followUpEngine.processPendingEvents({ batchSize: 10 }),
        followUpEngine.processPendingEvents({ batchSize: 10 })
      ]);

      const totalProcessed = res1.processedCount + res2.processedCount;
      expect(totalProcessed).toBe(3);

      const processedDocs = await FollowUpEvent.find({
        idempotencyKey: { $regex: '^test:concurrent:queue:' },
        status: 'processed'
      });
      expect(processedDocs.length).toBe(3);
    });
  });

  describe('7. FIX 6 — Terminal Incident Filtering on Evidence & Rework', () => {
    it('should ignore completed assignments when incident is resolved or rejected', async () => {
      // 1. Create completed assignment on resolved incident
      incident.status = 'resolved';
      await incident.save();

      assignment.status = 'work_completed';
      assignment.completedAt = new Date(Date.now() - 60 * 60 * 1000); // 60 min ago
      await assignment.save();

      const resultResolved = await followUpEngine.evaluateMissingEvidence({ graceMinutes: 30 });
      expect(resultResolved.eventsCreated).toBe(0);

      // 2. Incident is rejected
      incident.status = 'rejected';
      await incident.save();

      const resultRejected = await followUpEngine.evaluateMissingEvidence({ graceMinutes: 30 });
      expect(resultRejected.eventsCreated).toBe(0);

      // 3. Incident is active (in_progress)
      incident.status = 'in_progress';
      await incident.save();

      const resultActive = await followUpEngine.evaluateMissingEvidence({ graceMinutes: 30 });
      expect(resultActive.eventsCreated).toBe(1);
    });

    it('should ignore rework assignments when incident is resolved or rejected', async () => {
      await Assignment.updateOne(
        { _id: assignment._id },
        {
          $set: {
            status: 'rework_required',
            updatedAt: new Date(Date.now() - 55 * 60 * 60 * 1000)
          }
        },
        { timestamps: false }
      );

      // 1. Resolved incident
      incident.status = 'resolved';
      await incident.save();

      const resultResolved = await followUpEngine.evaluatePendingRework({ ageHours: 48 });
      expect(resultResolved.eventsCreated).toBe(0);

      // 2. Rejected incident
      incident.status = 'rejected';
      await incident.save();

      const resultRejected = await followUpEngine.evaluatePendingRework({ ageHours: 48 });
      expect(resultRejected.eventsCreated).toBe(0);

      // 3. Active incident (in_progress)
      incident.status = 'in_progress';
      await incident.save();

      const resultActive = await followUpEngine.evaluatePendingRework({ ageHours: 48 });
      expect(resultActive.eventsCreated).toBe(1);
    });

    describe('Fix 3 — FollowUpEvent Schema Indexes Invariant', () => {
      it('verifies compound index on { status: 1, lastAttemptAt: 1 } and queue indexes', () => {
        const indexes = FollowUpEvent.schema.indexes();

        const hasStaleProcessingIndex = indexes.some(
          ([idx]) => idx.status === 1 && idx.lastAttemptAt === 1
        );
        expect(hasStaleProcessingIndex).toBe(true);

        const hasPendingQueueIndex = indexes.some(
          ([idx]) => idx.status === 1 && idx.nextAttemptAt === 1 && idx.createdAt === 1
        );
        expect(hasPendingQueueIndex).toBe(true);

        const hasEntityLookupIndex = indexes.some(
          ([idx]) => idx.entityType === 1 && idx.entityId === 1 && idx.eventType === 1
        );
        expect(hasEntityLookupIndex).toBe(true);
      });
    });
  });
});
