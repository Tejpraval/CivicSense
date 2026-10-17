const mongoose = require('mongoose');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const Notification = require('../src/models/Notification');
const notificationService = require('../src/services/notificationService');
const assignmentService = require('../src/services/assignmentService');
const resolutionService = require('../src/services/resolutionService');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');

const generateTestToken = (userId, role) => {
  const secret = process.env.JWT_SECRET || 'civicsense_jwt_secret_key_change_in_production_2026';
  return jwt.sign({ id: userId, role }, secret, { expiresIn: '1d' });
};

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  notificationService.stopOverdueScheduler();
  await disconnectTestDB();
});

describe('Phase D — Persisted Notifications & Event-Driven Follow-ups Suite', () => {
  let citizenUser;
  let citizenUser2;
  let fieldWorkerUser;
  let supervisorUser;
  let authorityUser;
  let testReport;
  let testIncident;

  let citizenToken;
  let citizen2Token;
  let workerToken;
  let supervisorToken;
  let authorityToken;

  beforeEach(async () => {
    citizenUser = await User.create({
      name: 'Priya Sharma',
      email: 'priya@citizen.com',
      password: 'Password123',
      role: 'citizen'
    });
    citizenToken = generateTestToken(citizenUser._id, 'citizen');

    citizenUser2 = await User.create({
      name: 'Vikram Mehta',
      email: 'vikram@citizen.com',
      password: 'Password123',
      role: 'citizen'
    });
    citizen2Token = generateTestToken(citizenUser2._id, 'citizen');

    fieldWorkerUser = await User.create({
      name: 'Ramesh Field',
      email: 'ramesh@worker.com',
      password: 'Password123',
      role: 'field_worker',
      department: 'roads',
      approvalStatus: 'approved'
    });
    workerToken = generateTestToken(fieldWorkerUser._id, 'field_worker');

    supervisorUser = await User.create({
      name: 'Sunita Supervisor',
      email: 'sunita@supervisor.com',
      password: 'Password123',
      role: 'supervisor',
      department: 'roads'
    });
    supervisorToken = generateTestToken(supervisorUser._id, 'supervisor');

    authorityUser = await User.create({
      name: 'Anand Authority',
      email: 'anand@authority.com',
      password: 'Password123',
      role: 'authority'
    });
    authorityToken = generateTestToken(authorityUser._id, 'authority');

    testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: 'CS-20261018-0001',
      title: 'Deep pothole on 100ft road',
      description: 'Dangerous pothole damaging two-wheelers',
      category: 'roads',
      location: {
        address: '100ft Road, Indiranagar',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      status: 'under_review'
    });

    testIncident = await Incident.create({
      referenceId: 'INC-2026-0001',
      title: 'Pothole cluster on Indiranagar 100ft road',
      category: 'roads',
      status: 'open',
      priority: 'high',
      location: {
        address: '100ft Road, Indiranagar',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      primaryReportId: testReport._id,
      reportIds: [testReport._id],
      assignedDepartment: 'roads',
      createdBy: supervisorUser._id
    });

    testReport.incidentId = testIncident._id;
    testReport.status = 'in_progress';
    await testReport.save();
  });

  // ==========================================================================
  // 1. Notification Model & Idempotency Constraints
  // ==========================================================================
  describe('1. Notification Model & Idempotency Constraints', () => {
    it('should successfully persist a valid notification document', async () => {
      const notif = await Notification.create({
        recipient: fieldWorkerUser._id,
        recipientRole: 'field_worker',
        type: 'work_dispatched',
        title: 'New Work Order Dispatched',
        message: 'You have been assigned to ASN-2026-0001',
        priority: 'high',
        relatedEntity: {
          entityType: 'assignment',
          entityId: new mongoose.Types.ObjectId()
        },
        actionUrl: '/field/tasks/asn_123',
        idempotencyKey: 'test:key:1'
      });

      expect(notif._id).toBeDefined();
      expect(notif.isRead).toBe(false);
      expect(notif.readAt).toBeNull();
      expect(notif.priority).toBe('high');
      expect(notif.createdAt).toBeDefined();
    });

    it('should reject invalid or malicious action URLs to prevent open redirects', async () => {
      const invalidUrls = [
        'https://malicious.com/phishing',
        'http://attacker.com',
        'javascript:alert(1)',
        'data:text/html,evil',
        '//protocol-relative.com',
        'relative/without/leading/slash',
        '\\escaped\\path'
      ];

      for (const badUrl of invalidUrls) {
        let err;
        try {
          await Notification.create({
            recipient: fieldWorkerUser._id,
            recipientRole: 'field_worker',
            type: 'work_dispatched',
            title: 'Test Title',
            message: 'Test Message',
            relatedEntity: {
              entityType: 'assignment',
              entityId: new mongoose.Types.ObjectId()
            },
            actionUrl: badUrl,
            idempotencyKey: `bad:url:${Math.random()}`
          });
        } catch (e) {
          err = e;
        }
        expect(err).toBeDefined();
      }
    });

    it('should enforce idempotency and prevent duplicate notifications via unique index', async () => {
      const key = 'assignment:asn_01:dispatched:worker:w_01';

      const first = await notificationService.createNotification({
        recipient: fieldWorkerUser._id,
        recipientRole: 'field_worker',
        type: 'work_dispatched',
        title: 'Work Dispatched',
        message: 'Assignment ASN-2026-0001 dispatched',
        relatedEntity: {
          entityType: 'assignment',
          entityId: new mongoose.Types.ObjectId()
        },
        actionUrl: '/field/tasks/asn_01',
        idempotencyKey: key
      });

      expect(first.created).toBe(true);
      expect(first.duplicate).toBe(false);

      // Attempt second creation with the same idempotency key
      const second = await notificationService.createNotification({
        recipient: fieldWorkerUser._id,
        recipientRole: 'field_worker',
        type: 'work_dispatched',
        title: 'Work Dispatched (Duplicate attempt)',
        message: 'Assignment ASN-2026-0001 dispatched again',
        relatedEntity: {
          entityType: 'assignment',
          entityId: new mongoose.Types.ObjectId()
        },
        actionUrl: '/field/tasks/asn_01',
        idempotencyKey: key
      });

      expect(second.created).toBe(false);
      expect(second.duplicate).toBe(true);
      expect(second.notification._id.toString()).toBe(first.notification._id.toString());

      // Only one record should exist in the database
      const count = await Notification.countDocuments({ idempotencyKey: key });
      expect(count).toBe(1);
    });
  });

  // ==========================================================================
  // 2. Authenticated API Endpoints & Ownership
  // ==========================================================================
  describe('2. Authenticated API Endpoints & Ownership', () => {
    let notif1;
    let notif2;
    let notifWorker;

    beforeEach(async () => {
      notif1 = (
        await notificationService.createNotification({
          recipient: citizenUser._id,
          recipientRole: 'citizen',
          type: 'work_started',
          title: 'Work Started on Pothole',
          message: 'Municipal crew started work',
          relatedEntity: { entityType: 'incident', entityId: testIncident._id },
          actionUrl: `/reports/${testReport._id}`,
          idempotencyKey: 'citizen:notif:1'
        })
      ).notification;

      notif2 = (
        await notificationService.createNotification({
          recipient: citizenUser._id,
          recipientRole: 'citizen',
          type: 'resolution_verified',
          title: 'Pothole Fixed',
          message: 'Pothole has been filled',
          relatedEntity: { entityType: 'incident', entityId: testIncident._id },
          actionUrl: `/reports/${testReport._id}`,
          idempotencyKey: 'citizen:notif:2'
        })
      ).notification;

      notifWorker = (
        await notificationService.createNotification({
          recipient: fieldWorkerUser._id,
          recipientRole: 'field_worker',
          type: 'work_dispatched',
          title: 'Dispatch Order',
          message: 'Fix pothole',
          relatedEntity: { entityType: 'assignment', entityId: new mongoose.Types.ObjectId() },
          actionUrl: '/field/tasks',
          idempotencyKey: 'worker:notif:1'
        })
      ).notification;
    });

    it('should reject unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/notifications');
      expect(res.status).toBe(401);
    });

    it('should retrieve strictly owned notifications with pagination and unread counts', async () => {
      const res = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(2);
      expect(res.body.unreadCount).toBe(2);
      expect(res.body.pagination.total).toBe(2);
      expect(res.body.pagination.page).toBe(1);

      // Verify cross-user isolation: Worker's notification must not leak to Citizen
      const ids = res.body.data.map((n) => n._id);
      expect(ids).toContain(notif1._id.toString());
      expect(ids).toContain(notif2._id.toString());
      expect(ids).not.toContain(notifWorker._id.toString());
    });

    it('should filter unread notifications when unread=true is queried', async () => {
      // Mark one notification as read
      await Notification.findByIdAndUpdate(notif1._id, { isRead: true, readAt: new Date() });

      const res = await request(app)
        .get('/api/notifications?unread=true')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0]._id.toString()).toBe(notif2._id.toString());
      expect(res.body.unreadCount).toBe(1);
    });

    it('should retrieve accurate unread count via /api/notifications/unread-count', async () => {
      const res = await request(app)
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.unreadCount).toBe(2);
    });

    it('should mark a single notification as read via PATCH /api/notifications/:id/read', async () => {
      const res = await request(app)
        .patch(`/api/notifications/${notif1._id}/read`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.isRead).toBe(true);
      expect(res.body.data.readAt).toBeDefined();

      const count = await Notification.countDocuments({ recipient: citizenUser._id, isRead: false });
      expect(count).toBe(1);
    });

    it('should prevent cross-user unauthorized notification read attempts (User B cannot read User A)', async () => {
      // Citizen 2 attempts to mark Citizen 1's notification as read
      const res = await request(app)
        .patch(`/api/notifications/${notif1._id}/read`)
        .set('Authorization', `Bearer ${citizen2Token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);

      // Verify read status was NOT changed
      const unchanged = await Notification.findById(notif1._id);
      expect(unchanged.isRead).toBe(false);
    });

    it('should mark all unread notifications as read via PATCH /api/notifications/mark-all-read', async () => {
      const res = await request(app)
        .patch('/api/notifications/mark-all-read')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.updatedCount).toBe(2);

      const unreadCount = await Notification.countDocuments({ recipient: citizenUser._id, isRead: false });
      expect(unreadCount).toBe(0);

      // Verify Worker's notification was NOT affected
      const workerNotif = await Notification.findById(notifWorker._id);
      expect(workerNotif.isRead).toBe(false);
    });
  });

  // ==========================================================================
  // 3. Real Business Lifecycle Event Triggers
  // ==========================================================================
  describe('3. Real Business Lifecycle Event Triggers', () => {
    let createdAssignment;

    it('Event 1: Work order dispatched -> assigned field worker', async () => {
      createdAssignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          priority: 'high',
          instructions: 'Fill pothole cluster with cold asphalt mix',
          dueDate: new Date(Date.now() + 24 * 3600 * 1000)
        },
        supervisorUser
      );

      // Worker should have received dispatched notification
      const notifs = await Notification.find({ recipient: fieldWorkerUser._id });
      expect(notifs.length).toBe(1);
      expect(notifs[0].type).toBe('work_dispatched');
      expect(notifs[0].recipientRole).toBe('field_worker');
      expect(notifs[0].actionUrl).toBe(`/field/tasks/${createdAssignment._id}`);
      expect(notifs[0].idempotencyKey).toContain(`assignment:${createdAssignment._id}:dispatched:worker`);
    });

    it('Event 2: Assignment accepted -> assigning supervisor', async () => {
      createdAssignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          instructions: 'Fill pothole',
          dueDate: new Date(Date.now() + 24 * 3600 * 1000)
        },
        supervisorUser
      );

      // Worker accepts the assignment
      await assignmentService.acceptAssignment(createdAssignment._id.toString(), fieldWorkerUser);

      // Supervisor should have received acceptance notification
      const supervisorNotifs = await Notification.find({
        recipient: supervisorUser._id,
        type: 'assignment_accepted'
      });

      expect(supervisorNotifs.length).toBe(1);
      expect(supervisorNotifs[0].recipientRole).toBe('supervisor');
      expect(supervisorNotifs[0].title).toContain('Work Order Accepted');
      expect(supervisorNotifs[0].actionUrl).toBe(`/authority/incidents/${testIncident._id}`);
    });

    it('Event 3: Work started -> citizens linked to affected incident (verified relationship)', async () => {
      createdAssignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          instructions: 'Fill pothole',
          dueDate: new Date(Date.now() + 24 * 3600 * 1000)
        },
        supervisorUser
      );
      await assignmentService.acceptAssignment(createdAssignment._id.toString(), fieldWorkerUser);

      // Worker starts on-site work
      await assignmentService.startAssignment(createdAssignment._id.toString(), fieldWorkerUser);

      // Linked citizen should have received work started notification
      const citizenNotifs = await Notification.find({
        recipient: citizenUser._id,
        type: 'work_started'
      });

      expect(citizenNotifs.length).toBe(1);
      expect(citizenNotifs[0].recipientRole).toBe('citizen');
      expect(citizenNotifs[0].actionUrl).toBe(`/reports/${testReport._id}`);
      expect(citizenNotifs[0].idempotencyKey).toContain(`incident:${testIncident._id}:work_started`);

      // Unlinked citizen 2 must NOT receive any notification
      const unlinkedNotifs = await Notification.find({ recipient: citizenUser2._id });
      expect(unlinkedNotifs.length).toBe(0);
    });

    it('Event 4: Repair evidence/resolution submitted -> responsible supervisor', async () => {
      createdAssignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          instructions: 'Fill pothole',
          dueDate: new Date(Date.now() + 24 * 3600 * 1000)
        },
        supervisorUser
      );
      await assignmentService.acceptAssignment(createdAssignment._id.toString(), fieldWorkerUser);
      await assignmentService.startAssignment(createdAssignment._id.toString(), fieldWorkerUser);

      // Worker submits resolution
      const subRes = await assignmentService.submitResolution(
        createdAssignment._id.toString(),
        {
          summary: 'Filled pothole and rolled asphalt smooth',
          beforeImages: [{ url: '/uploads/before.jpg' }],
          afterImages: [{ url: '/uploads/after.jpg' }]
        },
        fieldWorkerUser
      );

      // Supervisor should have received resolution submitted notification
      const supervisorNotifs = await Notification.find({
        recipient: supervisorUser._id,
        type: 'resolution_submitted'
      });

      expect(supervisorNotifs.length).toBe(1);
      expect(supervisorNotifs[0].actionUrl).toBe(`/supervisor/verifications/${subRes.resolution._id}`);
      expect(supervisorNotifs[0].priority).toBe('high');
    });

    it('Event 5: Resolution verified -> assigned worker and affected citizens', async () => {
      createdAssignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          instructions: 'Fill pothole',
          dueDate: new Date(Date.now() + 24 * 3600 * 1000)
        },
        supervisorUser
      );
      await assignmentService.acceptAssignment(createdAssignment._id.toString(), fieldWorkerUser);
      await assignmentService.startAssignment(createdAssignment._id.toString(), fieldWorkerUser);

      const subRes = await assignmentService.submitResolution(
        createdAssignment._id.toString(),
        {
          summary: 'Filled pothole',
          beforeImages: [{ url: '/uploads/before.jpg' }],
          afterImages: [{ url: '/uploads/after.jpg' }]
        },
        fieldWorkerUser
      );

      // Supervisor verifies resolution
      await resolutionService.verifyResolution(
        subRes.resolution._id.toString(),
        { verificationNotes: 'Work verified on site, asphalt compacted well.' },
        supervisorUser
      );

      // 5a. Worker receives resolution verified notification
      const workerVerifiedNotif = await Notification.findOne({
        recipient: fieldWorkerUser._id,
        type: 'resolution_verified'
      });
      expect(workerVerifiedNotif).not.toBeNull();
      expect(workerVerifiedNotif.title).toContain('Resolution Verified');

      // 5b. Affected citizen receives issue resolved notification
      const citizenResolvedNotif = await Notification.findOne({
        recipient: citizenUser._id,
        type: 'resolution_verified'
      });
      expect(citizenResolvedNotif).not.toBeNull();
      expect(citizenResolvedNotif.title).toContain('Issue Resolved');
      expect(citizenResolvedNotif.actionUrl).toBe(`/reports/${testReport._id}`);
    });

    it('Event 6: Resolution rejected -> assigned worker with supervisor rework reason', async () => {
      createdAssignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          instructions: 'Fill pothole',
          dueDate: new Date(Date.now() + 24 * 3600 * 1000)
        },
        supervisorUser
      );
      await assignmentService.acceptAssignment(createdAssignment._id.toString(), fieldWorkerUser);
      await assignmentService.startAssignment(createdAssignment._id.toString(), fieldWorkerUser);

      const subRes = await assignmentService.submitResolution(
        createdAssignment._id.toString(),
        {
          summary: 'Filled pothole',
          beforeImages: [{ url: '/uploads/before.jpg' }],
          afterImages: [{ url: '/uploads/after.jpg' }]
        },
        fieldWorkerUser
      );

      const reworkReason = 'Edges are unsealed and gravel loose; must compact properly and seal borders.';

      // Supervisor rejects resolution
      await resolutionService.rejectResolution(
        subRes.resolution._id.toString(),
        { reason: reworkReason },
        supervisorUser
      );

      // Worker receives rework required notification containing supervisor's reason
      const workerRejectedNotif = await Notification.findOne({
        recipient: fieldWorkerUser._id,
        type: 'resolution_rejected'
      });

      expect(workerRejectedNotif).not.toBeNull();
      expect(workerRejectedNotif.title).toContain('Rework Required');
      expect(workerRejectedNotif.message).toContain(reworkReason);
      expect(workerRejectedNotif.priority).toBe('high');
      expect(workerRejectedNotif.actionUrl).toBe(`/field/tasks/${createdAssignment._id}`);
    });
  });

  // ==========================================================================
  // 4. Overdue Follow-up Evaluator & Daily Deduplication
  // ==========================================================================
  describe('4. Overdue Follow-up Evaluator & Daily Deduplication', () => {
    let overdueAssignment;

    beforeEach(async () => {
      // Create an assignment with past due date
      const pastDate = new Date(Date.now() - 48 * 3600 * 1000); // 2 days ago

      overdueAssignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          instructions: 'Urgent pothole repair',
          dueDate: pastDate
        },
        supervisorUser
      );
    });

    it('should identify overdue assignments and alert both worker and supervisor', async () => {
      const evalResult = await notificationService.evaluateOverdueAssignments();

      expect(evalResult.overdueCount).toBe(1);
      expect(evalResult.notificationsCreated).toBe(2); // 1 for worker + 1 for supervisor

      const workerNotif = await Notification.findOne({
        recipient: fieldWorkerUser._id,
        type: 'work_overdue'
      });
      expect(workerNotif).not.toBeNull();
      expect(workerNotif.title).toContain('Overdue Work Order Alert');
      expect(workerNotif.priority).toBe('high');

      const supervisorNotif = await Notification.findOne({
        recipient: supervisorUser._id,
        type: 'work_overdue'
      });
      expect(supervisorNotif).not.toBeNull();
      expect(supervisorNotif.title).toContain('Overdue Assignment Warning');
    });

    it('should enforce daily deduplication and prevent repeated alerts on the same day', async () => {
      // First evaluation run
      const firstRun = await notificationService.evaluateOverdueAssignments();
      expect(firstRun.notificationsCreated).toBe(2);

      // Second immediate evaluation run on the same day
      const secondRun = await notificationService.evaluateOverdueAssignments();
      expect(secondRun.overdueCount).toBe(1);
      expect(secondRun.notificationsCreated).toBe(0); // Deduplicated!

      // Total overdue notifications in database remains 2
      const totalOverdue = await Notification.countDocuments({ type: 'work_overdue' });
      expect(totalOverdue).toBe(2);
    });

    it('should exclude completed, verified, and cancelled assignments from overdue alerts', async () => {
      // Update status to work_completed
      await Assignment.findByIdAndUpdate(overdueAssignment._id, { status: 'work_completed' });

      const evalResult = await notificationService.evaluateOverdueAssignments();
      expect(evalResult.overdueCount).toBe(0);
      expect(evalResult.notificationsCreated).toBe(0);
    });

    it('should exclude assignments linked to resolved incidents', async () => {
      await Incident.findByIdAndUpdate(testIncident._id, { status: 'resolved' });

      const evalResult = await notificationService.evaluateOverdueAssignments();
      expect(evalResult.overdueCount).toBe(0);
      expect(evalResult.notificationsCreated).toBe(0);
    });

    it('should allow supervisors to trigger manual evaluation via POST /api/notifications/evaluate-overdue', async () => {
      const res = await request(app)
        .post('/api/notifications/evaluate-overdue')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.overdueCount).toBe(1);
    });

    it('should forbid citizens and field workers from triggering overdue evaluation', async () => {
      const citizenRes = await request(app)
        .post('/api/notifications/evaluate-overdue')
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(citizenRes.status).toBe(403);

      const workerRes = await request(app)
        .post('/api/notifications/evaluate-overdue')
        .set('Authorization', `Bearer ${workerToken}`);
      expect(workerRes.status).toBe(403);
    });
  });

  // ==========================================================================
  // 5. Reliability & Non-Blocking Resilience
  // ==========================================================================
  describe('5. Reliability & Non-Blocking Resilience', () => {
    it('primary dispatch operation must succeed even if notification delivery fails', async () => {
      // Spy on notificationService.createNotification to simulate an unexpected error
      const originalCreate = notificationService.createNotification;
      jest.spyOn(notificationService, 'createNotification').mockImplementation(async () => {
        throw new Error('Simulated transient notification storage timeout');
      });

      // Dispatch assignment
      const assignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: fieldWorkerUser._id.toString(),
          instructions: 'Pothole patch',
          dueDate: new Date(Date.now() + 24 * 3600 * 1000)
        },
        supervisorUser
      );

      // Primary business operation succeeded
      expect(assignment).toBeDefined();
      expect(assignment.status).toBe('assigned');

      // Verify assignment was actually saved in MongoDB
      const savedInDb = await Assignment.findById(assignment._id);
      expect(savedInDb).not.toBeNull();

      notificationService.createNotification.mockRestore();
    });

    it('safely handles missing assigned worker on dispatch without throwing', async () => {
      // Dispatch work to department without assignedWorkerId
      const assignment = await assignmentService.createAssignment(
        testIncident._id.toString(),
        {
          department: 'roads',
          assignedWorkerId: null,
          instructions: 'Pothole patch general crew'
        },
        supervisorUser
      );

      expect(assignment).toBeDefined();
      expect(assignment.assignedWorkerId).toBeNull();
    });
  });
});
