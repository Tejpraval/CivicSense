const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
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

describe('Phase G — Complete Operational Intelligence & Worker Performance REST API Suite', () => {
  let adminUser, adminToken;
  let supervisorUser, supervisorToken;
  let unassignedSupervisorUser, unassignedSupervisorToken;
  let authorityRoadsUser, authorityRoadsToken;
  let authorityGlobalUser, authorityGlobalToken;
  let fieldWorkerUser1, workerToken1;
  let citizenUser, citizenToken;

  let worker1, worker2;
  let reportRoads, incidentRoads;
  let reportWater, incidentWater;

  beforeEach(async () => {
    // 1. Admin
    adminUser = await User.create({
      name: 'System Admin',
      email: 'admin@cityhall.gov',
      password: 'Password123',
      role: 'admin'
    });
    const resAdmin = await request(app).post('/api/auth/login').send({
      email: 'admin@cityhall.gov',
      password: 'Password123'
    });
    adminToken = resAdmin.body.data.token;

    // 2. Supervisor with assigned department
    supervisorUser = await User.create({
      name: 'Sarah Supervisor',
      email: 'supervisor.sarah@cityhall.gov',
      password: 'Password123',
      role: 'supervisor',
      department: 'Roads & Infrastructure'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'supervisor.sarah@cityhall.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    // 2b. Unassigned Supervisor (no department assigned)
    unassignedSupervisorUser = await User.create({
      name: 'Unassigned Supervisor',
      email: 'supervisor.unassigned@cityhall.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resUnassignedSup = await request(app).post('/api/auth/login').send({
      email: 'supervisor.unassigned@cityhall.gov',
      password: 'Password123'
    });
    unassignedSupervisorToken = resUnassignedSup.body.data.token;

    // 3. Authority scoped to 'Roads & Infrastructure'
    authorityRoadsUser = await User.create({
      name: 'Chief Roads Authority',
      email: 'chief.roads@cityhall.gov',
      password: 'Password123',
      role: 'authority',
      department: 'Roads & Infrastructure'
    });
    const resAuthRoads = await request(app).post('/api/auth/login').send({
      email: 'chief.roads@cityhall.gov',
      password: 'Password123'
    });
    authorityRoadsToken = resAuthRoads.body.data.token;

    // 4. Global Authority (no department assigned)
    authorityGlobalUser = await User.create({
      name: 'City Commissioner',
      email: 'commissioner@cityhall.gov',
      password: 'Password123',
      role: 'authority'
    });
    const resAuthGlobal = await request(app).post('/api/auth/login').send({
      email: 'commissioner@cityhall.gov',
      password: 'Password123'
    });
    authorityGlobalToken = resAuthGlobal.body.data.token;

    // 5. Field Worker 1 (Roads)
    worker1 = await User.create({
      name: 'Marcus Worker',
      email: 'marcus@cityworks.gov',
      password: 'Password123',
      role: 'field_worker',
      department: 'Roads & Infrastructure',
      workerId: 'WRK-2026-0001',
      approvalStatus: 'approved',
      isActive: true
    });
    const resW1 = await request(app).post('/api/auth/login').send({
      email: 'marcus@cityworks.gov',
      password: 'Password123'
    });
    workerToken1 = resW1.body.data.token;

    // 6. Field Worker 2 (Water)
    worker2 = await User.create({
      name: 'Elena Pipe',
      email: 'elena@cityworks.gov',
      password: 'Password123',
      role: 'field_worker',
      department: 'Water Supply & Drainage',
      workerId: 'WRK-2026-0002',
      approvalStatus: 'approved',
      isActive: true
    });

    // 7. Citizen
    citizenUser = await User.create({
      name: 'Jane Citizen',
      email: 'citizen.jane@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'citizen.jane@example.com',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    // 8. Seed Reports & Incidents
    reportRoads = await Report.create({
      referenceId: 'REP-2026-0001',
      userId: citizenUser._id,
      title: 'Pothole on Main Road',
      description: 'Dangerous pothole',
      category: 'roads',
      location: { address: '123 Main St' }
    });
    incidentRoads = await Incident.create({
      referenceId: 'INC-2026-0001',
      title: 'Pothole on Main Road',
      category: 'roads',
      location: { address: '123 Main St' },
      primaryReportId: reportRoads._id,
      reportIds: [reportRoads._id],
      assignedDepartment: 'Roads & Infrastructure',
      createdBy: adminUser._id,
      status: 'in_progress'
    });

    reportWater = await Report.create({
      referenceId: 'REP-2026-0002',
      userId: citizenUser._id,
      title: 'Water Pipe Burst',
      description: 'Major leak',
      category: 'water',
      location: { address: '456 Oak St' }
    });
    incidentWater = await Incident.create({
      referenceId: 'INC-2026-0002',
      title: 'Water Pipe Burst',
      category: 'water',
      location: { address: '456 Oak St' },
      primaryReportId: reportWater._id,
      reportIds: [reportWater._id],
      assignedDepartment: 'Water Supply & Drainage',
      createdBy: adminUser._id,
      status: 'open'
    });
  });

  describe('1. Role-Based Access Control & Permission Enforcement', () => {
    it('should reject unauthenticated requests with 401 Unauthorized', async () => {
      const res = await request(app).get('/api/analytics/overview');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject citizen requests with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should reject field worker requests with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${workerToken1}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should permit supervisor access to all analytics endpoints', async () => {
      const resOverview = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resOverview.status).toBe(200);
      expect(resOverview.body.success).toBe(true);

      const resDepts = await request(app)
        .get('/api/analytics/departments')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resDepts.status).toBe(200);

      const resWorkers = await request(app)
        .get('/api/analytics/workers')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resWorkers.status).toBe(200);

      const resTrends = await request(app)
        .get('/api/analytics/trends')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resTrends.status).toBe(200);
    });

    it('should permit admin access to all analytics endpoints', async () => {
      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should enforce department scoping for authority with assigned department', async () => {
      // Create assignments across both departments
      await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0001',
        incidentId: incidentRoads._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Fix pothole',
        status: 'in_progress'
      });
      await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0002',
        incidentId: incidentWater._id,
        department: 'Water Supply & Drainage',
        assignedWorkerId: worker2._id,
        assignedBy: adminUser._id,
        instructions: 'Repair pipe',
        status: 'assigned'
      });

      // Authority for Roads queries overview
      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${authorityRoadsToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.scope.department).toBe('Roads & Infrastructure');
      expect(res.body.data.workload.totalAssignments).toBe(1);

      // Even if authority attempts to query Water department in query params, it is scoped to Roads
      const resOverride = await request(app)
        .get('/api/analytics/overview?department=Water%20Supply%20%26%20Drainage')
        .set('Authorization', `Bearer ${authorityRoadsToken}`);
      expect(resOverride.status).toBe(200);
      expect(resOverride.body.data.scope.department).toBe('Roads & Infrastructure');
      expect(resOverride.body.data.workload.totalAssignments).toBe(1);
    });

    it('should reject unassigned supervisor requests with 403 Forbidden across all analytics endpoints', async () => {
      const resOverview = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${unassignedSupervisorToken}`);
      expect(resOverview.status).toBe(403);
      expect(resOverview.body.success).toBe(false);
      expect(resOverview.body.error).toMatch(/assigned municipal department/i);

      const resDepts = await request(app)
        .get('/api/analytics/departments')
        .set('Authorization', `Bearer ${unassignedSupervisorToken}`);
      expect(resDepts.status).toBe(403);

      const resWorkers = await request(app)
        .get('/api/analytics/workers')
        .set('Authorization', `Bearer ${unassignedSupervisorToken}`);
      expect(resWorkers.status).toBe(403);

      const resTrends = await request(app)
        .get('/api/analytics/trends')
        .set('Authorization', `Bearer ${unassignedSupervisorToken}`);
      expect(resTrends.status).toBe(403);
    });

    it('should reject unassigned authority requests with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${authorityGlobalToken}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/assigned municipal department/i);
    });

    it('should reject unassigned supervisor attempting to forge department via query parameter', async () => {
      const res = await request(app)
        .get('/api/analytics/overview?department=Roads%20%26%20Infrastructure')
        .set('Authorization', `Bearer ${unassignedSupervisorToken}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/assigned municipal department/i);
    });

    it('should enforce department scoping for supervisor with assigned department and ignore query parameter overrides', async () => {
      const resOverride = await request(app)
        .get('/api/analytics/overview?department=Water%20Supply%20%26%20Drainage')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resOverride.status).toBe(200);
      expect(resOverride.body.data.scope.department).toBe('Roads & Infrastructure');
    });

    it('should permit admin to query citywide or filter by requested department', async () => {
      // Citywide query (no department parameter)
      const resGlobal = await request(app)
        .get('/api/analytics/overview')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resGlobal.status).toBe(200);
      expect(resGlobal.body.data.scope.department).toBe('All Departments');

      // Department-filtered query
      const resFiltered = await request(app)
        .get('/api/analytics/overview?department=Water%20Supply%20%26%20Drainage')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resFiltered.status).toBe(200);
      expect(resFiltered.body.data.scope.department).toBe('Water Supply & Drainage');
    });
  });

  describe('2. Operational Overview Calculations & Robust Aggregations', () => {
    it('should calculate accurate workload, active, overdue, verification, and closure totals', async () => {
      const pastDueDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const futureDueDate = new Date(Date.now() + 48 * 60 * 60 * 1000);
      const createdAt = new Date(Date.now() - 48 * 60 * 60 * 1000);
      const completedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);

      // Task 1: Overdue active task in progress
      const a1 = await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0010',
        incidentId: incidentRoads._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Urgent road patch',
        status: 'in_progress',
        dueDate: pastDueDate,
        createdAt
      });

      // Task 2: Awaiting worker acceptance
      await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0011',
        incidentId: incidentRoads._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Review sign',
        status: 'assigned',
        dueDate: futureDueDate
      });

      // Task 3: Work completed with valid duration
      const a3 = await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0012',
        incidentId: incidentRoads._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Completed job',
        status: 'work_completed',
        createdAt,
        completedAt
      });

      // Resolution 1 for Task 3: Verified with 5-star citizen confirmation
      await Resolution.create({
        incidentId: incidentRoads._id,
        assignmentId: a3._id,
        submittedBy: worker1._id,
        summary: 'Repair verified and closed',
        verificationStatus: 'verified',
        verifiedBy: supervisorUser._id,
        verifiedAt: new Date(Date.now() - 12 * 60 * 60 * 1000),
        closureStatus: 'closed',
        citizenFeedback: {
          status: 'confirmed',
          feedbackRating: 5,
          comments: 'Excellent quality work!'
        }
      });

      // Task 4: Requiring rework
      const a4 = await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0013',
        incidentId: incidentRoads._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Pothole rework',
        status: 'rework_required'
      });

      // Resolution 2 for Task 4: Rejected by supervisor
      await Resolution.create({
        incidentId: incidentRoads._id,
        assignmentId: a4._id,
        submittedBy: worker1._id,
        summary: 'Incomplete asphalt',
        verificationStatus: 'rejected_by_supervisor',
        currentCycle: 2,
        submissionHistory: [
          {
            cycle: 1,
            summary: 'Initial attempt',
            supervisorDecision: 'rejected_by_supervisor',
            rejectionReason: 'Edges not compacted',
            reviewedBy: supervisorUser._id,
            reviewedAt: new Date()
          }
        ]
      });

      const res = await request(app)
        .get('/api/analytics/overview?range=30d')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const { workload, verificationAndClosure, efficiency } = res.body.data;

      // Workload
      expect(workload.totalAssignments).toBe(4);
      expect(workload.activeAssignments).toBe(3); // 1 in_progress + 1 assigned + 1 rework_required
      expect(workload.awaitingAcceptance).toBe(1);
      expect(workload.inProgress).toBe(1);
      expect(workload.reworkRequired).toBe(1);
      expect(workload.completedAssignments).toBe(1);
      expect(workload.overdueActive).toBe(1);
      expect(workload.overdueRate).toBe(33.3); // 1 / 3 * 100

      // Verification & Closure
      expect(verificationAndClosure.totalResolutions).toBe(2);
      expect(verificationAndClosure.verifiedResolutions).toBe(1);
      expect(verificationAndClosure.rejectedBySupervisor).toBe(1);
      expect(verificationAndClosure.closedResolutions).toBe(1);
      expect(verificationAndClosure.citizenConfirmed).toBe(1);
      expect(verificationAndClosure.reworkCount).toBe(1);
      expect(verificationAndClosure.reworkRate).toBe(50); // 1 rework / 2 evaluated

      // Efficiency & Quality
      expect(efficiency.avgCompletionHours).toBe(24); // 48h to 24h ago = 24 hours
      expect(efficiency.medianCompletionHours).toBe(24);
      expect(efficiency.avgCitizenRating).toBe(5);
      expect(efficiency.citizenRatingsCount).toBe(1);
    });

    it('should support /api/analytics/summary as an alias for /api/analytics/overview', async () => {
      const res = await request(app)
        .get('/api/analytics/summary')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.workload).toBeDefined();
    });

    it('should safely handle completely empty datasets without errors', async () => {
      const res = await request(app)
        .get('/api/analytics/overview?range=all')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.workload.totalAssignments).toBe(0);
      expect(res.body.data.workload.activeAssignments).toBe(0);
      expect(res.body.data.workload.overdueRate).toBe(0);
      expect(res.body.data.verificationAndClosure.reworkRate).toBe(0);
      expect(res.body.data.efficiency.avgCompletionHours).toBeNull();
      expect(res.body.data.efficiency.avgCitizenRating).toBeNull();
    });
  });

  describe('3. Department Performance & Backlog Metrics', () => {
    it('should aggregate metrics per department and include standard departments', async () => {
      await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0020',
        incidentId: incidentRoads._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Road repair',
        status: 'in_progress'
      });

      const res = await request(app)
        .get('/api/analytics/departments')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.departments)).toBe(true);

      const roadsDept = res.body.data.departments.find((d) => d.department === 'Roads & Infrastructure');
      expect(roadsDept).toBeDefined();
      expect(roadsDept.totalAssignments).toBe(1);
      expect(roadsDept.activeAssignments).toBe(1);
      expect(roadsDept.activeWorkersCount).toBe(1); // worker1

      // Standard departments with zero assignments are present for admin citywide view
      const parksDept = res.body.data.departments.find((d) => d.department === 'Parks & Recreation');
      expect(parksDept).toBeDefined();
      expect(parksDept.totalAssignments).toBe(0);

      // Supervisor is strictly scoped to Roads & Infrastructure
      const resSupervisor = await request(app)
        .get('/api/analytics/departments')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resSupervisor.status).toBe(200);
      expect(resSupervisor.body.data.departments.every((d) => d.department === 'Roads & Infrastructure')).toBe(true);
    });

    it('should gracefully categorize legacy assignments with missing or unassigned department', async () => {
      await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0021',
        incidentId: incidentRoads._id,
        department: 'Unassigned',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Legacy unassigned work',
        status: 'work_completed'
      });

      const res = await request(app)
        .get('/api/analytics/departments')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const unassigned = res.body.data.departments.find((d) => d.department === 'Unassigned');
      expect(unassigned).toBeDefined();
      expect(unassigned.completedAssignments).toBe(1);
    });
  });

  describe('4. Worker Operations & Workload Visibility', () => {
    it('should aggregate individual worker metrics without leaking private fields', async () => {
      const a = await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0030',
        incidentId: incidentRoads._id,
        department: 'Roads & Infrastructure',
        assignedWorkerId: worker1._id,
        assignedBy: adminUser._id,
        instructions: 'Worker task 1',
        status: 'work_completed',
        completedAt: new Date()
      });

      await Resolution.create({
        incidentId: incidentRoads._id,
        assignmentId: a._id,
        submittedBy: worker1._id,
        summary: 'Fixed issue',
        verificationStatus: 'verified',
        citizenFeedback: {
          status: 'confirmed',
          feedbackRating: 4
        }
      });

      const res = await request(app)
        .get('/api/analytics/workers')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pagination.total).toBeGreaterThanOrEqual(1);

      const target = res.body.data.workers.find((w) => w.workerId === 'WRK-2026-0001');
      expect(target).toBeDefined();
      expect(target.name).toBe('Marcus Worker');
      expect(target.department).toBe('Roads & Infrastructure');
      expect(target.workload.totalAssigned).toBe(1);
      expect(target.workload.completedTasks).toBe(1);
      expect(target.outcomes.verifiedTasks).toBe(1);
      expect(target.qualityAndSpeed.avgCitizenRating).toBe(4);
      expect(target.qualityAndSpeed.ratingsCount).toBe(1);

      // Privacy checks: must not leak sensitive authentication data
      expect(target.password).toBeUndefined();
      expect(target.token).toBeUndefined();
      expect(target.otp).toBeUndefined();
    });

    it('should support searching workers by name and sorting by completed tasks', async () => {
      const res = await request(app)
        .get('/api/analytics/workers?search=Marcus&sortBy=completedTasks&sortOrder=desc')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.workers.length).toBe(1);
      expect(res.body.data.workers[0].name).toBe('Marcus Worker');
    });
  });

  describe('5. Time-Series Trends Aggregation', () => {
    it('should generate continuous daily timeline with zero-filled missing days', async () => {
      const res = await request(app)
        .get('/api/analytics/trends?range=7d&interval=day')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.timeline)).toBe(true);
      expect(res.body.data.timeline.length).toBeGreaterThanOrEqual(7);

      // Verify structure of timeline datapoints
      const point = res.body.data.timeline[0];
      expect(point).toHaveProperty('date');
      expect(point).toHaveProperty('label');
      expect(point).toHaveProperty('dispatched');
      expect(point).toHaveProperty('completed');
      expect(point).toHaveProperty('verified');
      expect(point).toHaveProperty('closed');
      expect(point).toHaveProperty('rework');
    });

    it('should support weekly interval trend grouping', async () => {
      const res = await request(app)
        .get('/api/analytics/trends?range=30d&interval=week')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.timeline.length).toBeGreaterThan(0);
      expect(res.body.data.timeline[0].label).toMatch(/Week \d+, \d{4}/);
    });
  });

  describe('6. Query Validation & Error Handling', () => {
    it('should return 400 Bad Request if startDate format is invalid', async () => {
      const res = await request(app)
        .get('/api/analytics/overview?startDate=invalid-date')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Invalid startDate/);
    });

    it('should return 400 Bad Request if endDate format is invalid', async () => {
      const res = await request(app)
        .get('/api/analytics/overview?endDate=not-a-date')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Invalid endDate/);
    });

    it('should return 400 Bad Request if startDate is after endDate', async () => {
      const res = await request(app)
        .get('/api/analytics/overview?startDate=2026-10-20&endDate=2026-10-01')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/startDate must be before or equal to endDate/);
    });
  });
});
