const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const User = require('../src/models/User');
const Otp = require('../src/models/Otp');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const {
  getLastSentOtpForTest,
  setDeliveryAdapter,
  resetDeliveryAdapter,
  clearTestOtpStore
} = require('../src/services/otpService');

const generateTestToken = (userId, role) => {
  const secret = process.env.JWT_SECRET || 'civicsense_jwt_secret_key_change_in_production_2026';
  return jwt.sign({ id: userId, role }, secret, { expiresIn: '1d' });
};

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('Phase B — Worker Registration, Mobile OTP & Approval Workflow', () => {
  let supervisorUser, supervisorToken;
  let citizenUser, citizenToken;

  beforeEach(async () => {
    // Seed standard supervisor
    supervisorUser = await User.create({
      name: 'Supervisor Sarah',
      email: 'sarah.supervisor@civicsense.org',
      password: 'Password123',
      role: 'supervisor',
      approvalStatus: 'approved',
      isActive: true
    });
    supervisorToken = generateTestToken(supervisorUser._id, 'supervisor');

    // Seed standard citizen
    citizenUser = await User.create({
      name: 'Citizen Charlie',
      email: 'charlie.citizen@example.com',
      password: 'Password123',
      role: 'citizen',
      approvalStatus: 'none',
      isActive: true
    });
    citizenToken = generateTestToken(citizenUser._id, 'citizen');
  });

  describe('1. Citizen Authentication Regression', () => {
    it('should successfully register citizen and return token', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'New Citizen',
          email: 'new.citizen@example.com',
          password: 'Password123'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('citizen');
      expect(res.body.data.token).toBeDefined();

      const userInDb = await User.findOne({ email: 'new.citizen@example.com' });
      expect(userInDb).toBeDefined();
      expect(userInDb.role).toBe('citizen');
      expect(userInDb.approvalStatus).toBe('none');
      expect(userInDb.isActive).toBe(true);
    });

    it('should successfully log in active citizen', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'charlie.citizen@example.com',
          password: 'Password123'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.user.role).toBe('citizen');
    });
  });

  describe('2. Worker Application Registration', () => {
    it('should register a worker applicant in pending state without token', async () => {
      const res = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Worker Dave',
          email: 'dave.worker@example.com',
          password: 'Password123',
          mobileNumber: '+12345678901',
          department: 'Roads & Infrastructure',
          staffIdentifier: 'STAFF-104'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('citizen'); // Invariant: public reg NEVER grants field_worker
      expect(res.body.data.user.approvalStatus).toBe('pending');
      expect(res.body.data.user.isMobileVerified).toBe(false);
      expect(res.body.data.token).toBeUndefined(); // Invariant: no access token issued

      const userInDb = await User.findOne({ email: 'dave.worker@example.com' });
      expect(userInDb).toBeDefined();
      expect(userInDb.role).toBe('citizen');
      expect(userInDb.approvalStatus).toBe('pending');
      expect(userInDb.isActive).toBe(false);
      expect(userInDb.workerId).toBeFalsy();
    });

    it('should reject role escalation attempt in worker registration body', async () => {
      const res = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Hacker Bob',
          email: 'bob.hacker@example.com',
          password: 'Password123',
          mobileNumber: '+12345678902',
          department: 'Roads & Infrastructure',
          role: 'admin' // Attempted escalation
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.details).toEqual(
        expect.arrayContaining([expect.stringContaining('Public worker registration cannot specify privileged roles')])
      );
    });

    it('should reject duplicate email in worker registration', async () => {
      await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Worker Dave',
          email: 'dave.worker@example.com',
          password: 'Password123',
          mobileNumber: '+12345678901',
          department: 'Roads & Infrastructure'
        });

      const res = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Worker Dave Clone',
          email: 'dave.worker@example.com',
          password: 'Password456',
          mobileNumber: '+19876543210',
          department: 'Parks & Recreation'
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('account with this email address already exists');
    });

    it('should reject duplicate mobile number in worker registration', async () => {
      await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Worker One',
          email: 'worker.one@example.com',
          password: 'Password123',
          mobileNumber: '+12345678901',
          department: 'Roads & Infrastructure'
        });

      const res = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Worker Two',
          email: 'worker.two@example.com',
          password: 'Password123',
          mobileNumber: '+12345678901',
          department: 'Solid Waste Management'
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('account with this mobile number already exists');
    });

    it('should prevent pending applicant from logging in', async () => {
      await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Worker Dave',
          email: 'dave.worker@example.com',
          password: 'Password123',
          mobileNumber: '+12345678901',
          department: 'Roads & Infrastructure'
        });

      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'dave.worker@example.com',
          password: 'Password123'
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('pending administrative review');
    });
  });

  describe('3. Mobile OTP Verification Flow', () => {
    const mobile = '+12345678901';

    beforeEach(async () => {
      await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Worker Dave',
          email: 'dave.worker@example.com',
          password: 'Password123',
          mobileNumber: mobile,
          department: 'Roads & Infrastructure'
        });
    });

    it('should send verification OTP and enforce cooldown on immediate resend', async () => {
      // Automatic send was triggered during registration. Try sending immediately again:
      const resendRes = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: mobile,
          purpose: 'worker_verification'
        });

      expect(resendRes.status).toBe(429);
      expect(resendRes.body.error).toContain('Please wait');
    });

    it('should reject invalid 6-digit code and track attempts', async () => {
      const res = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: mobile,
          otp: '000000',
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Incorrect verification code');

      const user = await User.findOne({ mobileNumber: mobile });
      expect(user.isMobileVerified).toBe(false);
    });

    it('should lock OTP after 3 failed verification attempts', async () => {
      for (let i = 0; i < 2; i++) {
        await request(app)
          .post('/api/auth/otp/verify')
          .send({ identifier: mobile, otp: '111111', purpose: 'worker_verification' });
      }

      // 3rd failed attempt
      const thirdRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({ identifier: mobile, otp: '222222', purpose: 'worker_verification' });

      expect(thirdRes.status).toBe(429);
      expect(thirdRes.body.error).toContain('Maximum attempts exceeded');
    });

    it('should successfully verify mobile number with correct OTP', async () => {
      const validOtp = getLastSentOtpForTest(mobile, 'worker_verification');
      expect(validOtp).toBeDefined();

      const res = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: mobile,
          otp: validOtp,
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const user = await User.findOne({ mobileNumber: mobile });
      expect(user.isMobileVerified).toBe(true);
    });
  });

  describe('4. Administrative Review & Approval', () => {
    let pendingApplicant;
    const mobile = '+12345678999';

    beforeEach(async () => {
      pendingApplicant = await User.create({
        name: 'Applicant Alex',
        email: 'alex.applicant@example.com',
        password: 'Password123',
        mobileNumber: mobile,
        department: 'Water Supply & Drainage',
        staffIdentifier: 'EMP-900',
        role: 'citizen',
        approvalStatus: 'pending',
        isActive: false,
        isMobileVerified: false
      });
    });

    it('should allow supervisor to list pending applications', async () => {
      const res = await request(app)
        .get('/api/admin/workers/applications')
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].email).toBe('alex.applicant@example.com');
    });

    it('should reject unprivileged citizen from accessing applications', async () => {
      const res = await request(app)
        .get('/api/admin/workers/applications')
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.status).toBe(403);
    });

    it('should fail to approve applicant if mobile number is not verified', async () => {
      const res = await request(app)
        .post(`/api/admin/workers/${pendingApplicant._id}/approve`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(422);
      expect(res.body.error).toContain('Mobile verification is required before administrative approval');
    });

    it('should approve verified applicant, assign permanent worker ID, and activate account', async () => {
      // Mark mobile verified
      await User.findByIdAndUpdate(pendingApplicant._id, { isMobileVerified: true });

      const res = await request(app)
        .post(`/api/admin/workers/${pendingApplicant._id}/approve`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.role).toBe('field_worker');
      expect(res.body.data.approvalStatus).toBe('approved');
      expect(res.body.data.isActive).toBe(true);
      expect(res.body.data.workerId).toMatch(/^WRK-\d{4}-\d{4}$/);

      // Verify the approved worker can now log in
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'alex.applicant@example.com',
          password: 'Password123'
        });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.role).toBe('field_worker');
      expect(loginRes.body.data.user.workerId).toBe(res.body.data.workerId);
    });

    it('should reject applicant with structured reason', async () => {
      const res = await request(app)
        .post(`/api/admin/workers/${pendingApplicant._id}/reject`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          reason: 'Unable to verify municipal employee credentials with HR department.'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.approvalStatus).toBe('rejected');
      expect(res.body.data.rejectionReason).toContain('Unable to verify municipal employee credentials');
      expect(res.body.data.isActive).toBe(false);

      // Verify rejected applicant receives 403 on login
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'alex.applicant@example.com',
          password: 'Password123'
        });

      expect(loginRes.status).toBe(403);
      expect(loginRes.body.error).toContain('rejected');
    });

    it('should support suspending and reactivating an approved worker', async () => {
      await User.findByIdAndUpdate(pendingApplicant._id, {
        isMobileVerified: true,
        approvalStatus: 'approved',
        role: 'field_worker',
        workerId: 'WRK-2026-0001',
        isActive: true
      });

      // 1. Suspend worker
      const suspendRes = await request(app)
        .patch(`/api/admin/workers/${pendingApplicant._id}/status`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ isActive: false });

      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.isActive).toBe(false);

      // Login attempt should be blocked
      const blockedLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'alex.applicant@example.com',
          password: 'Password123'
        });

      expect(blockedLogin.status).toBe(403);
      expect(blockedLogin.body.error).toContain('suspended or deactivated');

      // 2. Reactivate worker
      const reactivateRes = await request(app)
        .patch(`/api/admin/workers/${pendingApplicant._id}/status`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ isActive: true });

      expect(reactivateRes.status).toBe(200);
      expect(reactivateRes.body.data.isActive).toBe(true);

      // Login succeeds again
      const successfulLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'alex.applicant@example.com',
          password: 'Password123'
        });

      expect(successfulLogin.status).toBe(200);
    });
  });

  describe('5. Production OTP Fail-Safe & Delivery Adapter Resilience', () => {
    const originalEnv = process.env.NODE_ENV;
    const testMobile = '+19998887777';

    afterEach(() => {
      process.env.NODE_ENV = originalEnv;
      resetDeliveryAdapter();
      clearTestOtpStore();
    });

    it('should return HTTP 503 when requesting OTP in production with default mock delivery adapter', async () => {
      process.env.NODE_ENV = 'production';
      resetDeliveryAdapter();

      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('SMS delivery service is currently unavailable');
    });

    it('should not persist or allow verification of any OTP when delivery fails', async () => {
      process.env.NODE_ENV = 'production';
      resetDeliveryAdapter();

      // Attempt to send OTP in production where default adapter throws 503
      const sendRes = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });
      expect(sendRes.status).toBe(503);

      // Verify that NO Otp record was written to MongoDB
      const savedOtps = await Otp.find({ identifier: testMobile });
      expect(savedOtps.length).toBe(0);

      // Verify that calling verify with any code fails with 400 (no active OTP found)
      const verifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: '123456',
          purpose: 'worker_verification'
        });

      expect(verifyRes.status).toBe(400);
      expect(verifyRes.body.error).toContain('No active verification code found');
    });

    it('should invalidate prior active OTP on resend so a failed resend cannot leave old code usable', async () => {
      // 1. Send initial OTP in test environment
      process.env.NODE_ENV = 'test';
      const sendRes1 = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });
      expect(sendRes1.status).toBe(200);

      const firstOtp = getLastSentOtpForTest(testMobile, 'worker_verification');
      expect(firstOtp).toMatch(/^\d{6}$/);

      // 2. Simulate cooldown elapsed by setting resendAvailableAt in the past
      await Otp.updateOne(
        { identifier: testMobile, consumed: false },
        { resendAvailableAt: new Date(Date.now() - 5000) }
      );

      // 3. Switch to production mode where delivery fails
      process.env.NODE_ENV = 'production';
      resetDeliveryAdapter();

      const sendRes2 = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });
      expect(sendRes2.status).toBe(503);

      // 4. Verify that the previous OTP cannot be used anymore
      const verifyOldRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: firstOtp,
          purpose: 'worker_verification'
        });

      expect(verifyOldRes.status).toBe(400);
      expect(verifyOldRes.body.error).toContain('No active verification code found or code has already been used');
    });

    it('should succeed and persist OTP when an approved custom delivery adapter is configured', async () => {
      process.env.NODE_ENV = 'production';

      let deliveredPayload = null;
      setDeliveryAdapter({
        deliver: async (identifier, otp, purpose) => {
          deliveredPayload = { identifier, otp, purpose };
          return true;
        }
      });

      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: testMobile,
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(deliveredPayload).toBeDefined();
      expect(deliveredPayload.identifier).toBe(testMobile);
      expect(deliveredPayload.otp).toMatch(/^\d{6}$/);

      // Confirm OTP is persisted in database
      const persistedDoc = await Otp.findOne({ identifier: testMobile, consumed: false });
      expect(persistedDoc).toBeDefined();
      expect(persistedDoc.attempts).toBe(0);

      // Verify submitted OTP matches and consumes document
      const verifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: deliveredPayload.otp,
          purpose: 'worker_verification'
        });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.success).toBe(true);

      const consumedDoc = await Otp.findOne({ identifier: testMobile });
      expect(consumedDoc.consumed).toBe(true);
    });

    it('should enforce purpose binding, expiry, and single-use invariants', async () => {
      process.env.NODE_ENV = 'test';

      // 1. Send OTP for worker_verification
      await request(app)
        .post('/api/auth/otp/send')
        .send({ identifier: testMobile, purpose: 'worker_verification' });

      const otpCode = getLastSentOtpForTest(testMobile, 'worker_verification');

      // 2. Reject verification if purpose does not match
      const wrongPurposeRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: otpCode,
          purpose: 'citizen_verification' // Mismatched purpose
        });
      expect(wrongPurposeRes.status).toBe(400);
      expect(wrongPurposeRes.body.error).toContain('No active verification code found');

      // 3. Reject if OTP has expired
      await Otp.updateOne(
        { identifier: testMobile, purpose: 'worker_verification', consumed: false },
        { expiresAt: new Date(Date.now() - 1000) }
      );

      const expiredRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: otpCode,
          purpose: 'worker_verification'
        });
      expect(expiredRes.status).toBe(400);
      expect(expiredRes.body.error).toContain('Verification code has expired');

      // 4. Test single-use: send fresh OTP and verify twice
      await Otp.deleteMany({ identifier: testMobile });
      await request(app)
        .post('/api/auth/otp/send')
        .send({ identifier: testMobile, purpose: 'worker_verification' });

      const freshOtp = getLastSentOtpForTest(testMobile, 'worker_verification');

      const firstVerify = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: freshOtp,
          purpose: 'worker_verification'
        });
      expect(firstVerify.status).toBe(200);

      // Second attempt with identical code fails
      const replayVerify = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: testMobile,
          otp: freshOtp,
          purpose: 'worker_verification'
        });
      expect(replayVerify.status).toBe(400);
      expect(replayVerify.body.error).toContain('No active verification code found or code has already been used');
    });

    it('should keep worker registration pending and unable to log in when SMS delivery is unavailable', async () => {
      process.env.NODE_ENV = 'production';
      resetDeliveryAdapter();

      // Submit worker registration in production where mock adapter throws 503
      const registerRes = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Pending Worker Frank',
          email: 'frank.worker@example.com',
          password: 'Password123',
          mobileNumber: '+19991112233',
          department: 'Roads & Infrastructure',
          staffIdentifier: 'EMP-777'
        });

      expect(registerRes.status).toBe(201);
      expect(registerRes.body.success).toBe(true);
      expect(registerRes.body.data.otpDelivered).toBe(false);
      expect(registerRes.body.message).toContain('SMS delivery service is currently unconfigured or unavailable');
      expect(registerRes.body.data.user.role).toBe('citizen');
      expect(registerRes.body.data.user.approvalStatus).toBe('pending');
      expect(registerRes.body.data.user.isMobileVerified).toBe(false);
      expect(registerRes.body.data.token).toBeUndefined();

      // User in database is unverified and inactive
      const userInDb = await User.findOne({ email: 'frank.worker@example.com' });
      expect(userInDb).toBeDefined();
      expect(userInDb.role).toBe('citizen');
      expect(userInDb.approvalStatus).toBe('pending');
      expect(userInDb.isActive).toBe(false);
      expect(userInDb.isMobileVerified).toBe(false);

      // Attempt to log in: strictly 403 Forbidden
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'frank.worker@example.com',
          password: 'Password123'
        });

      expect(loginRes.status).toBe(403);
      expect(loginRes.body.error).toContain('pending administrative review');

      // Supervisor cannot approve without verified mobile number (422)
      const approveRes = await request(app)
        .post(`/api/admin/workers/${userInDb._id}/approve`)
        .set('Authorization', `Bearer ${supervisorToken}`);

      expect(approveRes.status).toBe(422);
      expect(approveRes.body.error).toContain('Mobile verification is required before administrative approval');
    });
  });
});
