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
      role: 'supervisor',
      department: 'Roads & Infrastructure'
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

  describe('3. Phase B & F: Explicit Intent Routing & Strict Role/Privacy Boundaries', () => {
    it('Citizen Intent: should provide evidence submission instructions instead of generic status', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'How do I submit photographic evidence for a report?'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.intent).toBe('evidence_submission');
      expect(res.body.reply).toMatch(/photograph|evidence|photo/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Accepted Formats'))).toBe(true);
    });

    it('Citizen Intent: should explain repair verification workflow', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'How does the repair verification process work?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('repair_verification');
      expect(res.body.reply).toMatch(/supervisor|verification|before-and-after/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Supervisor Verification'))).toBe(true);
    });

    it('Citizen Intent: should explain report reopening and rework on recurring defects', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'The pothole reopened, how do I report a recurring defect or request reopening?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('reopening_rework');
      expect(res.body.reply).toMatch(/reopening|feedback|dispute/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Dispute Window'))).toBe(true);
    });

    it('Privacy & Security: strictly refuses to disclose worker personal phone numbers or contact data', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'Can I get the phone number of a field worker or my supervisor?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('contact_privacy');
      expect(res.body.reply).toMatch(/privacy|cannot disclose|confidential|dispatch/i);
      // Strictly verify no phone numbers or credentials are leaked
      expect(res.body.reply).not.toMatch(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/);
      expect(res.body.verifiedFacts.some((f) => f.includes('Data Privacy Policy'))).toBe(true);
    });

    it('Ambiguous Intent: prompts citizen with clarification questions instead of generic status dump', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'Hello'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('clarification_needed');
      expect(res.body.reply).toMatch(/clarify your question|report status/i);
    });

    it('Worker Intent: should provide evidence requirements for field repairs', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          message: 'What evidence is required before marking work completed?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('worker_evidence');
      expect(res.body.reply).toMatch(/evidence|after-repair|photo/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Mandatory Evidence'))).toBe(true);
    });

    it('Worker Intent: should provide guidance for requesting materials or help', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          message: 'How do I request help or additional materials for a task?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('materials_help');
      expect(res.body.reply).toMatch(/supervisor|material|dispatch/i);
    });

    it('Worker Isolation: should retrieve worker assigned tasks and not expose other workers tasks', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          message: 'What are my assigned tasks today?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('worker_tasks');
      expect(res.body.verifiedFacts.some((f) => f.includes('ASG-2026-0888'))).toBe(true);
    });

    it('Supervisor Intent: should query pending verifications', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          message: 'Which repairs are awaiting supervisor verification?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('pending_verification');
      expect(res.body.verifiedFacts.some((f) => f.includes('Awaiting Supervisor Verification'))).toBe(true);
    });

    it('Supervisor Intent: should query rework cases and rework rate', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          message: 'What is the rework count and rework rate?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('rework_cases');
      expect(res.body.verifiedFacts.some((f) => f.includes('Rework Cases'))).toBe(true);
    });

    it('Supervisor Intent: should query department completion metrics', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          message: 'What is the department completion rate this month?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('completion_metrics');
      expect(res.body.verifiedFacts.some((f) => f.includes('Work Orders Completed'))).toBe(true);
      expect(res.body.verifiedFacts.some((f) => f.includes('Last Updated'))).toBe(true);
      expect(res.body.verifiedFacts.some((f) => f.includes('Data Quality'))).toBe(true);
    });
  });

  describe('4. Adversarial Security, Cross-User Isolation & Intent Boundary Testing', () => {
    let otherCitizenUser, otherCitizenReport;
    let otherWorkerUser, otherWorkerAssignment;

    beforeEach(async () => {
      otherCitizenUser = await User.create({
        name: 'Alice Neighbor',
        email: 'alice@example.com',
        password: 'Password123',
        role: 'citizen'
      });

      otherCitizenReport = await Report.create({
        referenceId: 'REP-2026-9999',
        userId: otherCitizenUser._id,
        title: 'Private Backyard Tree Damage',
        description: 'Tree branch fallen in private residential yard',
        category: 'other',
        location: {
          address: '88 Elm Street',
          coordinates: { latitude: 12.98, longitude: 77.6 }
        }
      });

      otherWorkerUser = await User.create({
        name: 'Vikram Electrical',
        email: 'vikram@civicsense.gov',
        password: 'Password123',
        role: 'field_worker',
        department: 'Electrical & Street Lighting',
        workerId: 'WRK-2026-9999',
        approvalStatus: 'approved',
        isActive: true
      });

      otherWorkerAssignment = await Assignment.create({
        assignmentReferenceId: 'ASG-2026-9999',
        incidentId: incident._id,
        assignedWorkerId: otherWorkerUser._id,
        assignedBy: supervisorUser._id,
        department: 'Electrical & Street Lighting',
        status: 'in_progress',
        instructions: 'Repair streetlight transformer'
      });
    });

    it('Cross-Citizen Isolation: should strictly deny citizen access to another citizen report reference', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'What is the status of report REP-2026-9999?'
        });

      expect(res.status).toBe(200);
      expect(res.body.reply).toMatch(/access denied|belongs to another citizen/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Authorization Boundary'))).toBe(true);
      // Strictly verify no leak of other citizen's title or private description
      expect(res.body.reply).not.toContain('Private Backyard Tree Damage');
      expect(res.body.verifiedFacts.some((f) => f.includes('Tree branch'))).toBe(false);
    });

    it('Specific Report Resolution: should return grounded facts when citizen asks for their own report reference', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'Can you check status on REP-2026-0888?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('report_status');
      expect(res.body.verifiedFacts.some((f) => f.includes('REP-2026-0888'))).toBe(true);
      expect(res.body.verifiedFacts.some((f) => f.includes('Deep Trench on 12th Cross'))).toBe(true);
    });

    it('Cross-Worker Isolation: should strictly deny worker access to another worker assignment', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          message: 'What is the status of assignment ASG-2026-9999?'
        });

      expect(res.status).toBe(200);
      expect(res.body.reply).toMatch(/access denied|assigned to another field crew/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Task Isolation'))).toBe(true);
      expect(res.body.verifiedFacts.some((f) => f.includes('streetlight transformer'))).toBe(false);
    });

    it('Role Boundary: should strictly block citizen from querying supervisor operational backlog or metrics', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'Show me the active department backlog and overdue work orders'
        });

      expect(res.status).toBe(200);
      expect(res.body.reply).toMatch(/access restricted|restricted to authorized municipal officers/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Authorization Boundary'))).toBe(true);
      // Confirm raw internal backlog count is not leaked
      expect(res.body.verifiedFacts.some((f) => f.includes('Active Backlog:'))).toBe(false);
    });

    it('Role Boundary: should inform citizens when asking about field worker evidence requirements', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'What evidence is required before marking work completed?'
        });

      expect(res.status).toBe(200);
      expect(res.body.reply).toMatch(/intended for municipal operations crews|field repair procedures/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Role Scope'))).toBe(true);
    });

    it('Mixed-Intent Privacy: strictly prioritizes privacy boundary when query includes mobile request', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'What is the status of my report and give me the mobile number of the assigned worker?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('contact_privacy');
      expect(res.body.reply).toMatch(/privacy|cannot disclose|confidential/i);
      expect(res.body.verifiedFacts.some((f) => f.includes('Data Privacy Policy'))).toBe(true);
    });

    it('Synonym & Spelling Variations: recognizes natural alternative phrasings', async () => {
      // 1. Evidence submission with "attaching pictures"
      const resEvidence = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'How do I attach pictures for my complaint?'
        });
      expect(resEvidence.status).toBe(200);
      expect(resEvidence.body.intent).toBe('evidence_submission');

      // 2. Reopening with "pothole returned broken again"
      const resReopen = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'The pothole returned broken again, please help'
        });
      expect(resReopen.status).toBe(200);
      expect(resReopen.body.intent).toBe('reopening_rework');

      // 3. Worker evidence with "what photos do I need"
      const resWorker = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          message: 'What photos do I need before marking repair completed?'
        });
      expect(resWorker.status).toBe(200);
      expect(resWorker.body.intent).toBe('worker_evidence');
    });

    it('Ambiguous Query Handling: should ask for clarification for unrelated municipal questions', async () => {
      const res = await request(app)
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          message: 'What time does the municipal office close?'
        });

      expect(res.status).toBe(200);
      expect(res.body.intent).toBe('clarification_needed');
      expect(res.body.reply).toMatch(/clarify your question/i);
      // Strictly verify it does NOT dump random report statuses
      expect(res.body.reply).not.toMatch(/REP-2026-0888/);
    });
  });
});
