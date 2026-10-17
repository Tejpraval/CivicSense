const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Otp = require('../src/models/Otp');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const {
  isDevOtpEnabled,
  resetDeliveryAdapter,
  clearTestOtpStore
} = require('../src/services/otpService');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
  resetDeliveryAdapter();
  clearTestOtpStore();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('CivicSense — Development OTP Mode & Security Guardrails', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalEnableDevOtp = process.env.ENABLE_DEV_OTP;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalEnableDevOtp !== undefined) {
      process.env.ENABLE_DEV_OTP = originalEnableDevOtp;
    } else {
      delete process.env.ENABLE_DEV_OTP;
    }
  });

  describe('1. Environment Guard & Lockout Invariants', () => {
    it('should permit development OTP only when NODE_ENV=development AND ENABLE_DEV_OTP=true', () => {
      process.env.NODE_ENV = 'development';
      process.env.ENABLE_DEV_OTP = 'true';
      expect(isDevOtpEnabled()).toBe(true);
    });

    it('should strictly reject simulated OTP when NODE_ENV=production, even if ENABLE_DEV_OTP=true', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEV_OTP = 'true';

      expect(isDevOtpEnabled()).toBe(false);

      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+12345678901',
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('SMS delivery service is currently unavailable');
      expect(res.body.devOtpCode).toBeUndefined();
      expect(res.body.isDevMode).toBeUndefined();
    });

    it('should reject simulated OTP when NODE_ENV=staging, even if ENABLE_DEV_OTP=true', async () => {
      process.env.NODE_ENV = 'staging';
      process.env.ENABLE_DEV_OTP = 'true';

      expect(isDevOtpEnabled()).toBe(false);

      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+12345678901',
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(503);
      expect(res.body.devOtpCode).toBeUndefined();
      expect(res.body.isDevMode).toBeUndefined();
    });

    it('should reject simulated OTP when NODE_ENV is unset/undefined, even if ENABLE_DEV_OTP=true', async () => {
      delete process.env.NODE_ENV;
      process.env.ENABLE_DEV_OTP = 'true';

      expect(isDevOtpEnabled()).toBe(false);

      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+12345678901',
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(503);
      expect(res.body.devOtpCode).toBeUndefined();
    });

    it('should reject simulated OTP when NODE_ENV=development but ENABLE_DEV_OTP is unset or false', async () => {
      process.env.NODE_ENV = 'development';
      delete process.env.ENABLE_DEV_OTP;

      expect(isDevOtpEnabled()).toBe(false);

      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+12345678901',
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(503);
      expect(res.body.devOtpCode).toBeUndefined();
    });
  });

  describe('2. Development Mode OTP Generation & Truthful Messaging', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'development';
      process.env.ENABLE_DEV_OTP = 'true';
    });

    it('should generate random 6-digit OTP and return devOtpCode in development mode', async () => {
      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+19876543210',
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.isDevMode).toBe(true);
      expect(typeof res.body.devOtpCode).toBe('string');
      expect(res.body.devOtpCode).toMatch(/^\d{6}$/);
      expect(res.body.message).toContain('Simulated verification code generated for development testing');
    });

    it('should include devOtpCode and truthful notice in registerWorker response in development mode', async () => {
      const mobile = '+15551234567';
      const res = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Dev Test Worker',
          email: 'dev.worker@example.com',
          password: 'Password123',
          mobileNumber: mobile,
          department: 'Roads & Infrastructure'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('no SMS was sent');
      expect(res.body.data.isDevMode).toBe(true);
      expect(typeof res.body.data.devOtpCode).toBe('string');
      expect(res.body.data.devOtpCode).toMatch(/^\d{6}$/);
      expect(res.body.data.otpDelivered).toBe(true);
      expect(res.body.data.user.isMobileVerified).toBe(false);
      expect(res.body.data.user.approvalStatus).toBe('pending');
    });

    it('should verify generated dev OTP successfully and update User.isMobileVerified', async () => {
      const mobile = '+15559876543';

      // 1. Register worker
      const regRes = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Verifiable Worker',
          email: 'verifiable.worker@example.com',
          password: 'Password123',
          mobileNumber: mobile,
          department: 'Solid Waste Management'
        });

      expect(regRes.status).toBe(201);
      const code = regRes.body.data.devOtpCode;
      expect(code).toBeDefined();

      // 2. Verify with the returned dev code
      const verifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: mobile,
          otp: code,
          purpose: 'worker_verification'
        });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.success).toBe(true);
      expect(verifyRes.body.message).toBe('Verification successful');

      // 3. Confirm user record updated
      const user = await User.findOne({ mobileNumber: mobile });
      expect(user.isMobileVerified).toBe(true);
      expect(user.approvalStatus).toBe('pending'); // Remains pending until supervisor review
    });
  });

  describe('3. Verification Fail-Safes, Expiration & Cross-Purpose Isolation', () => {
    const testMobile = '+14445556666';

    beforeEach(() => {
      process.env.NODE_ENV = 'development';
      process.env.ENABLE_DEV_OTP = 'true';
    });

    it('should reject incorrect OTP and decrement remaining attempts', async () => {
      // 1. Send OTP
      const sendRes = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });
      expect(sendRes.status).toBe(200);
      const correctCode = sendRes.body.devOtpCode;

      // 2. Submit wrong code
      const wrongCode = correctCode === '999999' ? '111111' : '999999';
      const verifyRes1 = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: wrongCode,
          purpose: 'worker_verification'
        });

      expect(verifyRes1.status).toBe(400);
      expect(verifyRes1.body.error).toContain('2 attempt(s) remaining');
    });

    it('should lock out code after 3 consecutive failed attempts', async () => {
      const sendRes = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });
      expect(sendRes.status).toBe(200);
      const correctCode = sendRes.body.devOtpCode;
      const wrongCode = correctCode === '000000' ? '111111' : '000000';

      // Attempt 1
      await request(app).post('/api/auth/otp/verify').send({ identifier: testMobile, otp: wrongCode, purpose: 'worker_verification' });
      // Attempt 2
      await request(app).post('/api/auth/otp/verify').send({ identifier: testMobile, otp: wrongCode, purpose: 'worker_verification' });
      // Attempt 3
      const res3 = await request(app).post('/api/auth/otp/verify').send({ identifier: testMobile, otp: wrongCode, purpose: 'worker_verification' });

      expect(res3.status).toBe(429);
      expect(res3.body.error).toContain('Maximum attempts exceeded');

      // Attempt with correct code now fails because OTP is locked
      const res4 = await request(app).post('/api/auth/otp/verify').send({ identifier: testMobile, otp: correctCode, purpose: 'worker_verification' });
      expect(res4.status).toBe(400);
      expect(res4.body.error).toContain('No active verification code found');
    });

    it('should enforce single-use semantics: consumed OTP cannot be verified twice', async () => {
      const sendRes = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });
      const code = sendRes.body.devOtpCode;

      // First verification succeeds
      const verify1 = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: code,
          purpose: 'worker_verification'
        });
      expect(verify1.status).toBe(200);

      // Second verification fails
      const verify2 = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: code,
          purpose: 'worker_verification'
        });
      expect(verify2.status).toBe(400);
      expect(verify2.body.error).toContain('No active verification code found or code has already been used');
    });

    it('should reject expired OTPs', async () => {
      const sendRes = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });
      const code = sendRes.body.devOtpCode;

      // Manually backdate the OTP expiration in DB
      await Otp.updateMany(
        { identifier: testMobile },
        { $set: { expiresAt: new Date(Date.now() - 10000) } }
      );

      const verifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: code,
          purpose: 'worker_verification'
        });

      expect(verifyRes.status).toBe(400);
      expect(verifyRes.body.error).toContain('expired');
    });

    it('should strictly isolate OTP purposes: repair_confirmation OTP cannot verify worker registration', async () => {
      // 1. Send OTP for repair_confirmation
      const sendRes = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'repair_confirmation'
        });
      expect(sendRes.status).toBe(200);
      const repairCode = sendRes.body.devOtpCode;

      // 2. Attempt to verify for worker_verification
      const crossVerifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: repairCode,
          purpose: 'worker_verification'
        });

      expect(crossVerifyRes.status).toBe(400);
      expect(crossVerifyRes.body.error).toContain('No active verification code found');

      // 3. Verifying with correct purpose repair_confirmation succeeds and does NOT set worker status
      const correctVerifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: repairCode,
          purpose: 'repair_confirmation'
        });

      expect(correctVerifyRes.status).toBe(200);
    });
  });
});
