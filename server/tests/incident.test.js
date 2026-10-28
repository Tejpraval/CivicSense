const request = require('supertest');
const app = require('../src/app');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const Report = require('../src/models/Report');
const Incident = require('../src/models/Incident');
const IncidentAudit = require('../src/models/IncidentAudit');
const User = require('../src/models/User');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('Incident Backend Architecture API - /api/incidents', () => {
  let citizenToken, citizenUser;
  let authorityToken, authorityUser;
  let adminToken, adminUser;

  beforeEach(async () => {
    // Register Citizen
    const resCit = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Citizen Jane',
        email: 'citizen_jane@example.com',
        password: 'Password123'
      });
    citizenToken = resCit.body.data.token;
    citizenUser = resCit.body.data.user;

    // Create Authority User
    authorityUser = await User.create({
      name: 'Authority Officer',
      email: 'officer@example.com',
      password: 'Password123',
      role: 'authority',
      department: 'Roads & Infrastructure'
    });
    const resAuth = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'officer@example.com',
        password: 'Password123'
      });
    authorityToken = resAuth.body.data.token;

    // Create Admin User
    adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@example.com',
      password: 'Password123',
      role: 'admin'
    });
    const resAdm = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'admin@example.com',
        password: 'Password123'
      });
    adminToken = resAdm.body.data.token;
  });

  let testReportCounter = 1;

  // Helper to create a report directly
  const createTestReport = async (customFields = {}) => {
    const defaultData = {
      userId: citizenUser.id || citizenUser._id,
      referenceId: `REP-2026-${String(testReportCounter++).padStart(4, '0')}`,
      title: 'Massive Pothole on Main St',
      description: 'Dangerous pothole near the intersection of 5th Ave and Main St causing traffic slowdown.',
      category: 'roads',
      location: {
        address: '100 Main St, Springfield',
        coordinates: { latitude: 37.7749, longitude: -122.4194 },
        geo: {
          type: 'Point',
          coordinates: [-122.4194, 37.7749]
        }
      },
      status: 'submitted'
    };

    return await Report.create({ ...defaultData, ...customFields });
  };

  // =========================================================================
  // 1. RBAC & Authentication Invariants
  // =========================================================================
  describe('RBAC & Authentication Invariants', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/incidents');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('rejects citizen role requests with 403 Forbidden', async () => {
      const rep = await createTestReport();
      const res = await request(app)
        .get(`/api/incidents/candidates/${rep._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('is not authorized');
    });

    it('allows authority and admin access to incident endpoints', async () => {
      const resAuth = await request(app)
        .get('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`);
      expect(resAuth.status).toBe(200);

      const resAdmin = await request(app)
        .get('/api/incidents')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resAdmin.status).toBe(200);
    });
  });

  // =========================================================================
  // 2. Concurrency-Safe Reference ID & Atomic Incident Creation
  // =========================================================================
  describe('Atomic Incident Creation (POST /api/incidents)', () => {
    it('creates an incident, links primary report, and logs audit event atomically', async () => {
      const report = await createTestReport();

      const res = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          primaryReportId: report._id.toString(),
          title: 'Confirmed Main St Road Hazard',
          priority: 'high',
          assignedDepartment: 'Road Maintenance'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.referenceId).toMatch(/^INC-2026-\d{4}$/);
      expect(res.body.data.status).toBe('open');
      expect(res.body.data.priority).toBe('high');
      expect(res.body.data.primaryReportId.toString()).toBe(report._id.toString());
      expect(res.body.data.reportIds).toHaveLength(1);
      expect(res.body.data.reportCount).toBe(1);

      // Verify Report was updated with incidentId
      const updatedReport = await Report.findById(report._id);
      expect(updatedReport.incidentId.toString()).toBe(res.body.data._id.toString());

      // Verify Audit record was logged
      const audits = await IncidentAudit.find({ incidentId: res.body.data._id });
      expect(audits).toHaveLength(1);
      expect(audits[0].action).toBe('incident_created');
      expect(audits[0].actorRole).toBe('authority');
      expect(audits[0].affectedReportId.toString()).toBe(report._id.toString());
    });

    it('rejects incident creation if primary report is already linked to an incident with 409 Conflict', async () => {
      const report = await createTestReport();

      // First creation
      await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          primaryReportId: report._id.toString()
        });

      // Second creation attempt on same report
      const resDuplicate = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          primaryReportId: report._id.toString()
        });

      expect(resDuplicate.status).toBe(409);
      expect(resDuplicate.body.success).toBe(false);
      expect(resDuplicate.body.error).toContain('already linked');
    });

    it('generates sequential reference IDs monotonically', async () => {
      const rep1 = await createTestReport();
      const rep2 = await createTestReport();

      const res1 = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      const res2 = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep2._id.toString() });

      const id1 = res1.body.data.referenceId;
      const id2 = res2.body.data.referenceId;

      const num1 = parseInt(id1.split('-')[2], 10);
      const num2 = parseInt(id2.split('-')[2], 10);
      expect(num2).toBe(num1 + 1);
    });
  });

  // =========================================================================
  // 3. Candidate Retrieval & Relaxed Category Pre-Filter
  // =========================================================================
  describe('Candidate Retrieval (GET /api/incidents/candidates/:reportId)', () => {
    it('retrieves nearby candidate reports within 200m radius', async () => {
      // Target report at Springfield Main St
      const target = await createTestReport({
        location: {
          address: '100 Main St',
          coordinates: { latitude: 37.7749, longitude: -122.4194 },
          geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
        }
      });

      // Nearby candidate (~50m away)
      const nearby = await createTestReport({
        title: 'Deep crater on Main street',
        description: 'Cars are swerving to avoid big hole in road.',
        category: 'roads',
        location: {
          address: '110 Main St',
          coordinates: { latitude: 37.7751, longitude: -122.4192 },
          geo: { type: 'Point', coordinates: [-122.4192, 37.7751] }
        }
      });

      // Distant report (5km away)
      await createTestReport({
        title: 'Broken streetlight across town',
        category: 'streetlights',
        location: {
          address: '5000 Far Away Blvd',
          coordinates: { latitude: 37.8200, longitude: -122.3800 },
          geo: { type: 'Point', coordinates: [-122.3800, 37.8200] }
        }
      });

      const res = await request(app)
        .get(`/api/incidents/candidates/${target._id}`)
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_candidates).toBe(1);
      expect(res.body.data.ranked_candidates[0].candidate_id).toBe(nearby._id.toString());
    });

    it('does NOT hard-filter out candidates with different citizen-assigned category (relaxed pre-filter)', async () => {
      const target = await createTestReport({
        category: 'drainage',
        title: 'Water overflowing from blocked drain',
        description: 'Street flooded due to blocked gutter.',
        location: {
          address: '200 Elm St',
          coordinates: { latitude: 37.7749, longitude: -122.4194 },
          geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
        }
      });

      // Neighboring complaint categorized by citizen as 'water' or 'roads' (~40m away)
      const relatedDiffCat = await createTestReport({
        category: 'water',
        title: 'Road flooded with standing water',
        description: 'Large pool of standing water on Elm St.',
        location: {
          address: '204 Elm St',
          coordinates: { latitude: 37.7750, longitude: -122.4193 },
          geo: { type: 'Point', coordinates: [-122.4193, 37.7750] }
        }
      });

      const res = await request(app)
        .get(`/api/incidents/candidates/${target._id}`)
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.total_candidates).toBe(1);
      expect(res.body.data.ranked_candidates[0].candidate_id).toBe(relatedDiffCat._id.toString());
    });

    it('gracefully handles target reports with missing or null coordinates', async () => {
      const targetNoGps = await createTestReport({
        location: {
          address: 'Unknown spot, no GPS',
          coordinates: { latitude: null, longitude: null },
          geo: { type: 'Point', coordinates: [0, 0] }
        }
      });

      const res = await request(app)
        .get(`/api/incidents/candidates/${targetNoGps._id}`)
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.has_valid_coordinates).toBe(false);
    });

    it('remains usable and returns fallback metadata when upstream similarity service returns HTTP 502', async () => {
      const target = await createTestReport({
        location: {
          address: '100 Main St',
          coordinates: { latitude: 37.7749, longitude: -122.4194 },
          geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
        }
      });

      const nearby = await createTestReport({
        title: 'Deep crater on Main street',
        description: 'Road damage near intersection',
        category: 'roads',
        location: {
          address: '105 Main St',
          coordinates: { latitude: 37.7750, longitude: -122.4193 },
          geo: { type: 'Point', coordinates: [-122.4193, 37.7750] }
        }
      });

      const originalFetch = global.fetch;
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        json: async () => {
          throw new Error('Not JSON (Render 502 HTML)');
        }
      });

      try {
        const res = await request(app)
          .get(`/api/incidents/candidates/${target._id}`)
          .set('Authorization', `Bearer ${authorityToken}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.model).toBe('fallback-offline');
        expect(res.body.data.total_candidates).toBe(1);
        expect(res.body.data.ranked_candidates).toHaveLength(1);

        const candidate = res.body.data.ranked_candidates[0];
        expect(candidate.candidate_id).toBe(nearby._id.toString());
        expect(candidate.tier).toBe('LOW_CONFIDENCE');
        expect(candidate.reasons[0]).toContain('offline');
        expect(candidate.report).toBeDefined();
        expect(candidate.report.title).toBe('Deep crater on Main street');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  // =========================================================================
  // 4. Report Linking & Unlinking
  // =========================================================================
  describe('Report Linking & Unlinking API', () => {
    it('links a secondary report to an incident atomically and logs audit event', async () => {
      const rep1 = await createTestReport();
      const rep2 = await createTestReport({ title: 'Second report of same pothole' });

      // Create incident with rep1
      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      const incidentId = incRes.body.data._id;

      // Link rep2
      const linkRes = await request(app)
        .post(`/api/incidents/${incidentId}/link`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          reportId: rep2._id.toString(),
          reason: 'Verified duplicate complaint from adjacent resident'
        });

      expect(linkRes.status).toBe(200);
      expect(linkRes.body.success).toBe(true);
      expect(linkRes.body.data.reportIds).toHaveLength(2);

      // Verify rep2 has incidentId set
      const updatedRep2 = await Report.findById(rep2._id);
      expect(updatedRep2.incidentId.toString()).toBe(incidentId);

      // Verify audit trail contains report_linked
      const audits = await IncidentAudit.find({ incidentId, action: 'report_linked' });
      expect(audits).toHaveLength(1);
      expect(audits[0].affectedReportId.toString()).toBe(rep2._id.toString());
      expect(audits[0].reason).toContain('Verified duplicate');
    });

    it('rejects linking a report already linked to another incident with 409 Conflict', async () => {
      const rep1 = await createTestReport();
      const rep2 = await createTestReport();

      // Inc1 has rep1
      const inc1 = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      // Inc2 has rep2
      const inc2 = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep2._id.toString() });

      // Try to link rep2 into Inc1
      const linkRes = await request(app)
        .post(`/api/incidents/${inc1.body.data._id}/link`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ reportId: rep2._id.toString() });

      expect(linkRes.status).toBe(409);
      expect(linkRes.body.success).toBe(false);
      expect(linkRes.body.error).toContain('already linked to another incident');
    });

    it('unlinks a report from a multi-report incident and clears Report.incidentId', async () => {
      const rep1 = await createTestReport();
      const rep2 = await createTestReport();

      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      const incidentId = incRes.body.data._id;

      await request(app)
        .post(`/api/incidents/${incidentId}/link`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ reportId: rep2._id.toString() });

      // Unlink rep2
      const unlinkRes = await request(app)
        .post(`/api/incidents/${incidentId}/unlink`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          reportId: rep2._id.toString(),
          reason: 'Mistakenly linked report'
        });

      expect(unlinkRes.status).toBe(200);
      expect(unlinkRes.body.success).toBe(true);
      expect(unlinkRes.body.data.reportIds).toHaveLength(1);
      expect(unlinkRes.body.data.reportIds[0].toString()).toBe(rep1._id.toString());

      // Verify rep2 incidentId is cleared
      const updatedRep2 = await Report.findById(rep2._id);
      expect(updatedRep2.incidentId).toBeNull();

      // Verify audit record
      const audits = await IncidentAudit.find({ incidentId, action: 'report_unlinked' });
      expect(audits).toHaveLength(1);
      expect(audits[0].affectedReportId.toString()).toBe(rep2._id.toString());
    });

    it('promotes secondary report to primaryReportId if primary report is unlinked', async () => {
      const rep1 = await createTestReport();
      const rep2 = await createTestReport();

      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      const incidentId = incRes.body.data._id;

      await request(app)
        .post(`/api/incidents/${incidentId}/link`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ reportId: rep2._id.toString() });

      // Unlink rep1 (the primary report)
      const unlinkRes = await request(app)
        .post(`/api/incidents/${incidentId}/unlink`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ reportId: rep1._id.toString() });

      expect(unlinkRes.status).toBe(200);
      expect(unlinkRes.body.data.primaryReportId.toString()).toBe(rep2._id.toString());
    });

    it('rejects unlinking the only remaining report on an incident with 400 Bad Request', async () => {
      const rep1 = await createTestReport();
      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      const incidentId = incRes.body.data._id;

      const unlinkRes = await request(app)
        .post(`/api/incidents/${incidentId}/unlink`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ reportId: rep1._id.toString() });

      expect(unlinkRes.status).toBe(400);
      expect(unlinkRes.body.error).toContain('only remaining report');
    });
  });

  // =========================================================================
  // 5. Incident Rejection & Lifecycle Independence Invariant
  // =========================================================================
  describe('Incident Lifecycle & Invariant Independence', () => {
    it('rejecting an incident NEVER mutates Report status, category, or incidentId', async () => {
      const rep1 = await createTestReport({ status: 'submitted', category: 'roads' });
      const rep2 = await createTestReport({ status: 'submitted', category: 'roads' });

      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      const incidentId = incRes.body.data._id;

      await request(app)
        .post(`/api/incidents/${incidentId}/link`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ reportId: rep2._id.toString() });

      // Authority rejects the incident
      const rejectRes = await request(app)
        .patch(`/api/incidents/${incidentId}/status`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          status: 'rejected',
          reason: 'Duplicate of state-managed highway project, municipality does not handle'
        });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('rejected');
      expect(rejectRes.body.data.rejectedAt).toBeTruthy();

      // CRITICAL INVARIANT: Verify linked reports were NOT changed
      const verifiedRep1 = await Report.findById(rep1._id);
      const verifiedRep2 = await Report.findById(rep2._id);

      expect(verifiedRep1.status).toBe('submitted');
      expect(verifiedRep1.category).toBe('roads');
      expect(verifiedRep1.incidentId.toString()).toBe(incidentId);

      expect(verifiedRep2.status).toBe('submitted');
      expect(verifiedRep2.category).toBe('roads');
      expect(verifiedRep2.incidentId.toString()).toBe(incidentId);

      // Verify audit record exists for incident rejection
      const audits = await IncidentAudit.find({ incidentId, action: 'incident_rejected' });
      expect(audits).toHaveLength(1);
    });

    it('resolving an incident updates incident resolvedAt timestamp without mutating linked reports', async () => {
      const rep1 = await createTestReport();
      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep1._id.toString() });

      const incidentId = incRes.body.data._id;

      const resolveRes = await request(app)
        .patch(`/api/incidents/${incidentId}/status`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          status: 'resolved',
          reason: 'Pothole asphalt repair completed by crew'
        });

      expect(resolveRes.status).toBe(200);
      expect(resolveRes.body.data.status).toBe('resolved');
      expect(resolveRes.body.data.resolvedAt).toBeTruthy();

      const rep = await Report.findById(rep1._id);
      expect(rep.status).toBe('submitted'); // Report untouched
    });

    it('updates incident priority and logs audit event', async () => {
      const rep = await createTestReport();
      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ primaryReportId: rep._id.toString() });

      const incidentId = incRes.body.data._id;

      const prioRes = await request(app)
        .patch(`/api/incidents/${incidentId}/priority`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          priority: 'critical',
          reason: 'Multiple vehicle tire blowouts reported'
        });

      expect(prioRes.status).toBe(200);
      expect(prioRes.body.data.priority).toBe('critical');

      const audit = await IncidentAudit.findOne({ incidentId, action: 'priority_changed' });
      expect(audit).toBeTruthy();
      expect(audit.afterState.priority).toBe('critical');
    });
  });

  // =========================================================================
  // 6. Incident Details & Audit Trail Retrieval
  // =========================================================================
  describe('Incident Query & Detail Retrieval', () => {
    it('retrieves incident details with populated reports and complete audit trail', async () => {
      const rep = await createTestReport();
      const incRes = await request(app)
        .post('/api/incidents')
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({
          primaryReportId: rep._id.toString(),
          title: 'Deep Sinkhole'
        });

      const incidentId = incRes.body.data._id;

      await request(app)
        .patch(`/api/incidents/${incidentId}/priority`)
        .set('Authorization', `Bearer ${authorityToken}`)
        .send({ priority: 'high' });

      const getRes = await request(app)
        .get(`/api/incidents/${incidentId}`)
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(getRes.status).toBe(200);
      expect(getRes.body.success).toBe(true);
      expect(getRes.body.data.title).toBe('Deep Sinkhole');
      expect(getRes.body.data.reportIds).toHaveLength(1);
      expect(getRes.body.auditTrail).toHaveLength(2); // incident_created + priority_changed
      expect(getRes.body.auditTrail[0].action).toBe('priority_changed');
      expect(getRes.body.auditTrail[1].action).toBe('incident_created');
    });
  });

  // =========================================================================
  // 7. Geospatial Index Architecture Invariants
  // =========================================================================
  describe('Geospatial Index Architecture Invariants', () => {
    it('verifies 2dsphere index on location.geo in Report and Incident schemas', () => {
      const reportIndexes = Report.schema.indexes();
      const incidentIndexes = Incident.schema.indexes();

      const hasReport2dSphere = reportIndexes.some(
        ([idx]) => idx['location.geo'] === '2dsphere'
      );
      const hasIncident2dSphere = incidentIndexes.some(
        ([idx]) => idx['location.geo'] === '2dsphere'
      );

      expect(hasReport2dSphere).toBe(true);
      expect(hasIncident2dSphere).toBe(true);

      // Verify location.coordinates does NOT have a 2dsphere index (only location.geo is GeoJSON Point)
      const hasReportCoords2dSphere = reportIndexes.some(
        ([idx]) => idx['location.coordinates'] === '2dsphere'
      );
      expect(hasReportCoords2dSphere).toBe(false);
    });
  });
});
