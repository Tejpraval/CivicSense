const request = require('supertest');
const path = require('path');
const fs = require('fs');
const { Readable } = require('stream');
const sharp = require('sharp');
const app = require('../src/app');
const User = require('../src/models/User');
const Report = require('../src/models/Report');
const aiService = require('../src/services/aiService');
const storageService = require('../src/services/storage');
const S3StorageProvider = require('../src/services/storage/s3StorageProvider');
const LocalStorageProvider = require('../src/services/storage/localStorageProvider');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand
} = require('@aws-sdk/client-s3');

/**
 * Creates an in-memory S3 test double simulating the AWS S3 SDK.
 */
const createMockS3Client = () => {
  const store = new Map();
  const calls = [];
  let nextGetError = null;

  const client = {
    store,
    calls,
    setGetError: (err) => {
      nextGetError = err;
    },
    send: jest.fn(async (command) => {
      calls.push(command);

      if (command instanceof PutObjectCommand) {
        const { Bucket, Key, Body, ContentType } = command.input;
        store.set(`${Bucket}/${Key}`, {
          body: Buffer.isBuffer(Body) ? Body : Buffer.from(Body),
          contentType: ContentType || 'image/webp'
        });
        return { $metadata: { httpStatusCode: 200 } };
      }

      if (command instanceof GetObjectCommand) {
        if (nextGetError) {
          const err = nextGetError;
          nextGetError = null;
          throw err;
        }

        const { Bucket, Key } = command.input;
        const entry = store.get(`${Bucket}/${Key}`);
        if (!entry) {
          const err = new Error('NoSuchKey: The specified key does not exist.');
          err.name = 'NoSuchKey';
          err.$metadata = { httpStatusCode: 404 };
          throw err;
        }
        return {
          Body: Readable.from(entry.body),
          ContentType: entry.contentType,
          ContentLength: entry.body.length,
          $metadata: { httpStatusCode: 200 }
        };
      }

      if (command instanceof DeleteObjectCommand) {
        const { Bucket, Key } = command.input;
        store.delete(`${Bucket}/${Key}`);
        return { $metadata: { httpStatusCode: 204 } };
      }

      throw new Error(`Unhandled mock command: ${command.constructor.name}`);
    })
  };

  return client;
};

describe('Vision AI — Private S3 Image Retrieval Suite', () => {
  let sampleImageBuffer;
  let mockS3Client;
  let testS3Provider;
  let citizenToken;
  let citizenUser;
  let originalFetch;
  const testBucket = 'civicsense-evidence-private';

  const mockFastApiVisionResponse = {
    success: true,
    analysis: {
      status: 'completed',
      summary: 'A deep pothole in asphalt road with severe cratering.',
      relevance: 'RELEVANT',
      detected_issue: 'pothole',
      suggested_category: 'roads',
      category_matches_report: true,
      contradiction_detected: false,
      contradiction_reason: null,
      attributes: [
        { name: 'standing_water', value: false, confidence: 0.95 },
        { name: 'severe_cratering', value: true, confidence: 0.9 }
      ],
      quality: {
        usability: 'USABLE',
        is_blurry: false,
        is_low_light: false,
        is_obstructed: false,
        quality_notes: null
      },
      confidence: 0.94,
      uncertainty_notes: null,
      model: 'llava:7b',
      prompt_version: 'vision-v1',
      analyzed_at: new Date().toISOString()
    }
  };

  beforeAll(async () => {
    await connectTestDB();
    originalFetch = global.fetch;

    // Generate a valid 100x100 WebP sample image
    sampleImageBuffer = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 4,
        background: { r: 64, g: 128, b: 255, alpha: 1 }
      }
    })
      .webp({ quality: 80 })
      .toBuffer();
  });

  beforeEach(async () => {
    mockS3Client = createMockS3Client();
    testS3Provider = new S3StorageProvider({
      s3Client: mockS3Client,
      bucket: testBucket,
      region: 'us-east-1'
    });
    storageService.resetStorageProvider(testS3Provider);

    process.env.AI_SERVICE_URL = 'http://localhost:8000/api/v1';
    process.env.AI_SERVICE_TOKEN = 'test-secret-service-token-2026';

    // Provision Citizen user
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Vision S3 Citizen',
        email: 'vision.s3@example.com',
        password: 'Password123'
      });
    citizenToken = res.body.data.token;
    citizenUser = res.body.data.user;
  });

  afterEach(async () => {
    await clearTestDB();
    jest.restoreAllMocks();
    global.fetch = originalFetch;
    storageService.resetStorageProvider(null);
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  // =========================================================================
  // 1. Valid Image Retrieved from Private S3
  // =========================================================================
  describe('1. Valid Image Retrieved from Private S3', () => {
    it('retrieves evidence image from private S3 bucket and dispatches base64 payload to Vision AI', async () => {
      const filename = 'evidence-s3-test-valid.webp';
      const s3Key = `private/reports/${filename}`;

      // Stage image in mock S3 store
      mockS3Client.store.set(`${testBucket}/${s3Key}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      let interceptedUrl = null;
      let interceptedHeaders = null;
      let interceptedBody = null;

      global.fetch = jest.fn(async (url, options) => {
        interceptedUrl = url;
        interceptedHeaders = options.headers;
        interceptedBody = JSON.parse(options.body);

        return {
          ok: true,
          status: 200,
          json: async () => mockFastApiVisionResponse
        };
      });

      const report = {
        _id: '660000000000000000000001',
        title: 'Dangerous road crater',
        description: 'Large pothole in roadway lane.',
        category: 'roads',
        images: [
          {
            url: `/api/reports/660000000000000000000001/images/${filename}`,
            originalName: 'crater.webp',
            mimeType: 'image/webp',
            size: sampleImageBuffer.length
          }
        ]
      };

      const result = await aiService.analyzeReportVision(report);

      // Verify S3 access
      const getCommands = mockS3Client.calls.filter((c) => c instanceof GetObjectCommand);
      expect(getCommands).toHaveLength(1);
      expect(getCommands[0].input.Bucket).toBe(testBucket);
      expect(getCommands[0].input.Key).toBe(s3Key);

      // Verify FastAPI dispatch
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(interceptedUrl).toBe('http://localhost:8000/api/v1/vision/analyze');
      expect(interceptedHeaders['Authorization']).toBe('Bearer test-secret-service-token-2026');
      expect(interceptedHeaders['Content-Type']).toBe('application/json');

      // Verify payload and Base64 fidelity
      expect(interceptedBody.report_id).toBe('660000000000000000000001');
      expect(interceptedBody.title).toBe('Dangerous road crater');
      expect(interceptedBody.category).toBe('roads');
      expect(interceptedBody.images).toHaveLength(1);
      expect(interceptedBody.images[0].mime_type).toBe('image/webp');

      const forwardedBuffer = Buffer.from(interceptedBody.images[0].data, 'base64');
      expect(forwardedBuffer.equals(sampleImageBuffer)).toBe(true);

      // Verify analysis output
      expect(result.status).toBe('completed');
      expect(result.detected_issue).toBe('pothole');
      expect(result.confidence).toBe(0.94);
    });
  });

  // =========================================================================
  // 2. S3 Object That Does Not Exist
  // =========================================================================
  describe('2. S3 Object That Does Not Exist', () => {
    it('throws 400 when image is missing from both S3 and local storage without calling Vision AI', async () => {
      const missingFilename = 'evidence-missing-12345.webp';

      global.fetch = jest.fn();

      const report = {
        _id: '660000000000000000000002',
        title: 'Report with missing S3 image',
        description: 'Test description',
        category: 'roads',
        images: [
          {
            url: `/api/reports/660000000000000000000002/images/${missingFilename}`,
            mimeType: 'image/webp'
          }
        ]
      };

      await expect(aiService.analyzeReportVision(report)).rejects.toMatchObject({
        message: expect.stringContaining(`Report image file not found on server: ${missingFilename}`),
        statusCode: 400
      });

      // Confirm Vision AI was not invoked
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 3. S3 Access Denied or Retrieval Failure
  // =========================================================================
  describe('3. S3 Access Denied or Retrieval Failure', () => {
    it('safely re-throws 403 when S3 returns AccessDenied without calling Vision AI', async () => {
      const filename = 'evidence-denied.webp';

      const accessDeniedErr = new Error('Access Denied');
      accessDeniedErr.name = 'AccessDenied';
      accessDeniedErr.$metadata = { httpStatusCode: 403 };
      mockS3Client.setGetError(accessDeniedErr);

      global.fetch = jest.fn();

      const report = {
        _id: '660000000000000000000003',
        title: 'Report with permission error',
        description: 'Test description',
        category: 'roads',
        images: [{ url: `/api/reports/660000000000000000000003/images/${filename}` }]
      };

      await expect(aiService.analyzeReportVision(report)).rejects.toMatchObject({
        message: expect.stringContaining('Failed to retrieve report image from storage: Access Denied'),
        statusCode: 403
      });

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('safely re-throws 500 when S3 encounters unexpected internal error', async () => {
      const filename = 'evidence-internal-err.webp';

      const s3Error = new Error('SlowDown: Please reduce your request rate.');
      s3Error.name = 'SlowDown';
      s3Error.$metadata = { httpStatusCode: 500 };
      mockS3Client.setGetError(s3Error);

      global.fetch = jest.fn();

      const report = {
        _id: '660000000000000000000004',
        title: 'Report with S3 outage',
        description: 'Test description',
        category: 'roads',
        images: [{ url: `/api/reports/660000000000000000000004/images/${filename}` }]
      };

      await expect(aiService.analyzeReportVision(report)).rejects.toMatchObject({
        message: expect.stringContaining('Failed to retrieve report image from storage: SlowDown'),
        statusCode: 500
      });

      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 4. Existing Local-File Compatibility
  // =========================================================================
  describe('4. Existing Local-File Compatibility', () => {
    const localDir = path.resolve(__dirname, '../uploads/private/reports');
    const localFilename = 'evidence-local-compat-test.webp';
    const localFilePath = path.join(localDir, localFilename);

    beforeEach(async () => {
      if (!fs.existsSync(localDir)) {
        fs.mkdirSync(localDir, { recursive: true });
      }
      await fs.promises.writeFile(localFilePath, sampleImageBuffer);
    });

    afterEach(async () => {
      if (fs.existsSync(localFilePath)) {
        await fs.promises.unlink(localFilePath);
      }
    });

    it('falls back to local filesystem when image is absent in S3 but present locally', async () => {
      // Image is NOT in mock S3 store
      expect(mockS3Client.store.has(`${testBucket}/private/reports/${localFilename}`)).toBe(false);

      let dispatchedPayload = null;
      global.fetch = jest.fn(async (url, options) => {
        dispatchedPayload = JSON.parse(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => mockFastApiVisionResponse
        };
      });

      const report = {
        _id: '660000000000000000000005',
        title: 'Local fallback report',
        description: 'Test local backwards compatibility',
        category: 'sanitation',
        images: [{ url: `/api/reports/660000000000000000000005/images/${localFilename}` }]
      };

      const result = await aiService.analyzeReportVision(report);

      expect(result.status).toBe('completed');
      expect(global.fetch).toHaveBeenCalledTimes(1);

      const decodedBuffer = Buffer.from(dispatchedPayload.images[0].data, 'base64');
      expect(decodedBuffer.equals(sampleImageBuffer)).toBe(true);
    });
  });

  // =========================================================================
  // 5. Image Validation Invariants (Size, Format, Path Traversal)
  // =========================================================================
  describe('5. Image Validation Invariants', () => {
    it('rejects image exceeding 5MB limit retrieved from S3 with 400 Bad Request', async () => {
      const filename = 'evidence-huge-file.webp';
      const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0xaa); // 5MB + 1KB

      mockS3Client.store.set(`${testBucket}/private/reports/${filename}`, {
        body: oversizedBuffer,
        contentType: 'image/webp'
      });

      global.fetch = jest.fn();

      const report = {
        _id: '660000000000000000000006',
        title: 'Oversized image test',
        description: 'Testing 5MB size limit',
        category: 'roads',
        images: [{ url: `/api/reports/660000000000000000000006/images/${filename}` }]
      };

      await expect(aiService.analyzeReportVision(report)).rejects.toMatchObject({
        message: expect.stringContaining('exceeds 5MB limit'),
        statusCode: 400
      });

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('rejects unsupported file extension with 400 Bad Request before storage access', async () => {
      const filename = 'malicious-script.sh';

      global.fetch = jest.fn();

      const report = {
        _id: '660000000000000000000007',
        title: 'Unsupported extension test',
        description: 'Testing extension validator',
        category: 'roads',
        images: [{ url: `/api/reports/660000000000000000000007/images/${filename}` }]
      };

      await expect(aiService.analyzeReportVision(report)).rejects.toMatchObject({
        message: expect.stringContaining("Unsupported image file extension '.sh'"),
        statusCode: 400
      });

      expect(mockS3Client.calls).toHaveLength(0);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('rejects path traversal attempt in image URL with 400 Bad Request', async () => {
      global.fetch = jest.fn();

      const report = {
        _id: '660000000000000000000008',
        title: 'Path traversal test',
        description: 'Testing traversal defense',
        category: 'roads',
        images: [{ url: '/api/reports/../../../../etc/passwd' }]
      };

      await expect(aiService.analyzeReportVision(report)).rejects.toMatchObject({
        statusCode: 400
      });

      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 6. End-to-End Express Integration Route: POST /api/reports/:id/analyze
  // =========================================================================
  describe('6. End-to-End Express Integration Route: POST /api/reports/:id/analyze', () => {
    it('executes full Vision AI pipeline for S3-stored image and persists analysis in MongoDB', async () => {
      const filename = 'evidence-e2e-s3.webp';
      const s3Key = `private/reports/${filename}`;

      mockS3Client.store.set(`${testBucket}/${s3Key}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => mockFastApiVisionResponse
      }));

      // Create Report in MongoDB with S3 image reference
      const report = await Report.create({
        userId: citizenUser._id,
        referenceId: 'REP-S3-TEST-001',
        title: 'Asphalt crater on main street',
        description: 'Severe pothole in vehicle lane causing traffic slowdown.',
        category: 'roads',
        location: {
          address: '42 Main St, Downtown',
          coordinates: { latitude: 37.7749, longitude: -122.4194 },
          geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
        },
        images: [
          {
            url: `/api/reports/REP-S3-TEST-001/images/${filename}`,
            originalName: 'pothole.webp',
            mimeType: 'image/webp',
            size: sampleImageBuffer.length
          }
        ],
        aiMetadata: { status: 'not_analyzed' }
      });

      const res = await request(app)
        .post(`/api/reports/${report._id}/analyze`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ analysisType: 'vision' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Vision AI analysis completed successfully');

      // Verify MongoDB persistence
      const updatedReport = await Report.findById(report._id);
      expect(updatedReport.aiMetadata.status).toBe('completed');
      expect(updatedReport.aiMetadata.vision).toBeDefined();
      expect(updatedReport.aiMetadata.vision.status).toBe('completed');
      expect(updatedReport.aiMetadata.vision.detectedIssue).toBe('pothole');
      expect(updatedReport.aiMetadata.vision.confidence).toBe(0.94);
      expect(updatedReport.aiMetadata.vision.summary).toContain('deep pothole in asphalt road');

      // Invariants: Citizen category & status remain unmodified
      expect(updatedReport.category).toBe('roads');
      expect(updatedReport.status).toBe('submitted');
    });

    it('gracefully handles S3 failure during route execution and persists failed status without crashing', async () => {
      const filename = 'evidence-e2e-denied.webp';

      const accessDeniedErr = new Error('AWS S3 Access Denied: Insufficient IAM permissions.');
      accessDeniedErr.name = 'AccessDenied';
      accessDeniedErr.$metadata = { httpStatusCode: 403 };
      mockS3Client.setGetError(accessDeniedErr);

      const report = await Report.create({
        userId: citizenUser._id,
        referenceId: 'REP-S3-FAIL-001',
        title: 'Broken streetlight',
        description: 'Light fixture hanging from pole.',
        category: 'streetlights',
        location: {
          address: '10 Broadway Ave',
          coordinates: { latitude: 37.775, longitude: -122.419 },
          geo: { type: 'Point', coordinates: [-122.419, 37.775] }
        },
        images: [
          {
            url: `/api/reports/REP-S3-FAIL-001/images/${filename}`,
            originalName: 'streetlight.webp',
            mimeType: 'image/webp'
          }
        ],
        aiMetadata: { status: 'not_analyzed' }
      });

      const res = await request(app)
        .post(`/api/reports/${report._id}/analyze`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ analysisType: 'vision' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('Vision AI Analysis Failed');
      expect(res.body.details).toContain('Failed to retrieve report image from storage: AWS S3 Access Denied');

      // Verify MongoDB failure state persistence
      const updatedReport = await Report.findById(report._id);
      expect(updatedReport.aiMetadata.status).toBe('failed');
      expect(updatedReport.aiMetadata.vision.status).toBe('failed');
      expect(updatedReport.aiMetadata.vision.errorMessage).toContain('Failed to retrieve report image from storage');
    });
  });

  // =========================================================================
  // 8. Edge Gateway Diagnostics & Content-Type Error Handling (Stage 3 Remediation)
  // =========================================================================
  describe('8. Edge Gateway Diagnostics & Content-Type Error Handling (Stage 3 Remediation)', () => {
    const filename = 'evidence-edge-diagnostic.webp';
    const s3Key = `private/reports/${filename}`;

    let testReport;

    beforeEach(() => {
      mockS3Client.store.set(`${testBucket}/${s3Key}`, {
        body: sampleImageBuffer,
        contentType: 'image/webp'
      });

      testReport = {
        _id: '660000000000000000000099',
        title: 'Edge Diagnostic Report',
        description: 'Testing gateway diagnostics under rate limits.',
        category: 'roads',
        images: [
          {
            url: `/api/reports/660000000000000000000099/images/${filename}`,
            originalName: 'diag.webp',
            mimeType: 'image/webp',
            size: sampleImageBuffer ? sampleImageBuffer.length : 1024
          }
        ]
      };
    });

    it('distinguishes HTML edge gateway 429 from FastAPI structured JSON 429 and preserves statusCode', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        headers: {
          get: (headerName) => (headerName.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null)
        },
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON at position 0');
        }
      }));

      await expect(aiService.analyzeReportVision(testReport)).rejects.toMatchObject({
        statusCode: 429,
        isGatewayError: true,
        failureCategory: 'upstream_rate_limited',
        isRetryable: false,
        sanitizedMessage: expect.stringContaining('AI microservice edge gateway rate limit')
      });
    });

    it('classifies structured JSON 429 as provider rate limit and preserves statusCode', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        headers: {
          get: (headerName) => (headerName.toLowerCase() === 'content-type' ? 'application/json' : null)
        },
        json: async () => ({
          detail: 'Vision Service Rate Limited: Gemini quota exceeded'
        })
      }));

      await expect(aiService.analyzeReportVision(testReport)).rejects.toMatchObject({
        statusCode: 429,
        isGatewayError: false,
        failureCategory: 'upstream_rate_limited',
        isRetryable: false,
        sanitizedMessage: expect.stringContaining('Vision AI perception service rate limit reached')
      });
    });

    it('distinguishes HTML edge gateway 502 Bad Gateway response', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        headers: {
          get: (headerName) => (headerName.toLowerCase() === 'content-type' ? 'text/html' : null)
        },
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON at position 0');
        }
      }));

      await expect(aiService.analyzeReportVision(testReport)).rejects.toMatchObject({
        statusCode: 502,
        isGatewayError: true,
        failureCategory: 'upstream_bad_gateway',
        isRetryable: true,
        sanitizedMessage: expect.stringContaining('AI microservice edge gateway Bad Gateway')
      });
    });

    it('distinguishes HTML edge gateway 429 in analyzeReportWithCivicFix and preserves statusCode', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        headers: {
          get: (headerName) => (headerName.toLowerCase() === 'content-type' ? 'text/html' : null)
        },
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON at position 0');
        }
      }));

      await expect(aiService.analyzeReportWithCivicFix(testReport)).rejects.toMatchObject({
        statusCode: 429,
        isGatewayError: true,
        failureCategory: 'upstream_rate_limited',
        message: expect.stringContaining('CivicFix AI microservice edge gateway rate limit')
      });
    });
  });
});
