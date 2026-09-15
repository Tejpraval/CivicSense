const request = require('supertest');
const app = require('../src/app');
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

describe('Report Lifecycle API - /api/reports', () => {
  let citizenToken, citizen2Token, authorityToken;
  let citizenUser, citizen2User;

  beforeEach(async () => {
    // Register Citizen 1
    const res1 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Citizen One',
        email: 'citizen1@example.com',
        password: 'Password123'
      });
    citizenToken = res1.body.data.token;
    citizenUser = res1.body.data.user;

    // Register Citizen 2
    const res2 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Citizen Two',
        email: 'citizen2@example.com',
        password: 'Password123'
      });
    citizen2Token = res2.body.data.token;
    citizen2User = res2.body.data.user;

    // Register Authority Officer
    const res3 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Authority Officer',
        email: 'officer@authority.gov',
        password: 'Password123',
        role: 'authority'
      });
    authorityToken = res3.body.data.token;
  });

  describe('POST /api/reports', () => {
    it('should create a civic report successfully for authenticated user', async () => {
      const reportPayload = {
        title: 'Large Pothole on Main Street',
        description: 'Dangerous pothole near the bus stop causing traffic slowdown and potential vehicle damage.',
        category: 'roads',
        location: {
          address: '123 Main Street, Sector 4',
          coordinates: {
            latitude: 12.9716,
            longitude: 77.5946
          }
        }
      };

      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send(reportPayload);

      expect(res.statusCode).toEqual(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report).toHaveProperty('_id');
      expect(res.body.data.report.title).toEqual(reportPayload.title);
      expect(res.body.data.report.category).toEqual('roads');
      expect(res.body.data.report.status).toEqual('submitted');
      expect(res.body.data.report.referenceId).toMatch(/^CS-\d{8}-[A-Z0-9]{4}$/);
      expect(res.body.data.report.userId.toString()).toEqual(citizenUser._id.toString());
    });

    it('should reject report creation when mandatory fields are missing', async () => {
      const invalidPayload = {
        title: '',
        description: 'Short',
        category: 'invalid_category',
        location: null
      };

      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send(invalidPayload);

      expect(res.statusCode).toEqual(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toEqual('Validation Error');
    });

    it('should reject unauthenticated report creation requests', async () => {
      const reportPayload = {
        title: 'Garbage Dump Overflow',
        description: 'Garbage accumulation near community park.',
        category: 'garbage',
        location: { address: 'Park Avenue' }
      };

      const res = await request(app)
        .post('/api/reports')
        .send(reportPayload);

      expect(res.statusCode).toEqual(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/not authorized/i);
    });
  });

  describe('GET /api/reports', () => {
    it('should list only reports belonging to the authenticated citizen', async () => {
      // Citizen 1 creates a report
      await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          title: 'Citizen 1 Water Leak',
          description: 'Water leaking from main pipe',
          category: 'water',
          location: { address: 'Block A' }
        });

      // Citizen 2 creates a report
      await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizen2Token}`)
        .send({
          title: 'Citizen 2 Broken Streetlight',
          description: 'Streetlight not working at night',
          category: 'streetlights',
          location: { address: 'Block B' }
        });

      // Citizen 1 fetches reports
      const res = await request(app)
        .get('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toEqual(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toEqual(1);
      expect(res.body.data.reports[0].title).toEqual('Citizen 1 Water Leak');
    });

    it('should allow authority officer to view all citizen reports', async () => {
      // Citizen 1 creates a report
      await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          title: 'Report 1',
          description: 'Desc 1',
          category: 'drainage',
          location: { address: 'Loc 1' }
        });

      // Citizen 2 creates a report
      await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizen2Token}`)
        .send({
          title: 'Report 2',
          description: 'Desc 2',
          category: 'garbage',
          location: { address: 'Loc 2' }
        });

      // Authority fetches reports
      const res = await request(app)
        .get('/api/reports')
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.statusCode).toEqual(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toEqual(2);
    });
  });

  describe('GET /api/reports/:id', () => {
    let report1Id;

    beforeEach(async () => {
      const createRes = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          title: 'Citizen 1 Footpath Damage',
          description: 'Tiles broken on footpath.',
          category: 'footpaths',
          location: { address: 'Main Road Footpath' }
        });
      report1Id = createRes.body.data.report._id;
    });

    it('should allow report owner to retrieve report details', async () => {
      const res = await request(app)
        .get(`/api/reports/${report1Id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toEqual(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report._id).toEqual(report1Id);
      expect(res.body.data.report.title).toEqual('Citizen 1 Footpath Damage');
    });

    it('should deny access when a citizen attempts to access another citizen report (Ownership Check)', async () => {
      const res = await request(app)
        .get(`/api/reports/${report1Id}`)
        .set('Authorization', `Bearer ${citizen2Token}`);

      expect(res.statusCode).toEqual(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/access denied/i);
    });

    it('should allow authority officer to access any citizen report details', async () => {
      const res = await request(app)
        .get(`/api/reports/${report1Id}`)
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.statusCode).toEqual(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report._id).toEqual(report1Id);
    });

    it('should return 404 for non-existent report ID', async () => {
      const nonExistentId = '60d5ecb8b5c9c22b8c8e4111';
      const res = await request(app)
        .get(`/api/reports/${nonExistentId}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toEqual(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/report not found/i);
    });
  });
});
