const path = require('path');
const { execSync } = require('child_process');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const { validateEnv } = require('../src/config/validateEnv');
const { connectTestDB, disconnectTestDB } = require('./setup');

describe('M5.4A: Production Configuration & Health Checks', () => {
  beforeAll(async () => {
    await connectTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  describe('1. Production Environment Validation (validateEnv)', () => {
    const validProductionEnv = {
      NODE_ENV: 'production',
      PORT: '10000',
      MONGODB_URI: 'mongodb+srv://civicsense_app:SecurePassword2026!@cluster0.mongodb.net/civicsense_prod?retryWrites=true&w=majority',
      JWT_SECRET: 'a_very_secure_and_cryptographically_strong_jwt_secret_key_2026_xyz',
      CORS_ORIGINS: 'https://app.civicsense.org,https://civicsense.vercel.app',
      STORAGE_PROVIDER: 's3',
      S3_BUCKET_NAME: 'civicsense-evidence-private',
      AWS_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
      AWS_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      AI_SERVICE_URL: 'https://ai.internal.civicsense.org/api/v1',
      AI_SERVICE_TOKEN: 'shared-secret-ai-token-2026-production-value'
    };

    it('should validate successfully with complete production configuration', () => {
      const result = validateEnv(validProductionEnv);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should fail in production if MONGODB_URI is missing', () => {
      const env = { ...validProductionEnv, MONGODB_URI: '' };
      const result = validateEnv(env);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('MONGODB_URI is required'))).toBe(true);
    });

    it('should fail in production if MONGODB_URI points to localhost or loopback', () => {
      const localhostEnv = { ...validProductionEnv, MONGODB_URI: 'mongodb://localhost:27017/civicsense' };
      const result = validateEnv(localhostEnv);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('localhost or loopback'))).toBe(true);

      const loopbackIpEnv = { ...validProductionEnv, MONGODB_URI: 'mongodb://127.0.0.1:27017/civicsense' };
      const resultIp = validateEnv(loopbackIpEnv);
      expect(resultIp.valid).toBe(false);
      expect(resultIp.errors.some((e) => e.includes('localhost or loopback'))).toBe(true);
    });

    it('should fail in production if JWT_SECRET is missing or uses development placeholder', () => {
      const missingJwt = { ...validProductionEnv, JWT_SECRET: '' };
      expect(validateEnv(missingJwt).valid).toBe(false);

      const defaultJwt = {
        ...validProductionEnv,
        JWT_SECRET: 'civicsense_jwt_secret_key_change_in_production_2026'
      };
      const resultDefault = validateEnv(defaultJwt);
      expect(resultDefault.valid).toBe(false);
      expect(resultDefault.errors.some((e) => e.includes('default development placeholder'))).toBe(true);

      const shortJwt = { ...validProductionEnv, JWT_SECRET: 'short_secret' };
      const resultShort = validateEnv(shortJwt);
      expect(resultShort.valid).toBe(false);
      expect(resultShort.errors.some((e) => e.includes('at least 32 characters'))).toBe(true);
    });

    it('should fail in production if STORAGE_PROVIDER is s3 but S3_BUCKET_NAME is missing', () => {
      const missingBucket = { ...validProductionEnv, S3_BUCKET_NAME: '' };
      const result = validateEnv(missingBucket);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('S3_BUCKET_NAME is required'))).toBe(true);
    });

    it('should fail in production if AI_SERVICE_URL is set but AI_SERVICE_TOKEN is missing or short', () => {
      const missingToken = { ...validProductionEnv, AI_SERVICE_TOKEN: '' };
      const result = validateEnv(missingToken);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('AI_SERVICE_TOKEN is required'))).toBe(true);

      const shortToken = { ...validProductionEnv, AI_SERVICE_TOKEN: 'too-short' };
      const resultShort = validateEnv(shortToken);
      expect(resultShort.valid).toBe(false);
      expect(resultShort.errors.some((e) => e.includes('at least 16 characters'))).toBe(true);
    });

    it('should fail in production if STORAGE_PROVIDER is missing or set to local', () => {
      const missingStorage = { ...validProductionEnv, STORAGE_PROVIDER: '' };
      const resMissing = validateEnv(missingStorage);
      expect(resMissing.valid).toBe(false);
      expect(resMissing.errors.some((e) => e.includes('STORAGE_PROVIDER is required'))).toBe(true);

      const localStorage = { ...validProductionEnv, STORAGE_PROVIDER: 'local' };
      const resLocal = validateEnv(localStorage);
      expect(resLocal.valid).toBe(false);
      expect(resLocal.errors.some((e) => e.includes('cannot be "local" in production'))).toBe(true);
    });

    it('should fail in production if AI_SERVICE_URL is missing without ALLOW_DEGRADED_AI=true', () => {
      const missingAi = { ...validProductionEnv, AI_SERVICE_URL: '', AI_SERVICE_TOKEN: '' };
      const result = validateEnv(missingAi);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('AI_SERVICE_URL is required in production'))).toBe(true);
    });

    it('should fail in production if AI_SERVICE_URL is missing and ALLOW_DEGRADED_AI is explicitly set to false', () => {
      const explicitFalseAi = {
        ...validProductionEnv,
        AI_SERVICE_URL: '',
        AI_SERVICE_TOKEN: '',
        ALLOW_DEGRADED_AI: 'false'
      };
      const result = validateEnv(explicitFalseAi);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('AI_SERVICE_URL is required in production'))).toBe(true);
    });

    it('should allow production without AI_SERVICE_URL if ALLOW_DEGRADED_AI is explicitly set to true', () => {
      const degradedAi = {
        ...validProductionEnv,
        AI_SERVICE_URL: '',
        AI_SERVICE_TOKEN: '',
        ALLOW_DEGRADED_AI: 'true'
      };
      const result = validateEnv(degradedAi);
      expect(result.valid).toBe(true);
      expect(result.warnings.some((w) => w.includes('degraded AI mode'))).toBe(true);
    });

    it('should fail in production if AI_SERVICE_URL points to localhost or loopback', () => {
      const localhostAi = { ...validProductionEnv, AI_SERVICE_URL: 'http://localhost:8000/api/v1' };
      const result = validateEnv(localhostAi);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('must not point to localhost or loopback'))).toBe(true);

      const loopbackIpAi = { ...validProductionEnv, AI_SERVICE_URL: 'http://127.0.0.1:8000/api/v1' };
      const resultIp = validateEnv(loopbackIpAi);
      expect(resultIp.valid).toBe(false);
      expect(resultIp.errors.some((e) => e.includes('must not point to localhost or loopback'))).toBe(true);
    });

    it('should fail in production if CORS_ORIGINS is missing', () => {
      const missingCors = { ...validProductionEnv, CORS_ORIGINS: '' };
      const result = validateEnv(missingCors);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('CORS_ORIGINS is required'))).toBe(true);
    });

    it('should never expose sensitive secret values in validation errors', () => {
      const secretVal = 'SuperSecretStringNeverLeakInOutput!';
      const invalidEnv = {
        ...validProductionEnv,
        JWT_SECRET: 'short',
        MONGODB_URI: `mongodb://localhost:27017/civicsense?pwd=${secretVal}`
      };
      const result = validateEnv(invalidEnv);
      const allErrorsText = result.errors.join(' ');
      expect(allErrorsText).not.toContain(secretVal);
    });

    it('should allow development environment with local defaults', () => {
      const devEnv = {
        NODE_ENV: 'development',
        PORT: '5000',
        MONGODB_URI: 'mongodb://localhost:27017/civicsense',
        JWT_SECRET: 'civicsense_jwt_secret_key_change_in_production_2026'
      };
      const result = validateEnv(devEnv);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('2. Backend Health & Readiness Checks', () => {
    it('GET /api/health should return 200 operational status and environment without leaking secrets', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.status).toBe('operational');
      expect(res.body.message).toBe('CivicSense Backend Engine is operational');
      expect(res.body.timestamp).toBeDefined();

      // Ensure no private connection strings, credentials, or host details are exposed
      const jsonString = JSON.stringify(res.body);
      expect(jsonString).not.toContain('mongodb');
      expect(jsonString).not.toContain('password');
      expect(jsonString).not.toContain('secret');
      expect(jsonString).not.toContain('127.0.0.1');
    });

    it('GET /api/health/ready should return 200 ready when database is connected', async () => {
      expect(mongoose.connection.readyState).toBe(1); // 1 = connected
      const res = await request(app).get('/api/health/ready');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.status).toBe('ready');
      expect(res.body.database).toBe('connected');
    });

    it('GET /api/health/ready should return 503 unavailable when database is disconnected', async () => {
      const originalReadyState = mongoose.connection._readyState;
      mongoose.connection._readyState = 0;
      try {
        const res = await request(app).get('/api/health/ready');
        expect(res.status).toBe(503);
        expect(res.body.success).toBe(false);
        expect(res.body.status).toBe('not_ready');
        expect(res.body.database).toBe('disconnected');
      } finally {
        mongoose.connection._readyState = originalReadyState;
      }
    });
  });

  describe('3. Deployment Preflight Script Execution', () => {
    it('scripts/validate_deployment_config.js should execute cleanly and pass all preflight checks', () => {
      const scriptPath = path.join(__dirname, '../../scripts/validate_deployment_config.js');
      const output = execSync(`node "${scriptPath}"`, { encoding: 'utf8' });
      expect(output).toContain('Validation Summary: 10 checks PASSED, 0 checks FAILED');
    });
  });
});
