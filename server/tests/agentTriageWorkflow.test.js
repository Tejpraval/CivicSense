const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
const Report = require('../src/models/Report');
const Incident = require('../src/models/Incident');
const Assignment = require('../src/models/Assignment');
const ActionProposal = require('../src/models/ActionProposal');
const IncidentAudit = require('../src/models/IncidentAudit');
const agentTriageService = require('../src/services/agentTriageService');
const followUpEngine = require('../src/services/followUpEngine');
const actionProposalService = require('../src/services/actionProposalService');
const incidentService = require('../src/services/incidentService');
const aiService = require('../src/services/aiService');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('CivicOps Autonomous Triage & Remediation Agent End-to-End Test Suite', () => {
  let adminUser, adminToken;
  let supervisorUser, supervisorToken;
  let supervisorUser2, supervisorToken2;
  let authorityUser, authorityToken;
  let citizenUser, citizenToken;
  let workerUser, workerToken;

  beforeEach(async () => {
    // 1. Seed Users
    adminUser = await User.create({
      name: 'System Admin',
      email: 'admin.triage@civicsense.gov',
      password: 'Password123',
      role: 'admin'
    });
    const resAdm = await request(app).post('/api/auth/login').send({
      email: 'admin.triage@civicsense.gov',
      password: 'Password123'
    });
    adminToken = resAdm.body.data.token;

    supervisorUser = await User.create({
      name: 'Supervisor Sarah',
      email: 'sarah.supervisor@civicsense.gov',
      password: 'Password123',
      role: 'supervisor',
      department: 'Roads & Infrastructure'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'sarah.supervisor@civicsense.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    supervisorUser2 = await User.create({
      name: 'Supervisor Sam',
      email: 'sam.supervisor@civicsense.gov',
      password: 'Password123',
      role: 'supervisor',
      department: 'Water Supply & Sewage'
    });
    const resSup2 = await request(app).post('/api/auth/login').send({
      email: 'sam.supervisor@civicsense.gov',
      password: 'Password123'
    });
    supervisorToken2 = resSup2.body.data.token;

    authorityUser = await User.create({
      name: 'Roads Officer',
      email: 'roads.officer@civicsense.gov',
      password: 'Password123',
      role: 'authority',
      department: 'Roads & Infrastructure'
    });
    const resAuth = await request(app).post('/api/auth/login').send({
      email: 'roads.officer@civicsense.gov',
      password: 'Password123'
    });
    authorityToken = resAuth.body.data.token;

    citizenUser = await User.create({
      name: 'John Citizen',
      email: 'citizen@civicsense.gov',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'citizen@civicsense.gov',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    workerUser = await User.create({
      name: 'Bob Worker',
      email: 'bob.worker@civicsense.gov',
      password: 'Password123',
      role: 'field_worker',
      department: 'Roads & Infrastructure',
      workerId: 'WRK-2026-0042',
      approvalStatus: 'approved',
      isActive: true
    });
    const resWrk = await request(app).post('/api/auth/login').send({
      email: 'bob.worker@civicsense.gov',
      password: 'Password123'
    });
    workerToken = resWrk.body.data.token;
  });

  // Helper to create valid reports
  const createTestReport = async (overrides = {}) => {
    const timestamp = Date.now();
    const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
    const referenceId = overrides.referenceId || `CS-${timestamp}-${randomHex}`;

    return await Report.create({
      userId: citizenUser._id,
      referenceId,
      title: 'Pothole on Main Road',
      description: 'Severe pothole near junction causing vehicle damage.',
      category: 'roads',
      location: {
        address: '100 Main Street, Ward 4',
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
      },
      status: 'submitted',
      incidentId: null,
      ...overrides
    });
  };

  // Helper to create valid incidents
  const createTestIncident = async (primaryReport, overrides = {}) => {
    return await incidentService.createIncident({
      primaryReportId: primaryReport._id,
      title: primaryReport.title,
      category: primaryReport.category,
      priority: 'medium',
      assignedDepartment: 'Roads & Infrastructure',
      address: primaryReport.location.address,
      coordinates: primaryReport.location.coordinates,
      ...overrides
    }, adminUser);
  };

  // ============================================================================
  // Group 1: Triage Decisions
  // ============================================================================
  describe('1. Triage Decision Policy & Investigation Engine', () => {
    test('1. A clear, eligible duplicate produces exactly one link_report proposal', async () => {
      // Create existing incident from earlier report
      const rep1 = await createTestReport({ title: 'Large crater on MG Road' });
      const inc = await createTestIncident(rep1);

      // Create new untriaged report at same location
      const rep2 = await createTestReport({
        title: 'Deep pothole on MG Road near junction',
        description: 'Vehicles slowing down abruptly due to crater in middle lane.'
      });

      // Mock candidate search to return high similarity duplicate (0.88 score, 25m distance)
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'all-MiniLM-L6-v2',
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.88,
            distance_meters: 25.0,
            report: rep1,
            reasons: ['High semantic overlap', 'Close geographic proximity']
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.scanned).toBe(1); // Only rep2 is untriaged (rep1 is linked to inc)
      expect(triageResult.proposedLinks).toBe(1);
      expect(triageResult.proposedNewIncidents).toBe(0);

      const proposals = await ActionProposal.find({ actionType: 'link_report' });
      expect(proposals).toHaveLength(1);
      expect(proposals[0].status).toBe('pending_approval');
      expect(proposals[0].origin).toBe('autonomous_agent');
      expect(proposals[0].targetEntity.entityId.toString()).toBe(rep2._id.toString());
      expect(proposals[0].parameters.targetIncidentId.toString()).toBe(inc._id.toString());
      expect(proposals[0].parameters.targetIncidentReferenceId).toBe(inc.referenceId);
      expect(proposals[0].parameters.targetIncidentTitle).toBe(inc.title);
      expect(proposals[0].parameters.reportReferenceId).toBe(rep2.referenceId);
      expect(proposals[0].parameters.reportTitle).toBe(rep2.title);
      expect(proposals[0].parameters.reportDescription).toBe(rep2.description);
      expect(proposals[0].parameters.similarityScore).toBe(0.88);
      expect(proposals[0].parameters.distanceMeters).toBe(25.0);
    });

    test('2. A candidate below novel threshold produces a create_incident proposal when classification is valid', async () => {
      const rep = await createTestReport({
        title: 'Streetlight bulb blown out on 5th cross',
        category: 'streetlights',
        description: 'Entire stretch is pitch black at night.',
        location: {
          address: '5th Cross, Indiranagar',
          coordinates: { latitude: 12.9780, longitude: 77.6408 },
          geo: { type: 'Point', coordinates: [77.6408, 12.9780] }
        }
      });

      // Mock candidate retrieval with no candidate reaching 0.50
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'all-MiniLM-L6-v2',
        ranked_candidates: [
          {
            candidate_id: new mongoose.Types.ObjectId().toString(),
            composite_score: 0.22,
            distance_meters: 350.0,
            reasons: ['Low similarity']
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.scanned).toBe(1);
      expect(triageResult.proposedNewIncidents).toBe(1);
      expect(triageResult.proposedLinks).toBe(0);

      const proposal = await ActionProposal.findOne({ actionType: 'create_incident' });
      expect(proposal).toBeTruthy();
      expect(proposal.status).toBe('pending_approval');
      expect(proposal.origin).toBe('autonomous_agent');
      expect(proposal.parameters.category).toBe('streetlights');
      expect(proposal.parameters.assignedDepartment).toBe('Electrical & Lighting');
    });

    test('3. An ambiguous candidate (score 0.50 - 0.74) does not get linked automatically', async () => {
      const rep1 = await createTestReport({ title: 'Water leakage near park' });
      await createTestIncident(rep1);

      const rep2 = await createTestReport({ title: 'Damp ground near school' });

      // Mock similarity in ambiguous band (0.62)
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'all-MiniLM-L6-v2',
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.62,
            distance_meters: 60.0,
            report: rep1,
            reasons: ['Moderate semantic overlap']
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.proposedLinks).toBe(0);
      expect(triageResult.proposedNewIncidents).toBe(0);
      expect(triageResult.ambiguous).toBe(1);

      const proposals = await ActionProposal.find({});
      expect(proposals).toHaveLength(0);
    });

    test('4. High similarity score with excessive distance (> 100m) does not get linked automatically', async () => {
      const rep1 = await createTestReport({ title: 'Damaged sidewalk slab' });
      await createTestIncident(rep1);

      const rep2 = await createTestReport({ title: 'Broken sidewalk tile' });

      // High text similarity (0.89) but distance is 350m (> 100m)
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'all-MiniLM-L6-v2',
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.89,
            distance_meters: 350.0,
            report: rep1,
            reasons: ['Identical issue description']
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.proposedLinks).toBe(0);
      expect(triageResult.ambiguous).toBe(1);

      const proposals = await ActionProposal.find({});
      expect(proposals).toHaveLength(0);
    });

    test('5. Category or department conflicts trigger safe review', async () => {
      const rep1 = await createTestReport({ category: 'roads', title: 'Road flooding' });
      await createTestIncident(rep1);

      // Report 2 is water/drainage category
      const rep2 = await createTestReport({ category: 'water', title: 'Water pipe burst' });

      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'all-MiniLM-L6-v2',
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.82,
            distance_meters: 40.0,
            report: rep1,
            reasons: ['Nearby water related event']
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.proposedLinks).toBe(0);
      expect(triageResult.ambiguous).toBe(1);
    });

    test('6. Missing or invalid classification output cannot create a malformed proposal', async () => {
      const rep = await createTestReport({ category: 'other', title: 'Unspecified issue' });

      // Mock classifier failure returning invalid category
      jest.spyOn(aiService, 'classifyReport').mockResolvedValue({
        category: 'unrecognized_nonexistent_category',
        confidence: 0.1
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      // When category cannot be safely mapped, system falls back to safe manual review
      expect(triageResult.proposedNewIncidents).toBe(0);
    });

    test('7. Missing location data does not produce invented coordinates', async () => {
      const rep = await createTestReport({
        title: 'Street light flickering',
        category: 'streetlights',
        location: {
          address: 'Near Old Bus Stand',
          coordinates: { latitude: null, longitude: null },
          geo: { type: 'Point', coordinates: [0, 0] }
        }
      });

      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: []
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.proposedNewIncidents).toBe(1);

      const proposal = await ActionProposal.findOne({ actionType: 'create_incident' });
      expect(proposal).toBeTruthy();
      // Crucial domain safety rule: Missing location data must not produce invented coordinates
      expect(proposal.parameters.location.coordinates).toBeNull();
    });

    test('8. A report already linked to an incident is skipped', async () => {
      const rep = await createTestReport();
      await createTestIncident(rep); // Report is now linked to an incident

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.scanned).toBe(0); // Eligible query excludes linked reports
    });

    test('9. A report with an existing pending proposal is not duplicated', async () => {
      const rep = await createTestReport({ title: 'Overflowing dustbin in market' });

      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: []
      });

      // Run cycle once
      const firstRun = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(firstRun.proposedNewIncidents).toBe(1);

      // Run cycle again
      const secondRun = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(secondRun.proposedNewIncidents).toBe(0);
      expect(secondRun.skipped).toBe(1);

      const proposals = await ActionProposal.find({ actionType: 'create_incident' });
      expect(proposals).toHaveLength(1);
    });

    test('10. AI-service failure follows the safe fallback/retry policy', async () => {
      const rep = await createTestReport({ category: 'roads', title: 'Road divider damage' });

      // AI Service throws connection error (503)
      jest.spyOn(aiService, 'classifyReport').mockRejectedValue(new Error('AI Service 503 Service Unavailable'));
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: []
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.failed).toBe(0);
      // Fallback allowed because category was already a valid municipal category
      expect(triageResult.proposedNewIncidents).toBe(1);

      const proposal = await ActionProposal.findOne({ actionType: 'create_incident' });
      expect(proposal.parameters.classificationEvidence.fallbackUsed).toBe(true);
    });

    test('11. One failed record does not abort processing of the remaining batch', async () => {
      const rep1 = await createTestReport({ title: 'First report to process' });
      const rep2 = await createTestReport({ title: 'Second report to process' });

      // Force an unexpected error on rep1 to verify batch error isolation
      const origFindOne = ActionProposal.findOne;
      jest.spyOn(ActionProposal, 'findOne').mockImplementation(function (query) {
        if (query && JSON.stringify(query).includes(rep1._id.toString())) {
          return {
            lean: () => Promise.reject(new Error('Fatal database corruption on record inspection'))
          };
        }
        return origFindOne.apply(this, arguments);
      });

      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: []
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.scanned).toBe(2);
      expect(triageResult.failed).toBe(1);
      expect(triageResult.proposedNewIncidents).toBe(1); // rep2 was processed successfully
    });
  });

  // ============================================================================
  // Group 2: Proposal Execution & Safety Gateways
  // ============================================================================
  describe('2. Proposal Review, Execution Gateways & Safety Invariants', () => {
    test('12. An unapproved proposal cannot execute', async () => {
      const rep = await createTestReport();
      const proposal = await actionProposalService.proposeAction({
        actionType: 'create_incident',
        targetEntity: { entityType: 'report', entityId: rep._id },
        parameters: { reportId: rep._id, title: 'New Incident', category: 'roads' },
        reason: 'Autonomous triage test',
        origin: 'autonomous_agent'
      });

      const res = await request(app)
        .post(`/api/agent/actions/${proposal._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send();

      expect(res.status).toBe(400);
      expect(res.body.error || res.body.message).toMatch(/must be "approved"/i);

      // Verify incident was NOT created
      const incCount = await Incident.countDocuments();
      expect(incCount).toBe(0);
    });

    test('13. A rejected, expired, or already executed proposal cannot execute again', async () => {
      const rep = await createTestReport();
      const proposal = await actionProposalService.proposeAction({
        actionType: 'create_incident',
        targetEntity: { entityType: 'report', entityId: rep._id },
        parameters: { reportId: rep._id, title: 'New Incident', category: 'roads' },
        reason: 'Autonomous triage test',
        origin: 'autonomous_agent'
      });

      // Supervisor approves
      await request(app)
        .post(`/api/agent/actions/${proposal._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ decision: 'approved' });

      // First execution succeeds
      const exec1 = await request(app)
        .post(`/api/agent/actions/${proposal._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send();
      expect(exec1.status).toBe(200);

      // Second execution must fail (409 Conflict)
      const exec2 = await request(app)
        .post(`/api/agent/actions/${proposal._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send();
      expect(exec2.status).toBe(409);
    });

    test('14. Unauthorized roles cannot propose, review, or execute privileged actions', async () => {
      const rep = await createTestReport();

      // Citizen tries to trigger manual triage
      const triageRes = await request(app)
        .post('/api/agent/triage/run')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send();
      expect(triageRes.status).toBe(403);

      // Field worker tries to execute an action
      const execRes = await request(app)
        .post(`/api/agent/actions/${new mongoose.Types.ObjectId()}/execute`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send();
      expect(execRes.status).toBe(403);
    });

    test('15. Separation of duties remains enforced', async () => {
      const rep = await createTestReport();

      // Supervisor Sarah manually proposes an action
      const proposal = await actionProposalService.proposeAction({
        actionType: 'create_incident',
        targetEntity: { entityType: 'report', entityId: rep._id },
        parameters: { reportId: rep._id, title: 'Road repair', category: 'roads' },
        reason: 'Manual proposal by supervisor',
        user: supervisorUser,
        origin: 'manual'
      });

      // Supervisor Sarah tries to approve her own proposal
      const approveRes = await request(app)
        .post(`/api/agent/actions/${proposal._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ decision: 'approved' });
      expect(approveRes.status).toBe(403);
      expect(approveRes.body.error || approveRes.body.message).toMatch(/cannot approve their own/i);

      // Supervisor Sam (another supervisor) CAN approve it
      const approveRes2 = await request(app)
        .post(`/api/agent/actions/${proposal._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken2}`)
        .send({ decision: 'approved' });
      expect(approveRes2.status).toBe(200);
    });

    test('16. Department boundaries are respected for scoped authorities', async () => {
      // Authority user belongs to 'Roads & Infrastructure'
      const rep = await createTestReport({ category: 'water' }); // Water department

      const res = await request(app)
        .post('/api/agent/actions/propose')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          actionType: 'create_incident',
          targetEntity: { entityType: 'report', entityId: rep._id },
          parameters: { reportId: rep._id, category: 'water', assignedDepartment: 'Water Supply & Sewage' },
          reason: 'Attempting to propose across department boundaries'
        });

      // Fails closed because target report is not roads department
      expect([400, 403]).toContain(res.status);
    });

    test('17. Linking validates both source and target records at execution time', async () => {
      const rep1 = await createTestReport({ title: 'Old incident report' });
      const inc = await createTestIncident(rep1);

      const rep2 = await createTestReport({ title: 'Report to link' });

      const proposal = await actionProposalService.proposeAction({
        actionType: 'link_report',
        targetEntity: { entityType: 'report', entityId: rep2._id },
        parameters: { reportId: rep2._id, targetIncidentId: inc._id },
        reason: 'Duplicate linking proposal',
        origin: 'autonomous_agent'
      });

      await request(app)
        .post(`/api/agent/actions/${proposal._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ decision: 'approved' });

      // Before execution, simulate that the target incident was rejected/closed
      await Incident.updateOne({ _id: inc._id }, { $set: { status: 'rejected' } });

      const execRes = await request(app)
        .post(`/api/agent/actions/${proposal._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send();

      expect([400, 500]).toContain(execRes.status);
      expect(execRes.body.error || execRes.body.message).toMatch(/terminal state/i);

      // Proposal marked as failed
      const updatedProp = await ActionProposal.findById(proposal._id);
      expect(updatedProp.status).toBe('failed');
    });

    test('18. Concurrent execution cannot create duplicate incidents or links', async () => {
      const rep = await createTestReport({ title: 'Concurrent creation test' });

      const proposal = await actionProposalService.proposeAction({
        actionType: 'create_incident',
        targetEntity: { entityType: 'report', entityId: rep._id },
        parameters: { reportId: rep._id, title: 'New Incident', category: 'roads' },
        reason: 'Concurrent safety test',
        origin: 'autonomous_agent'
      });

      await request(app)
        .post(`/api/agent/actions/${proposal._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ decision: 'approved' });

      // Simulate simultaneous execution requests
      const [res1, res2] = await Promise.all([
        request(app).post(`/api/agent/actions/${proposal._id}/execute`).set('Authorization', `Bearer ${supervisorToken}`).send(),
        request(app).post(`/api/agent/actions/${proposal._id}/execute`).set('Authorization', `Bearer ${supervisorToken2}`).send()
      ]);

      const statuses = [res1.status, res2.status];
      expect(statuses).toContain(200);
      expect(statuses).toContain(409); // The loser receives 409 Conflict

      // Verify exactly one incident exists
      const incs = await Incident.find({ primaryReportId: rep._id });
      expect(incs).toHaveLength(1);
    });

    test('19. Execution records correct IncidentAudit events', async () => {
      const rep = await createTestReport({ title: 'Audit record verification' });

      const proposal = await actionProposalService.proposeAction({
        actionType: 'create_incident',
        targetEntity: { entityType: 'report', entityId: rep._id },
        parameters: { reportId: rep._id, title: 'Audit Test Incident', category: 'roads' },
        reason: 'Audit test reason',
        origin: 'autonomous_agent'
      });

      await request(app)
        .post(`/api/agent/actions/${proposal._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ decision: 'approved' });

      await request(app)
        .post(`/api/agent/actions/${proposal._id}/execute`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send();

      const audit = await IncidentAudit.findOne({ action: 'incident_created' });
      expect(audit).toBeTruthy();
      expect(audit.affectedReportId.toString()).toBe(rep._id.toString());
      expect(audit.actorRole).toBe('supervisor');
    });

    test('20. Existing Phase D action types continue to work', async () => {
      const rep = await createTestReport();
      const inc = await createTestIncident(rep);

      const prop = await actionProposalService.proposeAction({
        actionType: 'assign_worker',
        targetEntity: { entityType: 'incident', entityId: inc._id },
        parameters: { workerId: workerUser._id.toString() },
        reason: 'Dispatch worker to pothole location',
        user: supervisorUser,
        origin: 'manual'
      });

      expect(prop.actionType).toBe('assign_worker');
      expect(prop.status).toBe('pending_approval');
    });
  });

  // ============================================================================
  // Group 3: Scheduler and Remediation
  // ============================================================================
  describe('3. Scheduler, Remediation Rules & Concurrency', () => {
    test('21. Repeated cycles produce no duplicate proposals', async () => {
      const rep = await createTestReport({ title: 'Garbage accumulation' });

      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: []
      });

      await agentTriageService.runTriageCycle({ batchSize: 10 });
      await agentTriageService.runTriageCycle({ batchSize: 10 });
      await agentTriageService.runTriageCycle({ batchSize: 10 });

      const proposals = await ActionProposal.find({ actionType: 'create_incident' });
      expect(proposals).toHaveLength(1);
    });

    test('22. Concurrent cycles with distributed locking do not generate duplicate proposals', async () => {
      await createTestReport({ title: 'Concurrent cycle test report' });

      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: []
      });

      // Simulate 3 concurrent triage cycles firing at the exact same millisecond
      const results = await Promise.all([
        agentTriageService.runTriageCycle({ batchSize: 10 }),
        agentTriageService.runTriageCycle({ batchSize: 10 }),
        agentTriageService.runTriageCycle({ batchSize: 10 })
      ]);

      const completed = results.filter((r) => r.status === 'completed');
      const locked = results.filter((r) => r.status === 'locked');

      expect(completed.length).toBeGreaterThanOrEqual(1);
      expect(locked.length).toBeGreaterThanOrEqual(0);

      const proposals = await ActionProposal.find({ actionType: 'create_incident' });
      expect(proposals).toHaveLength(1);
    });

    test('23. Completed or cancelled work is never escalated as overdue', async () => {
      const rep = await createTestReport();
      const inc = await createTestIncident(rep);

      const now = new Date();
      const pastDue = new Date(now.getTime() - 48 * 60 * 60 * 1000); // 48 hours ago

      // Assignment marked work_completed
      await Assignment.create({
        assignmentReferenceId: 'ASG-2026-COMPLETED',
        incidentId: inc._id,
        department: 'Roads & Infrastructure',
        priority: 'medium',
        status: 'work_completed',
        instructions: 'Repair work orders instructions',
        dueDate: pastDue,
        completedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
        assignedWorkerId: workerUser._id,
        assignedBy: supervisorUser._id
      });

      const res = await followUpEngine.evaluateOverdueRemediationProposals({ overdueHours: 24 });
      expect(res.proposalsCreated).toBe(0);

      const proposals = await ActionProposal.find({ actionType: 'escalate_issue' });
      expect(proposals).toHaveLength(0);
    });

    test('24. Eligible overdue work creates at most one appropriate escalation proposal', async () => {
      const rep = await createTestReport();
      const inc = await createTestIncident(rep);

      const now = new Date();
      const pastDue = new Date(now.getTime() - 36 * 60 * 60 * 1000); // 36 hours ago

      // Active assignment past due by 36 hours
      const asg = await Assignment.create({
        assignmentReferenceId: 'ASG-2026-OVERDUE',
        incidentId: inc._id,
        department: 'Roads & Infrastructure',
        priority: 'medium',
        status: 'in_progress',
        instructions: 'Repair work orders instructions',
        dueDate: pastDue,
        assignedWorkerId: workerUser._id,
        assignedBy: supervisorUser._id
      });

      // Run remediation evaluator
      const res1 = await followUpEngine.evaluateOverdueRemediationProposals({ overdueHours: 24 });
      expect(res1.proposalsCreated).toBe(1);

      // Run again - must deduplicate
      const res2 = await followUpEngine.evaluateOverdueRemediationProposals({ overdueHours: 24 });
      expect(res2.proposalsCreated).toBe(0);

      const proposal = await ActionProposal.findOne({ actionType: 'escalate_issue' });
      expect(proposal).toBeTruthy();
      expect(proposal.origin).toBe('follow_up_remediation');
      expect(proposal.parameters.priority).toBe('high');
      expect(proposal.parameters.hoursOverdue).toBeGreaterThanOrEqual(24);
    });

    test('25. Missing worker availability does not fabricate reassignment', async () => {
      // System produces escalation proposal rather than inventing worker schedules
      const rep = await createTestReport();
      const inc = await createTestIncident(rep);

      const pastDue = new Date(Date.now() - 30 * 60 * 60 * 1000);
      await Assignment.create({
        assignmentReferenceId: 'ASG-2026-UNASSIGNED-OVERDUE',
        incidentId: inc._id,
        department: 'Roads & Infrastructure',
        priority: 'medium',
        status: 'assigned',
        instructions: 'Repair work orders instructions',
        dueDate: pastDue,
        assignedWorkerId: null, // No worker assigned
        assignedBy: supervisorUser._id
      });

      const res = await followUpEngine.evaluateOverdueRemediationProposals({ overdueHours: 24 });
      expect(res.proposalsCreated).toBe(1);

      const proposal = await ActionProposal.findOne({ actionType: 'escalate_issue' });
      expect(proposal.parameters.assignedWorkerId).toBeUndefined();
      expect(proposal.actionType).toBe('escalate_issue'); // Safe proposal-only escalation
    });

    test('26. A failed triage cycle in scheduler does not prevent existing follow-up notifications', async () => {
      // Force triage cycle to throw in scheduled reconciliation
      jest.spyOn(agentTriageService, 'runTriageCycle').mockRejectedValue(new Error('AI Engine cluster offline'));

      // Reconcile pass runs safely
      const reconciliation = await followUpEngine.reconcileAllRules();
      expect(reconciliation.triage.status).toBe('failed');
      expect(reconciliation.triage.error).toBe('AI Engine cluster offline');
      // Other rules finished successfully
      expect(reconciliation.overdue).toBeDefined();
      expect(reconciliation.processing).toBeDefined();
    });

    test('27. Scheduler initialization and shutdown remain safe', () => {
      const timer = followUpEngine.startFollowUpScheduler({ intervalMs: 10000 });
      expect(timer).toBeDefined();

      expect(() => {
        followUpEngine.stopFollowUpScheduler();
      }).not.toThrow();
    });

    test('28. The manual trigger enforces authentication, role authorization, and bounded execution', async () => {
      // Unauthenticated
      const unauth = await request(app).post('/api/agent/triage/run').send();
      expect(unauth.status).toBe(401);

      // Citizen (forbidden)
      const cit = await request(app).post('/api/agent/triage/run').set('Authorization', `Bearer ${citizenToken}`).send();
      expect(cit.status).toBe(403);

      // Field worker (forbidden)
      const wrk = await request(app).post('/api/agent/triage/run').set('Authorization', `Bearer ${workerToken}`).send();
      expect(wrk.status).toBe(403);

      // Supervisor (allowed)
      const sup = await request(app)
        .post('/api/agent/triage/run')
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ batchSize: 5 });
      expect(sup.status).toBe(200);
      expect(sup.body.data.scanned).toBeDefined();
    });

    test('29. Operational status endpoint returns health metrics and queue counts', async () => {
      await createTestReport({ title: 'Untriaged Report 1' });
      await createTestReport({ title: 'Untriaged Report 2' });

      const res = await request(app)
        .get('/api/agent/triage/status')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.untriagedReportsCount).toBe(2);
      expect(res.body.data.policyVersion).toBe('1.0.0');
      expect(res.body.data.thresholds.duplicateMinScore).toBe(0.75);
    });

    test('30. Ambiguous reports durably persist triage state as manual_review_required', async () => {
      const rep = await createTestReport({ title: 'Ambiguous water logging report', category: 'water' });

      // Mock candidates with ambiguous score (0.60)
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: [
          {
            candidate_id: rep._id.toString(),
            composite_score: 0.60,
            distance_meters: 50,
            reasons: ['moderate text similarity']
          }
        ]
      });

      const triageResult = await agentTriageService.triageSingleReport(rep);
      expect(triageResult.decision).toBe('AMBIGUOUS');
      expect(triageResult.status).toBe('ambiguous');

      const persistedReport = await Report.findById(rep._id);
      expect(persistedReport.aiMetadata?.triage?.status).toBe('manual_review_required');
      expect(persistedReport.aiMetadata?.triage?.decision).toBe('AMBIGUOUS');
      expect(persistedReport.aiMetadata?.triage?.score).toBe(0.60);
      expect(persistedReport.aiMetadata?.triage?.evaluatedAt).toBeInstanceOf(Date);
    });

    test('31. Manual review reports do not starve newly submitted reports in subsequent triage cycles', async () => {
      // 1. Create an ambiguous report that gets flagged for manual review
      const ambiguousRep = await createTestReport({ title: 'First ambiguous report', category: 'drainage' });
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValueOnce({
        success: true,
        ranked_candidates: [
          {
            candidate_id: ambiguousRep._id.toString(),
            composite_score: 0.65,
            distance_meters: 60,
            reasons: ['ambiguous similarity']
          }
        ]
      });

      await agentTriageService.runTriageCycle({ batchSize: 10 });

      // Verify ambiguous report is marked manual_review_required
      const recheckAmbiguous = await Report.findById(ambiguousRep._id);
      expect(recheckAmbiguous.aiMetadata?.triage?.status).toBe('manual_review_required');

      // 2. Create a newer clearly novel report
      const novelRep = await createTestReport({ title: 'Brand new distinct pothole on Main Road', category: 'roads' });
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: [] // no candidates -> novel incident
      });

      // 3. Run cycle again - it should scan the new report and NOT re-scan the ambiguous report
      const cycle2 = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(cycle2.scanned).toBe(1);
      expect(cycle2.proposedNewIncidents).toBe(1);

      const novelProposal = await ActionProposal.findOne({
        actionType: 'create_incident',
        'targetEntity.entityId': novelRep._id
      });
      expect(novelProposal).toBeTruthy();
    });

    test('32. Distributed lock release enforces instance ownership', async () => {
      const lockKey = 'test_ownership_lock';
      const instanceA = 'worker_node_A';
      const instanceB = 'worker_node_B';

      // Instance A acquires lock
      const acquiredA = await agentTriageService.acquireSchedulerLock(lockKey, 60000, instanceA);
      expect(acquiredA).toBe(instanceA);

      // Instance B attempts to release Instance A's lock -> MUST FAIL
      const releasedByB = await agentTriageService.releaseSchedulerLock(lockKey, instanceB);
      expect(releasedByB).toBe(false);

      // Verify lock is STILL active and owned by Instance A
      const isStillActive = await agentTriageService.isLockActive(lockKey, instanceA);
      expect(isStillActive).toBe(true);

      // Instance A releases its own lock -> MUST SUCCEED
      const releasedByA = await agentTriageService.releaseSchedulerLock(lockKey, instanceA);
      expect(releasedByA).toBe(true);

      // Lock is now cleared
      const isNowActive = await agentTriageService.isLockActive(lockKey, instanceA);
      expect(isNowActive).toBe(false);
    });

    test('33. Supervisor can approve autonomous proposals triggered during manual triage', async () => {
      const rep = await createTestReport({ title: 'Supervisor-triggered autonomous report', category: 'streetlights' });
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        ranked_candidates: []
      });

      // Supervisor Sarah triggers triage cycle
      const triageRes = await request(app)
        .post('/api/agent/triage/run')
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ batchSize: 5 });
      expect(triageRes.status).toBe(200);

      const proposal = await ActionProposal.findOne({
        actionType: 'create_incident',
        'targetEntity.entityId': rep._id
      });
      expect(proposal).toBeTruthy();
      expect(proposal.origin).toBe('autonomous_agent');
      expect(proposal.proposedBy).toBeNull(); // Agent-originated, not personal

      // Supervisor Sarah (same account that triggered) can approve the agent proposal
      const approveRes = await request(app)
        .post(`/api/agent/actions/${proposal._id}/review`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ decision: 'approved', notes: 'Autonomous proposal approved by operations supervisor' });

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('approved');
    });

    test('34. Operational endpoint returns manual review queue with department scope and privacy projection', async () => {
      // 1. Create a Roads report (matches supervisor Sarah's department)
      const roadsRep = await createTestReport({ title: 'Damaged pavement on Ring Road', category: 'roads' });
      await Report.updateOne(
        { _id: roadsRep._id },
        {
          $set: {
            'aiMetadata.triage': {
              status: 'manual_review_required',
              decision: 'AMBIGUOUS',
              reason: 'Distance too far for auto-link',
              score: 0.82,
              distanceMeters: 250,
              evaluatedAt: new Date()
            }
          }
        }
      );

      // 2. Create a Water report (belongs to Water department)
      const waterRep = await createTestReport({ title: 'Broken water valve leaking', category: 'water' });
      await Report.updateOne(
        { _id: waterRep._id },
        {
          $set: {
            'aiMetadata.triage': {
              status: 'manual_review_required',
              decision: 'LOW_CONFIDENCE',
              reason: 'Conflicting category evidence',
              score: 0.65,
              distanceMeters: 50,
              evaluatedAt: new Date()
            }
          }
        }
      );

      // 3. Roads Supervisor Sarah queries manual review queue
      const res = await request(app)
        .get('/api/agent/triage/manual-review')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.department).toBe('Roads & Infrastructure');

      // Must find the Roads report
      const foundRoads = res.body.data.reports.find((r) => r._id.toString() === roadsRep._id.toString());
      expect(foundRoads).toBeTruthy();
      expect(foundRoads.aiMetadata.triage.decision).toBe('AMBIGUOUS');

      // Invariant: Citizen personal data (userId) must NOT be exposed in the review response
      expect(foundRoads.userId).toBeUndefined();

      // Roads supervisor must NOT see the Water report
      const foundWater = res.body.data.reports.find((r) => r._id.toString() === waterRep._id.toString());
      expect(foundWater).toBeUndefined();

      // 4. Admin queries citywide review queue
      const adminRes = await request(app)
        .get('/api/agent/triage/manual-review')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(adminRes.status).toBe(200);
      expect(adminRes.body.data.department).toBe('All Departments');
      const adminRoads = adminRes.body.data.reports.find((r) => r._id.toString() === roadsRep._id.toString());
      const adminWater = adminRes.body.data.reports.find((r) => r._id.toString() === waterRep._id.toString());
      expect(adminRoads).toBeTruthy();
      expect(adminWater).toBeTruthy();
    });

    test('35. Cross-department access is strictly denied for supervisors and authorities', async () => {
      // Supervisor Sarah belongs to 'Roads & Infrastructure'
      // Attempts to pass client-supplied department override for 'Water Supply & Sewage'
      const res = await request(app)
        .get('/api/agent/triage/manual-review?department=Water%20Supply%20%26%20Sewage')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error || res.body.message).toMatch(/cannot access reports outside your assigned department/i);

      // Authority Roads Officer attempts cross-department access to 'Solid Waste Management'
      const authRes = await request(app)
        .get('/api/agent/triage/manual-review?department=Solid%20Waste%20Management')
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(authRes.status).toBe(403);
      expect(authRes.body.error || authRes.body.message).toMatch(/cannot access reports outside your assigned department/i);
    });

    test('36. Department-scoped operational roles require an assigned municipal department', async () => {
      // Create a supervisor with missing/null department
      await User.create({
        name: 'Unassigned Supervisor',
        email: 'unassigned.supervisor@civicsense.gov',
        password: 'Password123',
        role: 'supervisor',
        department: null
      });

      const loginRes = await request(app).post('/api/auth/login').send({
        email: 'unassigned.supervisor@civicsense.gov',
        password: 'Password123'
      });
      const unassignedToken = loginRes.body.data.token;

      const res = await request(app)
        .get('/api/agent/triage/manual-review')
        .set('Authorization', `Bearer ${unassignedToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error || res.body.message).toMatch(/require an assigned municipal department/i);
    });

    test('37. Unauthorized roles cannot access manual review queue', async () => {
      // Unauthenticated
      const unauthRes = await request(app)
        .get('/api/agent/triage/manual-review');
      expect(unauthRes.status).toBe(401);

      // Citizen
      const citRes = await request(app)
        .get('/api/agent/triage/manual-review')
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(citRes.status).toBe(403);

      // Field Worker
      const wrkRes = await request(app)
        .get('/api/agent/triage/manual-review')
        .set('Authorization', `Bearer ${workerToken}`);
      expect(wrkRes.status).toBe(403);
    });

    test('38. Pagination parameters are strictly validated', async () => {
      // Invalid page: 0
      const resPageZero = await request(app)
        .get('/api/agent/triage/manual-review?page=0')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resPageZero.status).toBe(400);
      expect(resPageZero.body.error || resPageZero.body.message).toMatch(/page must be a positive integer/i);

      // Invalid page: negative
      const resPageNeg = await request(app)
        .get('/api/agent/triage/manual-review?page=-3')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resPageNeg.status).toBe(400);

      // Invalid page: non-numeric
      const resPageStr = await request(app)
        .get('/api/agent/triage/manual-review?page=abc')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resPageStr.status).toBe(400);

      // Invalid limit: 0
      const resLimitZero = await request(app)
        .get('/api/agent/triage/manual-review?limit=0')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resLimitZero.status).toBe(400);
      expect(resLimitZero.body.error || resLimitZero.body.message).toMatch(/limit must be an integer between 1 and 100/i);

      // Invalid limit: exceeds 100
      const resLimitTooBig = await request(app)
        .get('/api/agent/triage/manual-review?limit=150')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resLimitTooBig.status).toBe(400);

      // Valid pagination parameters
      const resValid = await request(app)
        .get('/api/agent/triage/manual-review?page=1&limit=10')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resValid.status).toBe(200);
      expect(resValid.body.data.page).toBe(1);
      expect(resValid.body.data.limit).toBe(10);
    });

    test('39. A second report at the same location with active incident and qualifying similarity produces link_report and NO second incident', async () => {
      // 1. Existing incident INC-2026-0002 from earlier report
      const rep1 = await createTestReport({
        title: 'Broken water pipeline in street',
        category: 'water',
        location: {
          address: '7M2W+M75, Phagwara, Punjab 144411',
          coordinates: { latitude: 31.2240, longitude: 75.7708 },
          geo: { type: 'Point', coordinates: [75.7708, 31.2240] }
        }
      });
      const inc = await createTestIncident(rep1, {
        title: 'Broken water pipeline in street',
        category: 'water',
        assignedDepartment: 'Water Supply & Sewage'
      });

      // 2. Incoming report at exact same location and category
      const rep2 = await createTestReport({
        title: 'Broken water pipeline in street side',
        category: 'water',
        location: {
          address: '7M2W+M75, Phagwara, Punjab 144411',
          coordinates: { latitude: 31.2240, longitude: 75.7708 },
          geo: { type: 'Point', coordinates: [75.7708, 31.2240] }
        }
      });

      // 3. Candidate search returns qualifying duplicate score (0.88 >= 0.75, 5m <= 100m)
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'all-MiniLM-L6-v2',
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.88,
            distance_meters: 5.0,
            report: rep1,
            incident: inc,
            reasons: ['High semantic similarity', 'Exact geographic proximity']
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.scanned).toBe(1);
      expect(triageResult.proposedLinks).toBe(1);
      expect(triageResult.proposedNewIncidents).toBe(0);

      // Verify link_report proposal exists and targets inc
      const linkProposals = await ActionProposal.find({ actionType: 'link_report' });
      expect(linkProposals).toHaveLength(1);
      expect(linkProposals[0].targetEntity.entityId.toString()).toBe(rep2._id.toString());
      expect(linkProposals[0].parameters.targetIncidentId.toString()).toBe(inc._id.toString());
      expect(linkProposals[0].parameters.targetIncidentReferenceId).toBe(inc.referenceId);
      expect(linkProposals[0].parameters.targetIncidentTitle).toBe(inc.title);
      expect(linkProposals[0].parameters.reportReferenceId).toBe(rep2.referenceId);
      expect(linkProposals[0].parameters.reportTitle).toBe(rep2.title);
      expect(linkProposals[0].parameters.reportDescription).toBe(rep2.description);

      // Verify NO create_incident proposal was created
      const createProposals = await ActionProposal.find({ actionType: 'create_incident' });
      expect(createProposals).toHaveLength(0);
    });

    test('40. Deterministic Haversine distance is calculated when distance_meters is null in ranking', async () => {
      const rep1 = await createTestReport({
        title: 'Broken water pipeline in street',
        category: 'water',
        location: {
          address: '7M2W+M75, Phagwara, Punjab 144411',
          coordinates: { latitude: 31.2240, longitude: 75.7708 },
          geo: { type: 'Point', coordinates: [75.7708, 31.2240] }
        }
      });
      const inc = await createTestIncident(rep1, { category: 'water' });

      const rep2 = await createTestReport({
        title: 'Water pipe leak on road',
        category: 'water',
        location: {
          address: '7M2W+M75, Phagwara, Punjab 144411',
          coordinates: { latitude: 31.2240, longitude: 75.7708 },
          geo: { type: 'Point', coordinates: [75.7708, 31.2240] }
        }
      });

      // distance_meters is null in ranked candidate
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'all-MiniLM-L6-v2',
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.85,
            distance_meters: null,
            report: rep1,
            incident: inc
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.proposedLinks).toBe(1);
      expect(triageResult.proposedNewIncidents).toBe(0);

      const linkProp = await ActionProposal.findOne({ actionType: 'link_report' });
      expect(linkProp).toBeTruthy();
      expect(linkProp.parameters.distanceMeters).toBeCloseTo(0.0, 1);
    });

    test('41. AI similarity service offline/fallback mode with nearby active incident routes to manual review, preventing duplicate incident', async () => {
      const rep1 = await createTestReport({
        title: 'Broken water pipeline in street',
        category: 'water',
        location: {
          address: '7M2W+M75, Phagwara, Punjab 144411',
          coordinates: { latitude: 31.2240, longitude: 75.7708 },
          geo: { type: 'Point', coordinates: [75.7708, 31.2240] }
        }
      });
      const inc = await createTestIncident(rep1, { category: 'water', referenceId: 'INC-2026-0002' });

      const rep2 = await createTestReport({
        title: 'Broken water pipeline in street side',
        category: 'water',
        location: {
          address: '7M2W+M75, Phagwara, Punjab 144411',
          coordinates: { latitude: 31.2240, longitude: 75.7708 },
          geo: { type: 'Point', coordinates: [75.7708, 31.2240] }
        }
      });

      // Emulate aiService.buildOfflineFallbackRanking output (composite_score: 0.3, model: 'fallback-offline')
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'fallback-offline',
        total_candidates: 1,
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.3,
            tier: 'LOW_CONFIDENCE',
            distance_meters: null,
            report: rep1,
            incident: inc,
            reasons: ['AI Similarity microservice offline - fallback basic candidate listing']
          }
        ]
      });

      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.scanned).toBe(1);
      // Must NOT propose a new incident (preventing duplicate incident)
      expect(triageResult.proposedNewIncidents).toBe(0);
      expect(triageResult.proposedLinks).toBe(0);
      expect(triageResult.ambiguous).toBe(1);

      // Report state must be persisted as manual_review_required
      const updatedRep2 = await Report.findById(rep2._id);
      expect(updatedRep2.aiMetadata.triage.status).toBe('manual_review_required');
      expect(updatedRep2.aiMetadata.triage.decision).toBe('AMBIGUOUS');
      expect(updatedRep2.aiMetadata.triage.reason).toContain(inc.referenceId);
      expect(updatedRep2.aiMetadata.triage.reason).toContain('offline/degraded');

      // Verify no create_incident proposal was created
      const createProposals = await ActionProposal.find({ actionType: 'create_incident' });
      expect(createProposals).toHaveLength(0);
    });

    test('42. Real production similarity score (0.5995) within 100m routes to manual_review_required, produces 0 proposals, and appears in manual-review queue', async () => {
      // 1. Create primary report and incident
      const rep1 = await createTestReport({
        title: 'road problem near 34 block',
        category: 'roads',
        location: {
          address: '34 block, Sector 4',
          coordinates: { latitude: 31.251368, longitude: 75.700321 },
          geo: { type: 'Point', coordinates: [75.700321, 31.251368] }
        }
      });
      const inc = await createTestIncident(rep1, { category: 'roads', referenceId: 'INC-2026-0003' });

      // 2. Create new citizen report within 100m (same coordinates, roads category)
      const rep2 = await createTestReport({
        title: 'Large pothole near college gate',
        category: 'roads',
        location: {
          address: '34 block, Sector 4',
          coordinates: { latitude: 31.251368, longitude: 75.700321 },
          geo: { type: 'Point', coordinates: [75.700321, 31.251368] }
        }
      });

      // 3. Mock real candidate search returning production TF-IDF score (0.5995, 0.0m distance)
      jest.spyOn(incidentService, 'getCandidatesForReport').mockResolvedValue({
        success: true,
        model: 'tfidf-ngram-v1',
        total_candidates: 1,
        matched_candidates_count: 1,
        ranked_candidates: [
          {
            candidate_id: rep1._id.toString(),
            composite_score: 0.5995,
            tier: 'POSSIBLE_RELATIONSHIP',
            distance_meters: 0.0,
            report: rep1,
            incident: inc,
            reasons: [
              'Reports are located within 0m of each other.',
              'Problem descriptions exhibit moderate semantic similarity.',
              "Both complaints belong to the 'roads' category."
            ]
          }
        ]
      });

      // 4. Run autonomous triage cycle
      const triageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(triageResult.scanned).toBe(1);
      expect(triageResult.ambiguous).toBe(1);
      expect(triageResult.proposedLinks).toBe(0);
      expect(triageResult.proposedNewIncidents).toBe(0);

      // 5. Verify zero proposals generated in database
      const createProposals = await ActionProposal.find({ actionType: 'create_incident' });
      expect(createProposals).toHaveLength(0);
      const linkProposals = await ActionProposal.find({ actionType: 'link_report' });
      expect(linkProposals).toHaveLength(0);

      // 6. Verify report state is persisted in MongoDB
      const updatedRep2 = await Report.findById(rep2._id);
      expect(updatedRep2.aiMetadata.triage.status).toBe('manual_review_required');
      expect(updatedRep2.aiMetadata.triage.decision).toBe('AMBIGUOUS');
      expect(updatedRep2.aiMetadata.triage.score).toBe(0.5995);
      expect(updatedRep2.aiMetadata.triage.distanceMeters).toBe(0.0);
      expect(updatedRep2.aiMetadata.triage.actionType).toBeNull();
      expect(updatedRep2.aiMetadata.triage.proposalId).toBeNull();
      expect(updatedRep2.aiMetadata.triage.reason).toContain('[0.50 - 0.75)');

      // 7. Verify report appears in the manual review queue for Roads supervisor
      const queueRes = await request(app)
        .get('/api/agent/triage/manual-review')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(queueRes.status).toBe(200);
      expect(queueRes.body.success).toBe(true);
      const foundInQueue = queueRes.body.data.reports.find((r) => r._id.toString() === rep2._id.toString());
      expect(foundInQueue).toBeTruthy();
      expect(foundInQueue.aiMetadata.triage.decision).toBe('AMBIGUOUS');
      expect(foundInQueue.aiMetadata.triage.score).toBe(0.5995);

      // 8. Verify queue starvation protection on subsequent run (already manual_review_required -> excluded from scan)
      const secondTriageResult = await agentTriageService.runTriageCycle({ batchSize: 10 });
      expect(secondTriageResult.scanned).toBe(0);
    });
  });
});
