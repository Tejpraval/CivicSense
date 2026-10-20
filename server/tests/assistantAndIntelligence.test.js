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

describe('Phase E & F — CivicOps Assistant & City-Level Intelligence Test Suite', () => {
  let adminUser, adminToken;
  let supervisorUser, supervisorToken;
  let citizenUser, citizenToken;
  let workerUser, workerToken;
  let report, incident, assignment, resolution;

  beforeEach(async () => {
    // 1. Users
    adminUser = await User.create({
      name: 'City Commissioner',
      email: 'commissioner@civicsense.gov',
      password: 'Password123',
      role: 'admin'
    });
    const resAdm = await request(app).post('/api/auth/login').send({
      email: 'commissioner@civicsense.gov',
      password: 'Password123'
    });
    adminToken = resAdm.body.data.token;

    supervisorUser = await User.create({
      name: 'Supervisor Sara',
      email: 'sara@civicsense.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'sara@civicsense.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    citizenUser = await User.create({
      name: 'John Resident',
      email: 'john@example.com',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'john@example.com',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    workerUser = await User.create({
      name: 'Ravi Worker',
      email: 'ravi@civicsense.gov',
      password: 'Password123',
      role: 'field_worker',
      department: 'Roads & Infrastructure',
      workerId: 'WRK-2026-0005',
      approvalStatus: 'approved',
      isActive: true
    });
    const resWk = await request(app).post('/api/auth/login').send({
      email: 'ravi@civicsense.gov',
      password: 'Password123'
    });
    workerToken = resWk.body.data.token;

    // 2. Incident & Report with valid GPS coordinates
    report = await Report.create({
      referenceId: 'REP-2026-0888',
      userId: citizenUser._id,
      title: 'Deep Trench on 12th Cross',
      description: 'Major road trench hazard',
      category: 'roads',
      location: {
        address: '12th Cross & 4th Main',
        coordinates: {
          latitude: 12.9716,
          longitude: 77.5946
        }
      }
    });

    incident = await Incident.create({
      referenceId: 'INC-2026-0888',
      title: 'Deep Trench on 12th Cross',
      category: 'roads',
      status: 'in_progress',
      priority: 'high',
      assignedDepartment: 'Roads & Infrastructure',
      primaryReportId: report._id,
      reportIds: [report._id],
      location: {
        address: '12th Cross & 4th Main',
        coordinates: {
          latitude: 12.9716,
          longitude: 77.5946
        }
      },
      createdBy: adminUser._id
    });

    report.incidentId = incident._id;
    await report.save();

    assignment = await Assignment.create({
      assignmentReferenceId: 'ASG-2026-0888',
      incidentId: incident._id,
      assignedWorkerId: workerUser._id,
      assignedBy: supervisorUser._id,
      department: 'Roads & Infrastructure',
      status: 'work_completed',
      priority: 'high',
      instructions: 'Backfill and compact road trench',
      completedAt: new Date()
    });

    resolution = await Resolution.create({
      assignmentId: assignment._id,
      incidentId: incident._id,
      submittedBy: workerUser._id,
      verificationStatus: 'verified',
      closureStatus: 'open',
      citizenFeedback: { status: 'pending' },
      summary: 'Trench backfilled and compacted',
      beforeImages: [{ url: '/api/resolutions/1/images/before.jpg', filename: 'before.jpg' }],
      afterImages: [{ url: '/api/resolutions/1/images/after.jpg', filename: 'after.jpg' }]
    });
  });

  describe('1. Phase E: Citizen and Officer Assistant', () => {
    it('should provide grounded status facts and action suggestions for citizen user', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'What is happening with my road repair report?'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.reply).toBeDefined();
      expect(res.body.verifiedFacts.length).toBeGreaterThan(0);
      expect(res.body.verifiedFacts.some((f) => f.includes('REP-2026-0888'))).toBe(true);
      expect(res.body.actionSuggestions.length).toBeGreaterThan(0);
    });

    it('should provide operational backlog facts and dashboard links for supervisor', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          message: 'Give me an operational summary of active work orders.'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.reply).toBeDefined();
      expect(res.body.verifiedFacts.some((f) => f.includes('Active Backlog'))).toBe(true);
    });

    it('should return role-tailored quick starter prompts', async () => {
      const resCitizen = await request(app)
        .get('/api/assistant/quick-prompts')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resCitizen.status).toBe(200);
      expect(resCitizen.body.data.role).toBe('citizen');
      expect(resCitizen.body.data.prompts.length).toBeGreaterThan(0);
      expect(resCitizen.body.data.prompts[0]).toContain('status of my reports');

      const resSup = await request(app)
        .get('/api/assistant/quick-prompts')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(resSup.status).toBe(200);
      expect(resSup.body.data.role).toBe('supervisor');
      expect(resSup.body.data.prompts[0]).toContain('backlog and overdue');
    });
  });

  describe('2. Phase F: City-Level Intelligence & Spatial Hotspots', () => {
    it('should compute spatial clustering hotspots for incidents with valid GPS coordinates', async () => {
      // Add a second incident in the same grid vicinity
      await Incident.create({
        referenceId: 'INC-2026-0889',
        title: 'Damaged sidewalk near 12th Cross',
        category: 'roads',
        status: 'open',
        priority: 'medium',
        assignedDepartment: 'Roads & Infrastructure',
        primaryReportId: report._id,
        reportIds: [report._id],
        location: {
          address: '12th Cross near Main',
          coordinates: {
            latitude: 12.9720, // Same 2-decimal grid (12.97, 77.59)
            longitude: 77.5950
          }
        },
        createdBy: adminUser._id
      });

      const res = await request(app)
        .get('/api/analytics/city-intelligence')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const data = res.body.data;
      expect(data.spatialHotspots).toBeDefined();
      expect(data.spatialHotspots.totalGeolocatedIncidents).toBeGreaterThanOrEqual(2);
      expect(data.spatialHotspots.hotspotClusters.length).toBeGreaterThanOrEqual(1);

      const topHotspot = data.spatialHotspots.hotspotClusters[0];
      expect(topHotspot.incidentCount).toBeGreaterThanOrEqual(2);
      expect(topHotspot.isRecurringHotspot).toBe(true);
      expect(topHotspot.categories.roads).toBeGreaterThanOrEqual(2);
    });

    it('should calculate worker sample size confidence without unfair small-N rankings', async () => {
      const res = await request(app)
        .get('/api/analytics/city-intelligence')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      const data = res.body.data;
      expect(data.workerFairnessAnalysis).toBeDefined();
      expect(data.workerFairnessAnalysis.workers.length).toBeGreaterThanOrEqual(1);

      const evaluatedWorker = data.workerFairnessAnalysis.workers.find(
        (w) => w.workerId === workerUser.workerId
      );
      expect(evaluatedWorker).toBeDefined();
      // Only 1 verified task, so confidence should be marked insufficient_sample
      expect(evaluatedWorker.confidenceLevel).toBe('insufficient_sample');
      expect(evaluatedWorker.sampleExplanation).toContain('too small');
    });

    it('should provide transparent methodology explanations', async () => {
      const res = await request(app)
        .get('/api/analytics/city-intelligence')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.methodology).toBeDefined();
      expect(res.body.data.methodology.spatialClustering).toContain('Grid-based');
      expect(res.body.data.methodology.fairnessPolicy).toContain('insufficient_sample');
    });
  });
});
