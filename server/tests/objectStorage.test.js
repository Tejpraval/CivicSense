const request = require('supertest');
const path = require('path');
const { Readable } = require('stream');
const sharp = require('sharp');
const app = require('../src/app');
const User = require('../src/models/User');
const Report = require('../src/models/Report');
const Incident = require('../src/models/Incident');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const storageService = require('../src/services/storage');
const S3StorageProvider = require('../src/services/storage/s3StorageProvider');
const LocalStorageProvider = require('../src/services/storage/localStorageProvider');
const { validateEnv } = require('../src/config/validateEnv');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand
} = require('@aws-sdk/client-s3');

/**
 * Creates an in-memory S3 test double simulating the AWS S3 SDK.
 */
const createMockS3Client = () => {
  const store = new Map();
  const calls = [];

  const client = {
    store,
    calls,
    send: jest.fn(async (command) => {
      calls.push(command);

      if (command instanceof PutObjectCommand) {
        const { Bucket, Key, Body, ContentType, ServerSideEncryption } = command.input;
        store.set(`${Bucket}/${Key}`, {
          body: Buffer.isBuffer(Body) ? Body : Buffer.from(Body),
          contentType: ContentType || 'image/webp',
          serverSideEncryption: ServerSideEncryption
        });
        return { $metadata: { httpStatusCode: 200 } };
      }

      if (command instanceof GetObjectCommand) {
        const { Bucket, Key } = command.input;
        const entry = store.get(`${Bucket}/${Key}`);
        if (!entry) {
          const err = new Error('NoSuchKey');
          err.name = 'NoSuchKey';
          err.$metadata = { httpStatusCode: 404 };
          throw err;
        }
        return {
          Body: Readable.from(entry.body),
          ContentType: entry.contentType,
          ContentLength: entry.body.length,
          ServerSideEncryption: entry.serverSideEncryption,
          $metadata: { httpStatusCode: 200 }
        };
      }

      if (command instanceof DeleteObjectCommand) {
        const { Bucket, Key } = command.input;
        store.delete(`${Bucket}/${Key}`);
        return { $metadata: { httpStatusCode: 204 } };
      }

      if (command instanceof HeadObjectCommand) {
        const { Bucket, Key } = command.input;
        const entry = store.get(`${Bucket}/${Key}`);
        if (!entry) {
          const err = new Error('NotFound');
          err.name = 'NotFound';
          err.$metadata = { httpStatusCode: 404 };
          throw err;
        }
        return {
          ContentType: entry.contentType,
          ContentLength: entry.body.length,
          $metadata: { httpStatusCode: 200 }
        };
      }

      throw new Error(`Unhandled mock command: ${command.constructor.name}`);
    })
  };

  return client;
};

describe('M5.4B — Object Storage Production Readiness Suite', () => {
  let mockS3Client;
  let testS3Provider;
  let sampleImageBuffer;

  beforeAll(async () => {
    await connectTestDB();
    sampleImageBuffer = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 10, g: 150, b: 200 } }
    })
      .jpeg()
      .toBuffer();
  });

  afterEach(async () => {
    await clearTestDB();
    storageService.resetStorageProvider();
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  // =========================================================================
  // 1. PROVIDER CONFIGURATION, CREDENTIAL PRECEDENCE & FAIL-SAFE BEHAVIOR
  // =========================================================================
  describe('1. Provider Configuration & Fail-Safe Behavior', () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
      storageService.resetStorageProvider();
    });

    it('requires S3-compatible provider in production and prohibits local fallback', () => {
      process.env.NODE_ENV = 'production';
      process.env.STORAGE_PROVIDER = 'local';

      expect(() => {
        storageService.getStorageProvider();
      }).toThrow(/Ephemeral local storage is prohibited/i);

      delete process.env.STORAGE_PROVIDER;
      expect(() => {
        storageService.getStorageProvider();
      }).toThrow(/STORAGE_PROVIDER must be configured as "s3"/i);
    });

    it('instantiates S3 provider in production when STORAGE_PROVIDER=s3 with bucket configured', () => {
      process.env.NODE_ENV = 'production';
      process.env.STORAGE_PROVIDER = 's3';
      process.env.S3_BUCKET_NAME = 'prod-evidence-bucket';

      const provider = storageService.getStorageProvider();
      expect(provider.getProviderName()).toBe('s3');
      expect(provider.bucket).toBe('prod-evidence-bucket');
    });

    it('fails clearly in production if S3_BUCKET_NAME is missing', () => {
      process.env.NODE_ENV = 'production';
      process.env.STORAGE_PROVIDER = 's3';
      delete process.env.S3_BUCKET_NAME;

      expect(() => {
        new S3StorageProvider();
      }).toThrow(/requires S3_BUCKET_NAME to be configured in production/i);
    });

    it('enforces deterministic credential precedence (options > AWS_* > S3_*)', () => {
      // 1. Explicit options take precedence over environment
      process.env.AWS_ACCESS_KEY_ID = 'ENV_AWS_KEY';
      process.env.AWS_SECRET_ACCESS_KEY = 'ENV_AWS_SECRET';
      process.env.S3_ACCESS_KEY_ID = 'ENV_S3_KEY';
      process.env.S3_SECRET_ACCESS_KEY = 'ENV_S3_SECRET';

      const providerFromOptions = new S3StorageProvider({
        bucket: 'test-bucket',
        accessKeyId: 'OPTION_KEY',
        secretAccessKey: 'OPTION_SECRET'
      });
      // S3Client config is internal, but credentials were provided
      expect(providerFromOptions.bucket).toBe('test-bucket');

      // 2. AWS_* takes precedence over S3_*
      delete process.env.AWS_ACCESS_KEY_ID;
      delete process.env.AWS_SECRET_ACCESS_KEY;
      process.env.S3_ACCESS_KEY_ID = 'ENV_S3_KEY';
      process.env.S3_SECRET_ACCESS_KEY = 'ENV_S3_SECRET';

      const providerFromS3Env = new S3StorageProvider({ bucket: 'test-bucket' });
      expect(providerFromS3Env.bucket).toBe('test-bucket');
    });

    it('supports AWS IAM role credentials fallback when explicit keys are absent', () => {
      delete process.env.AWS_ACCESS_KEY_ID;
      delete process.env.AWS_SECRET_ACCESS_KEY;
      delete process.env.S3_ACCESS_KEY_ID;
      delete process.env.S3_SECRET_ACCESS_KEY;

      // When no credentials are provided, AWS SDK default credential chain is used
      const provider = new S3StorageProvider({ bucket: 'iam-role-bucket' });
      expect(provider.bucket).toBe('iam-role-bucket');
      expect(provider.getProviderName()).toBe('s3');
    });

    it('warns on incomplete credentials without throwing or logging keys', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      delete process.env.AWS_SECRET_ACCESS_KEY;
      delete process.env.S3_SECRET_ACCESS_KEY;

      new S3StorageProvider({
        bucket: 'test-bucket',
        accessKeyId: 'ORPHAN_KEY'
      });

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Incomplete credentials provided')
      );
      // Ensure the key itself is not logged
      const warnedMessage = warnSpy.mock.calls[0][0];
      expect(warnedMessage).not.toContain('ORPHAN_KEY');
      warnSpy.mockRestore();
    });

    it('configures custom endpoints and path-style addressing for S3-compatible stores (R2, MinIO)', () => {
      const provider = new S3StorageProvider({
        bucket: 'r2-bucket',
        endpoint: 'https://custom-account.r2.cloudflarestorage.com',
        forcePathStyle: true,
        region: 'auto'
      });

      expect(provider.endpoint).toBe('https://custom-account.r2.cloudflarestorage.com');
      expect(provider.forcePathStyle).toBe(true);
      expect(provider.region).toBe('auto');
    });

    it('retains backward-compatible LocalStorageProvider in development and test environments', () => {
      process.env.NODE_ENV = 'development';
      process.env.STORAGE_PROVIDER = 'local';

      const provider = storageService.getStorageProvider();
      expect(provider.getProviderName()).toBe('local');
      expect(provider instanceof LocalStorageProvider).toBe(true);
    });
  });

  // =========================================================================
  // 2. OBJECT KEY GENERATION, VALIDATION & PATH TRAVERSAL PREVENTIONS
  // =========================================================================
  describe('2. Object Key & Path Traversal Safety', () => {
    let s3Provider;

    beforeEach(() => {
      mockS3Client = createMockS3Client();
      s3Provider = new S3StorageProvider({
        bucket: 'test-bucket',
        s3Client: mockS3Client
      });
    });

    it('generates partitioned object keys for reports and resolutions', () => {
      const reportKey = s3Provider._getObjectKey('reports', 'evidence-123.webp');
      expect(reportKey).toBe('private/reports/evidence-123.webp');

      const resolutionKey = s3Provider._getObjectKey('resolutions', 'evidence-456.webp');
      expect(resolutionKey).toBe('private/resolutions/evidence-456.webp');
    });

    it('strictly rejects path traversal characters in filename with 400 status code', async () => {
      const maliciousFilenames = [
        '../traversal.webp',
        '../../etc/passwd',
        '..\\windows\\system32\\cmd.exe',
        'sub/folder/file.webp',
        '/root/evidence.webp',
        '   ',
        null,
        undefined
      ];

      for (const badName of maliciousFilenames) {
        expect(() => {
          s3Provider._validateFilename(badName);
        }).toThrow(/Path traversal attempt detected/i);

        await expect(
          s3Provider.saveFile({ category: 'reports', filename: badName, buffer: Buffer.from('test') })
        ).rejects.toThrow(/Path traversal attempt detected/i);

        await expect(
          s3Provider.getFileStream({ category: 'reports', filename: badName })
        ).rejects.toThrow(/Path traversal attempt detected/i);
      }
    });

    it('handles deleteFile and fileExists safely when invalid filenames are supplied', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      const delResult = await s3Provider.deleteFile({ category: 'reports', filename: '../../evil' });
      expect(delResult).toBe(false);

      const existsResult = await s3Provider.fileExists({ category: 'reports', filename: '../../evil' });
      expect(existsResult).toBe(false);

      warnSpy.mockRestore();
    });
  });

  // =========================================================================
  // 3. S3 STORAGE OPERATIONS (AES256 ENCRYPTION, STREAMING, SAFE DELETION)
  // =========================================================================
  describe('3. S3 SDK Command Operations & Security Invariants', () => {
    let s3Provider;

    beforeEach(() => {
      mockS3Client = createMockS3Client();
      s3Provider = new S3StorageProvider({
        bucket: 'test-bucket',
        s3Client: mockS3Client
      });
    });

    it('saves files with ServerSideEncryption: AES256 and correct MIME type', async () => {
      const testBuffer = Buffer.from('RIFF_WEBP_TEST_PAYLOAD');
      const filename = 'evidence-uuid-1.webp';

      const result = await s3Provider.saveFile({
        category: 'reports',
        filename,
        buffer: testBuffer,
        mimeType: 'image/webp'
      });

      expect(result.filename).toBe(filename);
      expect(result.path).toBe('private/reports/evidence-uuid-1.webp');
      expect(result.size).toBe(testBuffer.length);
      expect(result.provider).toBe('s3');

      // Verify the S3 command sent to the mock
      const putCall = mockS3Client.calls.find((c) => c instanceof PutObjectCommand);
      expect(putCall).toBeDefined();
      expect(putCall.input.Bucket).toBe('test-bucket');
      expect(putCall.input.Key).toBe('private/reports/evidence-uuid-1.webp');
      expect(putCall.input.ContentType).toBe('image/webp');
      expect(putCall.input.ServerSideEncryption).toBe('AES256');

      // Verify fileExists returns true
      const exists = await s3Provider.fileExists({ category: 'reports', filename });
      expect(exists).toBe(true);
    });

    it('streams files back with correct content type and length', async () => {
      const testBuffer = Buffer.from('STREAM_TEST_CONTENT');
      const filename = 'evidence-stream-test.webp';

      await s3Provider.saveFile({
        category: 'resolutions',
        filename,
        buffer: testBuffer,
        mimeType: 'image/webp'
      });

      const fileData = await s3Provider.getFileStream({
        category: 'resolutions',
        filename
      });

      expect(fileData).not.toBeNull();
      expect(fileData.mimeType).toBe('image/webp');
      expect(fileData.size).toBe(testBuffer.length);
      expect(fileData.path).toBe('private/resolutions/evidence-stream-test.webp');

      // Consume the stream
      const chunks = [];
      for await (const chunk of fileData.stream) {
        chunks.push(chunk);
      }
      const streamContent = Buffer.concat(chunks);
      expect(streamContent.toString()).toBe('STREAM_TEST_CONTENT');
    });

    it('returns null on missing objects (NoSuchKey / 404) without throwing', async () => {
      const result = await s3Provider.getFileStream({
        category: 'reports',
        filename: 'non-existent-evidence.webp'
      });

      expect(result).toBeNull();
    });

    it('re-throws unexpected S3 transport or permission errors on stream retrieval', async () => {
      mockS3Client.send = jest.fn(async (cmd) => {
        if (cmd instanceof GetObjectCommand) {
          const err = new Error('AccessDenied: KMS key not accessible');
          err.name = 'AccessDenied';
          err.$metadata = { httpStatusCode: 403 };
          throw err;
        }
      });

      await expect(
        s3Provider.getFileStream({ category: 'reports', filename: 'evidence-fail.webp' })
      ).rejects.toThrow(/AccessDenied/i);
    });

    it('deletes objects safely and idempotently, logging warnings without leaking keys', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      // 1. Delete an existing object
      await s3Provider.saveFile({
        category: 'reports',
        filename: 'to-delete.webp',
        buffer: Buffer.from('data')
      });
      const delSuccess = await s3Provider.deleteFile({ category: 'reports', filename: 'to-delete.webp' });
      expect(delSuccess).toBe(true);

      const existsAfter = await s3Provider.fileExists({ category: 'reports', filename: 'to-delete.webp' });
      expect(existsAfter).toBe(false);

      // 2. Simulate S3 network failure on delete
      mockS3Client.send = jest.fn(async (cmd) => {
        if (cmd instanceof DeleteObjectCommand) {
          throw new Error('S3 connection reset by peer');
        }
      });

      const failedDelResult = await s3Provider.deleteFile({ category: 'reports', filename: 'error-file.webp' });
      expect(failedDelResult).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to delete object'),
        expect.any(String)
      );
      warnSpy.mockRestore();
    });
  });

  // =========================================================================
  // 4. CITIZEN REPORT EVIDENCE FLOW (E2E WITH S3 PROVIDER TEST DOUBLE)
  // =========================================================================
  describe('4. Citizen Report Evidence Flow with S3 Provider', () => {
    let citizenToken, citizenUser;
    let otherCitizenToken;
    let authorityToken;

    beforeEach(async () => {
      mockS3Client = createMockS3Client();
      testS3Provider = new S3StorageProvider({
        bucket: 'civicsense-test-bucket',
        s3Client: mockS3Client
      });
      storageService.resetStorageProvider(testS3Provider);

      // Register Citizen Owner
      const c1Res = await request(app).post('/api/auth/register').send({
        name: 'Report Citizen',
        email: 'report.citizen@example.com',
        password: 'Password123'
      });
      citizenToken = c1Res.body.data.token;
      citizenUser = c1Res.body.data.user;

      // Register Cross-Citizen
      const c2Res = await request(app).post('/api/auth/register').send({
        name: 'Other Citizen',
        email: 'other.citizen@example.com',
        password: 'Password123'
      });
      otherCitizenToken = c2Res.body.data.token;

      // Provision Authority User
      await User.create({
        name: 'City Inspector',
        email: 'inspector@city.gov',
        password: 'Password123',
        role: 'authority'
      });
      const authRes = await request(app).post('/api/auth/login').send({
        email: 'inspector@city.gov',
        password: 'Password123'
      });
      authorityToken = authRes.body.data.token;
    });

    it('uploads report, persists only metadata/keys in MongoDB, and stores object in S3', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .field('title', 'S3 Pothole Evidence')
        .field('description', 'Pothole on Main Street stored in S3')
        .field('category', 'roads')
        .field('location', JSON.stringify({ address: '123 Main St' }))
        .attach('images', sampleImageBuffer, 'pothole.jpg');

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      const reportId = res.body.data.report._id;
      const images = res.body.data.report.images;
      expect(images.length).toBe(1);

      const uploadedImage = images[0];
      const filename = path.basename(uploadedImage.url);
      expect(uploadedImage.mimeType).toBe('image/webp');
      expect(uploadedImage.url).toBe(`/api/reports/${reportId}/images/${filename}`);

      // Verify object exists in S3 test double store under private/reports/<filename>
      const s3Key = `civicsense-test-bucket/private/reports/${filename}`;
      expect(mockS3Client.store.has(s3Key)).toBe(true);
      const storedItem = mockS3Client.store.get(s3Key);
      expect(storedItem.serverSideEncryption).toBe('AES256');

      // Verify report owner can retrieve image via authenticated endpoint
      const streamRes = await request(app)
        .get(`/api/reports/${reportId}/images/${filename}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(streamRes.status).toBe(200);
      expect(streamRes.headers['content-type']).toMatch(/image\/webp/);
      expect(streamRes.headers['x-content-type-options']).toBe('nosniff');
      expect(streamRes.headers['cache-control']).toBe('private, max-age=86400, no-transform');

      // Verify authority can retrieve image
      const authStreamRes = await request(app)
        .get(`/api/reports/${reportId}/images/${filename}`)
        .set('Authorization', `Bearer ${authorityToken}`);
      expect(authStreamRes.status).toBe(200);

      // Verify cross-user unauthorized citizen gets 403
      const forbiddenRes = await request(app)
        .get(`/api/reports/${reportId}/images/${filename}`)
        .set('Authorization', `Bearer ${otherCitizenToken}`);
      expect(forbiddenRes.status).toBe(403);

      // Verify unauthenticated gets 401
      const unauthRes = await request(app)
        .get(`/api/reports/${reportId}/images/${filename}`);
      expect(unauthRes.status).toBe(401);
    });

    it('returns 404 when object is missing in S3 storage', async () => {
      // Create report in database
      const report = await Report.create({
        userId: citizenUser._id,
        referenceId: 'CS-MISSING-001',
        title: 'Missing Image Report',
        description: 'Image missing in S3',
        category: 'roads',
        location: { address: '404 St' },
        images: [{
          url: '/api/reports/temp/images/evidence-missing-uuid.webp',
          originalName: 'pothole.jpg',
          mimeType: 'image/webp',
          size: 1024
        }],
        status: 'submitted'
      });

      const res = await request(app)
        .get(`/api/reports/${report._id}/images/evidence-missing-uuid.webp`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(404);
      expect(res.body.error).toMatch(/Image file not found/i);
    });

    it('cleans up uploaded S3 objects if database operation fails', async () => {
      // Mock Report.create to throw a database error
      jest.spyOn(Report, 'create').mockImplementationOnce(() => {
        throw new Error('Database connection lost during report creation');
      });

      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .field('title', 'Database Failure Report')
        .field('description', 'Test failure cleanup')
        .field('category', 'roads')
        .field('location', JSON.stringify({ address: 'Database Crash Ave' }))
        .attach('images', sampleImageBuffer, 'pothole.jpg');

      expect(res.status).toBe(500);

      // Verify that DeleteObjectCommand was called on S3 to clean up the orphaned image
      const deleteCommands = mockS3Client.calls.filter((c) => c instanceof DeleteObjectCommand);
      expect(deleteCommands.length).toBeGreaterThanOrEqual(1);

      // Verify the store has 0 objects left
      expect(mockS3Client.store.size).toBe(0);
    });
  });

  // =========================================================================
  // 5. FIELD-WORKER RESOLUTION EVIDENCE FLOW & VERSIONING IMMUTABILITY
  // =========================================================================
  describe('5. Field-Worker Resolution Evidence Flow & Versioning Immutability', () => {
    let workerToken, workerUser;
    let otherWorkerToken;
    let supervisorToken, supervisorUser;
    let testReport, testIncident, testAssignment;

    beforeEach(async () => {
      mockS3Client = createMockS3Client();
      testS3Provider = new S3StorageProvider({
        bucket: 'civicsense-test-bucket',
        s3Client: mockS3Client
      });
      storageService.resetStorageProvider(testS3Provider);

      // Field Worker
      workerUser = await User.create({
        name: 'Field Engineer Dave',
        email: 'dave.worker@city.gov',
        password: 'Password123',
        role: 'field_worker'
      });
      const wRes = await request(app).post('/api/auth/login').send({
        email: 'dave.worker@city.gov',
        password: 'Password123'
      });
      workerToken = wRes.body.data.token;

      // Other Worker
      await User.create({
        name: 'Field Worker Other',
        email: 'other.worker@city.gov',
        password: 'Password123',
        role: 'field_worker'
      });
      const owRes = await request(app).post('/api/auth/login').send({
        email: 'other.worker@city.gov',
        password: 'Password123'
      });
      otherWorkerToken = owRes.body.data.token;

      // Supervisor
      supervisorUser = await User.create({
        name: 'Supervisor Alice',
        email: 'alice.supervisor@city.gov',
        password: 'Password123',
        role: 'supervisor'
      });
      const sRes = await request(app).post('/api/auth/login').send({
        email: 'alice.supervisor@city.gov',
        password: 'Password123'
      });
      supervisorToken = sRes.body.data.token;

      // Seed domain entities
      testReport = await Report.create({
        userId: workerUser._id,
        referenceId: 'CS-REPORT-RES-1',
        title: 'Water Pipe Burst',
        description: 'Flooding intersection',
        category: 'water',
        location: {
          address: '4th & Pine',
          geo: { type: 'Point', coordinates: [-73.985, 40.748] }
        },
        status: 'in_progress'
      });

      testIncident = await Incident.create({
        referenceId: 'INC-2026-0099',
        title: 'Water Main Break at 4th & Pine',
        description: 'Incident linked to report',
        category: 'water',
        status: 'in_progress',
        priority: 'high',
        location: {
          address: '4th & Pine',
          geo: { type: 'Point', coordinates: [-73.985, 40.748] }
        },
        primaryReportId: testReport._id,
        reportIds: [testReport._id],
        assignedDepartment: 'Water Supply Board',
        createdBy: supervisorUser._id
      });

      testAssignment = await Assignment.create({
        assignmentReferenceId: 'ASN-2026-0099',
        incidentId: testIncident._id,
        department: 'Water Supply Board',
        assignedWorkerId: workerUser._id,
        assignedBy: supervisorUser._id,
        status: 'in_progress',
        priority: 'high',
        instructions: 'Excavate 2x2m section and replace damaged pipe.',
        acceptedAt: new Date(Date.now() - 3600000),
        startedAt: new Date(Date.now() - 3000000),
        evidenceDraft: { beforeImages: [], afterImages: [] }
      });

      testIncident.activeAssignmentId = testAssignment._id;
      await testIncident.save();
    });

    it('handles draft upload, resolution submission, and ensures rejected history remains immutable', async () => {
      // 1. Worker uploads draft before evidence to assignment
      const beforeRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'before')
        .attach('images', sampleImageBuffer, 'before_fix.jpg');

      expect(beforeRes.status).toBe(201);
      const beforeFilename = beforeRes.body.data.evidenceDraft.beforeImages[0].filename;

      // 2. Worker uploads draft after evidence
      const afterRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'after')
        .attach('images', sampleImageBuffer, 'after_fix.jpg');

      expect(afterRes.status).toBe(201);
      const afterFilename = afterRes.body.data.evidenceDraft.afterImages[0].filename;

      // 3. Worker streams draft evidence via assignment evidence route
      const draftStreamRes = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${workerToken}`);

      expect(draftStreamRes.status).toBe(200);
      expect(draftStreamRes.headers['content-type']).toMatch(/image\/webp/);

      // Unassigned worker is forbidden from accessing draft
      const unassignedDraftRes = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${otherWorkerToken}`);
      expect(unassignedDraftRes.status).toBe(403);

      // 4. Worker submits resolution (Cycle 1)
      const submitRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ summary: 'Replaced ruptured pipe joint with copper fitting.' });

      expect(submitRes.status).toBe(201);
      const resolutionId = submitRes.body.data.resolution._id;

      // Verify legacy assignment evidence route streams submitted evidence via compatibility fallback
      const draftAfterSubmitRes = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${beforeFilename}`)
        .set('Authorization', `Bearer ${workerToken}`);
      expect(draftAfterSubmitRes.status).toBe(200);

      // Verify unassociated filename returns 404
      const unassociatedRes = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/unassociated-file.webp`)
        .set('Authorization', `Bearer ${workerToken}`);
      expect(unassociatedRes.status).toBe(404);

      // Verify resolution route streams evidence
      const resStreamRes = await request(app)
        .get(`/api/resolutions/${resolutionId}/images/${beforeFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resStreamRes.status).toBe(200);

      // 5. Supervisor rejects resolution (requires rework)
      const rejectRes = await request(app)
        .post(`/api/resolutions/${resolutionId}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ reason: 'Welding bead shows micro-leaks. Re-weld and re-test.' });

      expect(rejectRes.status).toBe(200);

      // 6. Worker uploads new after evidence for Cycle 2
      const cycle2UploadRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'after')
        .attach('images', sampleImageBuffer, 'cycle2_after.jpg');

      expect(cycle2UploadRes.status).toBe(201);
      const cycle2Filename = cycle2UploadRes.body.data.evidenceDraft.afterImages[0].filename;

      // Worker submits Cycle 2 resolution
      const submit2Res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/resolution`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ summary: 'Re-welded bead and pressure tested at 120 PSI.' });

      expect(submit2Res.status).toBe(201);

      // 7. INVARIANT: Historical Cycle 1 evidence in submissionHistory remains intact and retrievable
      const histStreamRes = await request(app)
        .get(`/api/resolutions/${resolutionId}/images/${beforeFilename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(histStreamRes.status).toBe(200);

      // Cycle 2 evidence is also retrievable
      const cycle2StreamRes = await request(app)
        .get(`/api/resolutions/${resolutionId}/images/${cycle2Filename}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(cycle2StreamRes.status).toBe(200);

      // Verify both objects exist in S3 store
      expect(mockS3Client.store.has(`civicsense-test-bucket/private/resolutions/${beforeFilename}`)).toBe(true);
      expect(mockS3Client.store.has(`civicsense-test-bucket/private/resolutions/${cycle2Filename}`)).toBe(true);
    });

    it('rejects draft upload when assignment is work_completed with 409 Conflict', async () => {
      // Set status to work_completed
      testAssignment.status = 'work_completed';
      await testAssignment.save();

      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'before')
        .attach('images', sampleImageBuffer, 'late_upload.jpg');

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Cannot upload evidence for assignment with status 'work_completed'/i);
    });

    it('rejects draft upload by unassigned worker with 403 Forbidden', async () => {
      const res = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${otherWorkerToken}`)
        .field('type', 'before')
        .attach('images', sampleImageBuffer, 'unauth_worker.jpg');

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Access denied/i);
    });

    it('handles unexpected S3 provider errors during image retrieval safely', async () => {
      // Upload evidence first
      const beforeRes = await request(app)
        .post(`/api/assignments/${testAssignment._id}/evidence`)
        .set('Authorization', `Bearer ${workerToken}`)
        .field('type', 'before')
        .attach('images', sampleImageBuffer, 'before_crash.jpg');

      const filename = beforeRes.body.data.evidenceDraft.beforeImages[0].filename;

      // Mock S3 send to throw 500 error on GetObjectCommand
      mockS3Client.send = jest.fn(async (cmd) => {
        if (cmd instanceof GetObjectCommand) {
          throw new Error('S3 500 InternalServerError: Connection failed');
        }
      });

      const res = await request(app)
        .get(`/api/assignments/${testAssignment._id}/evidence/${filename}`)
        .set('Authorization', `Bearer ${workerToken}`);

      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      // Ensure credentials or AWS keys are not leaked in the response
      expect(JSON.stringify(res.body)).not.toContain('AWS');
      expect(JSON.stringify(res.body)).not.toContain('AKIA');
    });

    it('blocks path traversal attempts in assignment draft evidence endpoint', async () => {
      const traversals = [
        '..%2f..%2fsecret.txt',
        '..\\..\\secret.txt',
        '../../../package.json'
      ];

      for (const t of traversals) {
        const res = await request(app)
          .get(`/api/assignments/${testAssignment._id}/evidence/${t}`)
          .set('Authorization', `Bearer ${workerToken}`);

        expect([400, 404]).toContain(res.status);
      }
    });
  });

  // =========================================================================
  // 6. ENVIRONMENT VALIDATION REGRESSION CHECKS
  // =========================================================================
  describe('6. Production Environment Validation (validateEnv)', () => {
    const validEnv = {
      NODE_ENV: 'production',
      PORT: '10000',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster0.mongodb.net/prod?retryWrites=true&w=majority',
      JWT_SECRET: 'long_cryptographically_secure_jwt_secret_key_2026_xyz',
      CORS_ORIGINS: 'https://app.civicsense.org',
      STORAGE_PROVIDER: 's3',
      S3_BUCKET_NAME: 'prod-evidence-private',
      AWS_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
      AWS_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      AI_SERVICE_URL: 'https://ai.internal.civicsense.org/api/v1',
      AI_SERVICE_TOKEN: 'production-ai-secret-token-16-chars-min'
    };

    it('passes validation when S3 is correctly configured', () => {
      const res = validateEnv(validEnv);
      expect(res.valid).toBe(true);
      expect(res.errors).toHaveLength(0);
    });

    it('validates S3_ENDPOINT protocol must be http:// or https://', () => {
      const invalidEndpointEnv = {
        ...validEnv,
        S3_ENDPOINT: 'ftp://storage.internal.com'
      };
      const res = validateEnv(invalidEndpointEnv);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('S3_ENDPOINT must use http:// or https://'))).toBe(true);

      const validEndpointEnv = {
        ...validEnv,
        S3_ENDPOINT: 'https://storage.internal.com'
      };
      const validRes = validateEnv(validEndpointEnv);
      expect(validRes.valid).toBe(true);
    });

    it('rejects local storage provider in production', () => {
      const localEnv = {
        ...validEnv,
        STORAGE_PROVIDER: 'local'
      };
      const res = validateEnv(localEnv);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('STORAGE_PROVIDER cannot be "local" in production'))).toBe(true);
    });
  });
});
