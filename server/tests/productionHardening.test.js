const request = require('supertest');
const path = require('path');
const fs = require('fs');
const app = require('../src/app');
const storageService = require('../src/services/storage');
const LocalStorageProvider = require('../src/services/storage/localStorageProvider');
const S3StorageProvider = require('../src/services/storage/s3StorageProvider');

describe('Phase 5.2 Production Hardening Suite', () => {
  describe('P0-1: Storage Service Abstraction', () => {
    let testLocalProvider;
    const testDir = path.join(__dirname, 'temp_storage_test');

    beforeAll(() => {
      if (!fs.existsSync(testDir)) {
        fs.mkdirSync(testDir, { recursive: true });
      }
      testLocalProvider = new LocalStorageProvider({ baseDir: testDir });
    });

    afterAll(async () => {
      try {
        if (fs.existsSync(testDir)) {
          fs.rmSync(testDir, { recursive: true, force: true });
        }
      } catch (err) {
        // cleanup ignore
      }
    });

    it('should save and retrieve file streams via LocalStorageProvider', async () => {
      const buffer = Buffer.from('TEST_IMAGE_DATA_WEBP');
      const filename = 'evidence-test-uuid-1.webp';

      const saved = await testLocalProvider.saveFile({
        category: 'reports',
        filename,
        buffer,
        mimeType: 'image/webp'
      });

      expect(saved.filename).toBe(filename);
      expect(saved.provider).toBe('local');
      expect(saved.size).toBe(buffer.length);

      const exists = await testLocalProvider.fileExists({ category: 'reports', filename });
      expect(exists).toBe(true);

      const fileData = await testLocalProvider.getFileStream({ category: 'reports', filename });
      expect(fileData).not.toBeNull();
      expect(fileData.mimeType).toBe('image/webp');
      expect(fileData.size).toBe(buffer.length);

      // Consume stream to verify data
      const chunks = [];
      for await (const chunk of fileData.stream) {
        chunks.push(chunk);
      }
      const readBuffer = Buffer.concat(chunks);
      expect(readBuffer.toString()).toBe('TEST_IMAGE_DATA_WEBP');

      const deleted = await testLocalProvider.deleteFile({ category: 'reports', filename });
      expect(deleted).toBe(true);

      const existsAfter = await testLocalProvider.fileExists({ category: 'reports', filename });
      expect(existsAfter).toBe(false);
    });

    it('should prevent path traversal attempts in LocalStorageProvider', async () => {
      const buffer = Buffer.from('TRAVERSAL_TEST');
      const filename = '../../malicious.webp';

      await expect(
        testLocalProvider.saveFile({
          category: 'reports',
          filename,
          buffer,
          mimeType: 'image/webp'
        })
      ).rejects.toThrow();
    });

    it('should instantiate S3StorageProvider with valid interface contract', () => {
      const s3Provider = new S3StorageProvider({
        bucket: 'test-bucket',
        region: 'us-east-1'
      });

      expect(s3Provider.getProviderName()).toBe('s3');
      expect(typeof s3Provider.saveFile).toBe('function');
      expect(typeof s3Provider.getFileStream).toBe('function');
      expect(typeof s3Provider.deleteFile).toBe('function');
      expect(typeof s3Provider.fileExists).toBe('function');
    });

    it('should export storageService singleton matching interface contract', () => {
      expect(storageService.getProviderName()).toBe('local');
      expect(typeof storageService.saveFile).toBe('function');
      expect(typeof storageService.getFileStream).toBe('function');
      expect(typeof storageService.deleteFile).toBe('function');
      expect(typeof storageService.fileExists).toBe('function');
    });
  });

  describe('P0-2: CORS Hardening', () => {
    it('should permit requests from allowed origin with Access-Control headers', async () => {
      const res = await request(app)
        .get('/api/health')
        .set('Origin', 'http://localhost:5173');

      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('should handle preflight OPTIONS request for allowed origin', async () => {
      const res = await request(app)
        .options('/api/health')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET');

      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(res.headers['access-control-allow-methods']).toContain('GET');
    });

    it('should reject unauthorized origin with CORS error', async () => {
      const res = await request(app)
        .get('/api/health')
        .set('Origin', 'https://unauthorized-malicious-site.example.com');

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('CORS');
    });

    it('should allow server-to-server or same-origin requests without Origin header', async () => {
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('P1-1: Trust Proxy Configuration', () => {
    it('should report healthy backend status with proxy configured', async () => {
      const res = await request(app)
        .get('/api/health')
        .set('X-Forwarded-For', '203.0.113.195');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('CivicSense Backend Engine is operational');
    });
  });
});
