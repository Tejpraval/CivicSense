const request = require('supertest');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const app = require('../src/app');
const Report = require('../src/models/Report');
const User = require('../src/models/User');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const { PRIVATE_UPLOAD_DIR, UPLOAD_DIR } = require('../src/middleware/upload');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
  for (const dir of [UPLOAD_DIR, PRIVATE_UPLOAD_DIR]) {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        if (file.startsWith('evidence-') || file.startsWith('test-')) {
          try {
            fs.unlinkSync(path.join(dir, file));
          } catch (e) {}
        }
      }
    }
  }
});

describe('Milestone 4.8B - Secure Image Pipeline & Authenticated Serving', () => {
  let citizenToken, citizenUser;
  let unauthorizedCitizenToken, unauthorizedUser;
  let authorityToken;

  beforeEach(async () => {
    // 1. Register Report Owner (Citizen 1)
    const res1 = await request(app).post('/api/auth/register').send({
      name: 'Owner Citizen',
      email: 'owner@example.com',
      password: 'Password123'
    });
    citizenToken = res1.body.data.token;
    citizenUser = res1.body.data.user;

    // 2. Register Cross-Citizen (Citizen 2)
    const res2 = await request(app).post('/api/auth/register').send({
      name: 'Other Citizen',
      email: 'other@example.com',
      password: 'Password123'
    });
    unauthorizedCitizenToken = res2.body.data.token;
    unauthorizedUser = res2.body.data.user;

    // 3. Provision Authority Officer
    await User.create({
      name: 'Municipal Officer',
      email: 'officer@city.gov',
      password: 'Password123',
      role: 'authority'
    });
    const res3 = await request(app).post('/api/auth/login').send({
      email: 'officer@city.gov',
      password: 'Password123'
    });
    authorityToken = res3.body.data.token;
  });

  describe('Upload Pipeline: Magic Bytes, EXIF Stripping, Dimensions & WebP Sanitization', () => {
    it('should accept valid JPEG, convert to safe WebP, strip EXIF, and save ONLY to private storage', async () => {
      // Create a test image with EXIF metadata
      const rawImage = await sharp({
        create: { width: 100, height: 100, channels: 3, background: { r: 200, g: 100, b: 50 } }
      })
        .withMetadata({
          exif: {
            IFD0: {
              Make: 'CivicCamera',
              Model: 'ModelX',
              Software: 'CivicSenseTest'
            }
          }
        })
        .jpeg()
        .toBuffer();

      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .field('title', 'Pothole with EXIF')
        .field('description', 'Test report with EXIF metadata')
        .field('category', 'roads')
        .field('location', JSON.stringify({ address: '100 Road Ave' }))
        .attach('images', rawImage, { filename: 'photo_with_exif.jpg', contentType: 'image/jpeg' });

      expect(res.statusCode).toBe(201);
      const report = res.body.data.report;
      expect(report.images).toHaveLength(1);

      const imageUrl = report.images[0].url;
      expect(imageUrl).toMatch(/^\/api\/reports\/[a-f0-9]{24}\/images\/evidence-[a-f0-9-]+\.webp$/);
      expect(report.images[0].mimeType).toBe('image/webp');

      const savedFilename = path.basename(imageUrl);
      const savedPath = path.join(PRIVATE_UPLOAD_DIR, savedFilename);
      expect(fs.existsSync(savedPath)).toBe(true);

      // Verify file is indeed WebP and EXIF has been stripped
      const metadata = await sharp(savedPath).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.exif).toBeUndefined();

      // Verify no base64 string is persisted in MongoDB
      const dbReport = await Report.findById(report._id).lean();
      expect(JSON.stringify(dbReport)).not.toContain('data:image');
      expect(JSON.stringify(dbReport)).not.toContain('base64');
    });

    it('should reject file disguised as image with invalid magic bytes (binary spoofing)', async () => {
      // Fake file: text content pretending to be JPEG
      const spoofedBuffer = Buffer.from('GIF89a Fake text file attempting to pretend to be an image');

      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .field('title', 'Spoofed Image Report')
        .field('description', 'Attempting upload of spoofed file')
        .field('category', 'garbage')
        .field('location', JSON.stringify({ address: '200 Spoof Rd' }))
        .attach('images', spoofedBuffer, { filename: 'malicious.jpg', contentType: 'image/jpeg' });

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('File Upload Error');
      expect(res.body.details[0]).toMatch(/Binary signature does not match JPEG, PNG, or WebP/i);
    });

    it('should reject image exceeding 4096px maximum dimensions', async () => {
      // Create a 4097px wide valid JPEG
      const oversizedImage = await sharp({
        create: { width: 4097, height: 10, channels: 3, background: { r: 10, g: 10, b: 10 } }
      })
        .jpeg()
        .toBuffer();

      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .field('title', 'Oversized Image Report')
        .field('description', 'Attempting upload of 4097px image')
        .field('category', 'roads')
        .field('location', JSON.stringify({ address: '300 Big Image Way' }))
        .attach('images', oversizedImage, { filename: 'huge.jpg', contentType: 'image/jpeg' });

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.details[0]).toMatch(/exceed maximum allowed 4096px limit/i);
    });
  });

  describe('Authenticated Image Serving & RBAC Authorization', () => {
    let reportId, imageFilename;

    beforeEach(async () => {
      // Create a valid report with an image
      const imageBuffer = await sharp({
        create: { width: 50, height: 50, channels: 3, background: { r: 0, g: 128, b: 255 } }
      })
        .jpeg()
        .toBuffer();

      const createRes = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .field('title', 'Report for Image Serving Test')
        .field('description', 'Testing authenticated endpoint')
        .field('category', 'water')
        .field('location', JSON.stringify({ address: '400 Water St' }))
        .attach('images', imageBuffer, { filename: 'clean_water.jpg', contentType: 'image/jpeg' });

      reportId = createRes.body.data.report._id;
      imageFilename = path.basename(createRes.body.data.report.images[0].url);
    });

    it('should allow report owner to fetch image with correct security headers', async () => {
      const res = await request(app)
        .get(`/api/reports/${reportId}/images/${imageFilename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/webp/);
      expect(res.headers['cache-control']).toBe('private, max-age=86400, no-transform');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.body).toBeInstanceOf(Buffer);
    });

    it('should allow authorized municipal officer to fetch citizen report image', async () => {
      const res = await request(app)
        .get(`/api/reports/${reportId}/images/${imageFilename}`)
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/webp/);
    });

    it('should reject unauthenticated request with 401', async () => {
      const res = await request(app).get(`/api/reports/${reportId}/images/${imageFilename}`);

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should deny access to unauthorized citizen (different user) with 403', async () => {
      const res = await request(app)
        .get(`/api/reports/${reportId}/images/${imageFilename}`)
        .set('Authorization', `Bearer ${unauthorizedCitizenToken}`);

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Access denied/i);
    });

    it('should return 404 if filename does not belong to the specified report', async () => {
      const foreignFilename = 'evidence-00000000-0000-0000-0000-000000000000.webp';
      const res = await request(app)
        .get(`/api/reports/${reportId}/images/${foreignFilename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Image not associated with this report/i);
    });

    it('should block directory traversal attacks', async () => {
      // Attempt traversal with ..
      const traversalAttempts = [
        '..%2F..%2F..%2Fetc%2Fpasswd',
        '..\\..\\..\\windows\\win.ini',
        '../../../package.json'
      ];

      for (const traversal of traversalAttempts) {
        const res = await request(app)
          .get(`/api/reports/${reportId}/images/${traversal}`)
          .set('Authorization', `Bearer ${citizenToken}`);

        expect([400, 404]).toContain(res.statusCode);
      }
    });

    it('should confirm unauthenticated access to /uploads/reports returns 401 instead of public exposure', async () => {
      const res = await request(app).get(`/uploads/reports/${imageFilename}`);

      expect(res.statusCode).toBe(401);
    });
  });

  describe('Legacy Phase 3 Image Compatibility & Security', () => {
    let legacyReportId, legacyFilename, legacyFilePath;

    beforeEach(async () => {
      legacyFilename = 'evidence-legacy-test.jpg';
      legacyFilePath = path.join(UPLOAD_DIR, legacyFilename);

      // Create a test file in legacy uploads directory
      const testBuffer = await sharp({
        create: { width: 40, height: 40, channels: 3, background: { r: 100, g: 150, b: 200 } }
      })
        .jpeg()
        .toBuffer();

      if (!fs.existsSync(UPLOAD_DIR)) {
        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      }
      fs.writeFileSync(legacyFilePath, testBuffer);

      // Create a legacy report in database
      const legacyReport = await Report.create({
        userId: citizenUser._id,
        referenceId: 'CS-LEGACY-0001',
        title: 'Legacy Phase 3 Report',
        description: 'Report created prior to M4.8B hardening',
        category: 'roads',
        location: { address: 'Legacy St' },
        images: [
          {
            url: `/uploads/reports/${legacyFilename}`,
            originalName: 'legacy.jpg',
            mimeType: 'image/jpeg',
            size: testBuffer.length
          }
        ],
        status: 'submitted',
        aiMetadata: { status: 'not_analyzed' }
      });

      legacyReportId = legacyReport._id;
    });

    afterEach(() => {
      if (fs.existsSync(legacyFilePath)) {
        try {
          fs.unlinkSync(legacyFilePath);
        } catch (e) {}
      }
    });

    it('should reject unauthenticated requests to legacy image with 401', async () => {
      const res = await request(app).get(`/uploads/reports/${legacyFilename}`);

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should deny unauthorized citizen access to legacy image with 403', async () => {
      const res = await request(app)
        .get(`/uploads/reports/${legacyFilename}`)
        .set('Authorization', `Bearer ${unauthorizedCitizenToken}`);

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Access denied/i);
    });

    it('should allow report owner to access legacy image with 200', async () => {
      const res = await request(app)
        .get(`/uploads/reports/${legacyFilename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/jpeg/);
      expect(res.headers['cache-control']).toBe('private, max-age=86400, no-transform');
    });

    it('should allow municipal authority to access legacy image with 200', async () => {
      const res = await request(app)
        .get(`/uploads/reports/${legacyFilename}`)
        .set('Authorization', `Bearer ${authorityToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/jpeg/);
    });

    it('should allow report owner to access legacy image via canonical route /api/reports/:id/images/:filename', async () => {
      const res = await request(app)
        .get(`/api/reports/${legacyReportId}/images/${legacyFilename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/jpeg/);
    });

    it('should not select the wrong report when a requested filename is a substring of another filename', async () => {
      // Citizen 2 (unauthorizedUser) creates a report containing a longer filename that contains legacyFilename
      const longerFilename = `prefix-${legacyFilename}`;
      await Report.create({
        userId: unauthorizedUser._id,
        referenceId: 'CS-LEGACY-0002',
        title: 'Report with longer image filename',
        description: 'Contains substring of another filename',
        category: 'roads',
        location: { address: 'Another St' },
        images: [
          {
            url: `/uploads/reports/${longerFilename}`,
            originalName: 'longer.jpg',
            mimeType: 'image/jpeg',
            size: 1000
          }
        ],
        status: 'submitted',
        aiMetadata: { status: 'not_analyzed' }
      });

      // Citizen 1 requests legacyFilename: exact match selects Citizen 1's report and returns 200
      const res = await request(app)
        .get(`/uploads/reports/${legacyFilename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);

      // Citizen 1 requests longerFilename: exact match selects Citizen 2's report and denies with 403
      const resOther = await request(app)
        .get(`/uploads/reports/${longerFilename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resOther.statusCode).toBe(403);
      expect(resOther.body.error).toMatch(/Access denied/i);
    });
  });
});
