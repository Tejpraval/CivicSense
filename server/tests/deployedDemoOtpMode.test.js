const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Otp = require('../src/models/Otp');
const Report = require('../src/models/Report');
const Incident = require('../src/models/Incident');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const IncidentAudit = require('../src/models/IncidentAudit');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const { validateEnv } = require('../src/config/validateEnv');
const {
  sendOtp,
  verifyOtp,
  isDevOtpEnabled,
  isDeployedDemoOtpEnabled,
  isIdentifierAllowlistedForDemo,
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

describe('CivicSense — Deployed Demo Mode for End-to-End Testing Suite', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalEnableDevOtp = process.env.ENABLE_DEV_OTP;
  const originalEnableDeployedDemoOtp = process.env.ENABLE_DEPLOYED_DEMO_OTP;
  const originalDemoAllowlist = process.env.DEMO_OTP_ALLOWLIST;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalEnableDevOtp !== undefined) {
      process.env.ENABLE_DEV_OTP = originalEnableDevOtp;
    } else {
      delete process.env.ENABLE_DEV_OTP;
    }
    if (originalEnableDeployedDemoOtp !== undefined) {
      process.env.ENABLE_DEPLOYED_DEMO_OTP = originalEnableDeployedDemoOtp;
    } else {
      delete process.env.ENABLE_DEPLOYED_DEMO_OTP;
    }
    if (originalDemoAllowlist !== undefined) {
      process.env.DEMO_OTP_ALLOWLIST = originalDemoAllowlist;
    } else {
      delete process.env.DEMO_OTP_ALLOWLIST;
    }
  });

  describe('1. Feature Flag & Server-Side Allowlist Activation Invariants', () => {
    it('is disabled by default when ENABLE_DEPLOYED_DEMO_OTP is absent or unset', () => {
      delete process.env.ENABLE_DEPLOYED_DEMO_OTP;
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210,worker.demo@cityworks.gov';

      expect(isDeployedDemoOtpEnabled()).toBe(false);
      expect(isIdentifierAllowlistedForDemo('+919876543210')).toBe(false);
    });

    it('is disabled when ENABLE_DEPLOYED_DEMO_OTP is anything other than string "true"', () => {
      process.env.ENABLE_DEPLOYED_DEMO_OTP = '1';
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210';
      expect(isDeployedDemoOtpEnabled()).toBe(false);

      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'yes';
      expect(isDeployedDemoOtpEnabled()).toBe(false);

      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'false';
      expect(isDeployedDemoOtpEnabled()).toBe(false);
    });

    it('rejects simulation if ENABLE_DEPLOYED_DEMO_OTP is true but DEMO_OTP_ALLOWLIST is empty or whitespace', () => {
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      delete process.env.DEMO_OTP_ALLOWLIST;

      expect(isDeployedDemoOtpEnabled()).toBe(true);
      expect(isIdentifierAllowlistedForDemo('+919876543210')).toBe(false);

      process.env.DEMO_OTP_ALLOWLIST = '   ';
      expect(isIdentifierAllowlistedForDemo('+919876543210')).toBe(false);
    });

    it('validates environment strictly via validateEnv() in production', () => {
      const mockEnvWithoutAllowlist = {
        NODE_ENV: 'production',
        PORT: '10000',
        MONGODB_URI: 'mongodb+srv://cluster.example.com/civicsense',
        JWT_SECRET: 'super_secure_production_jwt_secret_key_32chars!',
        STORAGE_PROVIDER: 's3',
        S3_BUCKET_NAME: 'civicsense-bucket',
        CORS_ORIGINS: 'https://civic-sense-orpin-three.vercel.app',
        ALLOW_DEGRADED_AI: 'true',
        ENABLE_DEPLOYED_DEMO_OTP: 'true'
      };

      const resultMissing = validateEnv(mockEnvWithoutAllowlist);
      expect(resultMissing.valid).toBe(false);
      expect(resultMissing.errors).toContain(
        'DEMO_OTP_ALLOWLIST is required when ENABLE_DEPLOYED_DEMO_OTP is true in production.'
      );

      const mockEnvWithAllowlist = {
        ...mockEnvWithoutAllowlist,
        DEMO_OTP_ALLOWLIST: '+919876543210,worker.demo@cityworks.gov'
      };
      const resultValid = validateEnv(mockEnvWithAllowlist);
      expect(resultValid.valid).toBe(true);
      expect(resultValid.warnings).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/ENABLE_DEPLOYED_DEMO_OTP is active in production/i)
        ])
      );
    });

    it('correctly matches allowlisted emails and phone numbers with whitespace and case insensitivity', () => {
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = ' +919876543210 , Worker.Demo@Cityworks.Gov , +15550001111 ';

      expect(isIdentifierAllowlistedForDemo('+919876543210')).toBe(true);
      expect(isIdentifierAllowlistedForDemo('9876543210')).toBe(true); // digit normalization
      expect(isIdentifierAllowlistedForDemo('worker.demo@cityworks.gov')).toBe(true);
      expect(isIdentifierAllowlistedForDemo('WORKER.DEMO@CITYWORKS.GOV')).toBe(true);
      expect(isIdentifierAllowlistedForDemo('+15550001111')).toBe(true);

      // Non-allowlisted identifiers
      expect(isIdentifierAllowlistedForDemo('+919999999999')).toBe(false);
      expect(isIdentifierAllowlistedForDemo('stranger@gmail.com')).toBe(false);
      expect(isIdentifierAllowlistedForDemo('')).toBe(false);
      expect(isIdentifierAllowlistedForDemo(null)).toBe(false);
    });
  });

  describe('2. Deployed Production Simulation vs Non-Allowlisted 503 Guard', () => {
    it('returns 503 and zero simulated codes when account is NOT in allowlist in production', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210,worker.demo@cityworks.gov';

      // Non-allowlisted user registers
      const res = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Non Allowlisted Worker',
          email: 'random.worker@cityworks.gov',
          password: 'Password123',
          mobileNumber: '+919111111111',
          department: 'Roads & Infrastructure'
        });

      expect(res.status).toBe(201);
      expect(res.body.data.otpDelivered).toBe(false);
      expect(res.body.data.isDevMode).toBeUndefined();
      expect(res.body.data.devOtpCode).toBeUndefined();
      expect(res.body.message).toMatch(/SMS delivery service is currently unconfigured or unavailable/i);
    });

    it('generates single-use simulated code for allowlisted account in production with truthful DEMO label', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210,worker.demo@cityworks.gov';

      const res = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Allowlisted Demo Worker',
          email: 'worker.demo@cityworks.gov',
          password: 'Password123',
          mobileNumber: '+919876543210',
          department: 'Roads & Infrastructure'
        });

      expect(res.status).toBe(201);
      expect(res.body.data.otpDelivered).toBe(true);
      expect(res.body.data.isDemoMode).toBe(true);
      expect(res.body.data.devOtpCode).toMatch(/^\d{6}$/);
      expect(res.body.message).toMatch(/DEMO ONLY verification code generated \(no SMS was sent\)/i);

      // Verify OTP is hashed in DB, never plaintext
      const storedOtp = await Otp.findOne({ identifier: '+919876543210' });
      expect(storedOtp).toBeDefined();
      expect(storedOtp.otpHash).not.toBe(res.body.data.devOtpCode);
      expect(storedOtp.consumed).toBe(false);
      expect(storedOtp.purpose).toBe('worker_verification');
    });
  });

  describe('3. Purpose Isolation & Public Endpoint Abuse Prevention', () => {
    it('strictly forbids requesting repair_confirmation OTP via public /api/auth/otp/send (400)', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210';

      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+919876543210',
          purpose: 'repair_confirmation'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Repair confirmation codes cannot be requested through public authentication endpoints/i);
    });

    it('rejects public OTP resend for worker_verification if no worker applicant exists with that number (404)', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210';

      // Number is in allowlist, but no account exists
      const res = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+919876543210',
          purpose: 'worker_verification'
        });

      expect(res.status).toBe(404);
      expect(res.body.error).toMatch(/No worker application found with this mobile number/i);
    });

    it('enforces 3-attempt brute force lockout and 60-second cooldown in demo mode', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210';

      const resReg = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'Lockout Test Worker',
          email: 'lockout.worker@cityworks.gov',
          password: 'Password123',
          mobileNumber: '+919876543210',
          department: 'Roads & Infrastructure'
        });

      expect(resReg.status).toBe(201);
      const code = resReg.body.data.devOtpCode;

      // 1. Cooldown test: immediately calling sendOtp again returns 429
      const resCooldown = await request(app)
        .post('/api/auth/otp/send')
        .send({
          identifier: '+919876543210',
          purpose: 'worker_verification'
        });
      expect(resCooldown.status).toBe(429);
      expect(resCooldown.body.error).toMatch(/Please wait \d+ second\(s\)/i);

      // 2. 3 Invalid attempts to verify
      for (let i = 1; i <= 3; i++) {
        const resAttempt = await request(app)
          .post('/api/auth/otp/verify')
          .send({
            identifier: '+919876543210',
            otp: '000000',
            purpose: 'worker_verification'
          });

        if (i < 3) {
          expect(resAttempt.status).toBe(400);
          expect(resAttempt.body.error).toMatch(/attempt\(s\) remaining/i);
        } else {
          expect(resAttempt.status).toBe(429);
          expect(resAttempt.body.error).toMatch(/Maximum attempts exceeded/i);
        }
      }

      // 3. Attempt with real code after lockout fails because OTP is invalidated
      const resAfterLockout = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: '+919876543210',
          otp: code,
          purpose: 'worker_verification'
        });
      expect(resAfterLockout.status).toBe(400);
      expect(resAfterLockout.body.error).toMatch(/No active verification code found or code has already been used/i);
    });
  });

  describe('4. End-to-End Worker Onboarding Lifecycle in Deployed Demo Mode', () => {
    it('verifies mobile number with demo code, keeps account pending, allows login ONLY after supervisor approval', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919876543210,demo.worker@cityworks.gov';

      // 1. Worker registers
      const resReg = await request(app)
        .post('/api/auth/register-worker')
        .send({
          name: 'E2E Demo Worker',
          email: 'demo.worker@cityworks.gov',
          password: 'WorkerSecurePassword123',
          mobileNumber: '+919876543210',
          department: 'Solid Waste Management'
        });

      expect(resReg.status).toBe(201);
      const demoOtp = resReg.body.data.devOtpCode;
      expect(demoOtp).toBeDefined();

      // 2. Worker verifies mobile
      const resVerify = await request(app)
        .post('/api/auth/otp/verify')
        .send({
          identifier: '+919876543210',
          otp: demoOtp,
          purpose: 'worker_verification'
        });
      expect(resVerify.status).toBe(200);
      expect(resVerify.body.success).toBe(true);

      const workerInDb = await User.findOne({ email: 'demo.worker@cityworks.gov' });
      expect(workerInDb.isMobileVerified).toBe(true);
      expect(workerInDb.approvalStatus).toBe('pending');
      expect(workerInDb.isActive).toBe(false);

      // 3. Worker tries to login before approval -> rejected with 403
      const resLoginPending = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'demo.worker@cityworks.gov',
          password: 'WorkerSecurePassword123'
        });
      expect(resLoginPending.status).toBe(403);
      expect(resLoginPending.body.error).toMatch(/pending administrative review/i);

      // 4. Supervisor logs in and approves worker
      const supervisor = await User.create({
        name: 'Municipal Supervisor',
        email: 'supervisor.demo@cityworks.gov',
        password: 'SupervisorPassword123',
        role: 'supervisor',
        department: 'Solid Waste Management',
        isActive: true
      });
      const resSupLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'supervisor.demo@cityworks.gov',
          password: 'SupervisorPassword123'
        });
      const supervisorToken = resSupLogin.body.data.token;

      const resApprove = await request(app)
        .post(`/api/admin/workers/${workerInDb._id}/approve`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(resApprove.status).toBe(200);
      expect(resApprove.body.data.approvalStatus).toBe('approved');
      expect(resApprove.body.data.role).toBe('field_worker');
      expect(resApprove.body.data.workerId).toMatch(/^WRK-\d{4}-\d{4}$/);

      // 5. Worker logs in after approval -> SUCCESS with email and password, NO SMS OTP demanded
      const resLoginApproved = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'demo.worker@cityworks.gov',
          password: 'WorkerSecurePassword123'
        });
      expect(resLoginApproved.status).toBe(200);
      expect(resLoginApproved.body.success).toBe(true);
      expect(resLoginApproved.body.data.user.role).toBe('field_worker');
      expect(resLoginApproved.body.data.token).toBeDefined();
    });
  });

  describe('5. End-to-End Phase F Repair-Confirmation Workflow in Deployed Demo Mode', () => {
    it('allows allowlisted citizen to receive demo repair code in portal, assigned worker confirms on-site, single-use closed', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919999988888,citizen.demo@example.com';

      // 1. Create citizen, supervisor, worker
      const citizenUser = await User.create({
        name: 'Priya Citizen',
        email: 'citizen.demo@example.com',
        mobileNumber: '+919999988888',
        password: 'CitizenPassword123',
        role: 'citizen',
        isActive: true
      });
      const resCitLogin = await request(app).post('/api/auth/login').send({
        email: 'citizen.demo@example.com',
        password: 'CitizenPassword123'
      });
      expect(resCitLogin.status).toBe(200);
      const citizenToken = resCitLogin.body.data.token;

      const workerUser = await User.create({
        name: 'Ramesh FieldWorker',
        email: 'ramesh.worker@cityworks.gov',
        password: 'WorkerPassword123',
        role: 'field_worker',
        workerId: 'WRK-2026-0777',
        approvalStatus: 'approved',
        isActive: true
      });
      const resWrkLogin = await request(app).post('/api/auth/login').send({
        email: 'ramesh.worker@cityworks.gov',
        password: 'WorkerPassword123'
      });
      const workerToken = resWrkLogin.body.data.token;

      // 2. Report, Incident, Assignment, Verified Resolution
      const report = await Report.create({
        userId: citizenUser._id,
        referenceId: 'CS-20261018-R999',
        title: 'Broken footpath slab',
        description: 'Citizen report for broken slab',
        category: 'roads',
        location: {
          address: 'Main Street Footpath',
          coordinates: { latitude: 12.9716, longitude: 77.5946 },
          geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
        },
        status: 'in_progress'
      });

      const incident = await Incident.create({
        referenceId: 'INC-2026-9999',
        title: 'Damaged pavement on Main Street',
        description: 'Large broken section of stone pavement',
        category: 'roads',
        assignedDepartment: 'Roads & Infrastructure',
        status: 'resolved',
        priority: 'high',
        location: {
          address: 'Main Street Footpath',
          coordinates: { latitude: 12.9716, longitude: 77.5946 },
          geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
        },
        primaryReportId: report._id,
        reportIds: [report._id],
        createdBy: workerUser._id,
        resolvedAt: new Date()
      });

      report.incidentId = incident._id;
      await report.save();

      const assignment = await Assignment.create({
        assignmentReferenceId: 'WO-2026-9999',
        incidentId: incident._id,
        assignedWorkerId: workerUser._id,
        assignedBy: citizenUser._id,
        instructions: 'Repair broken footpath stone',
        department: 'Roads & Infrastructure',
        status: 'work_completed',
        scheduledDate: new Date()
      });

      const resolution = await Resolution.create({
        incidentId: incident._id,
        assignmentId: assignment._id,
        submittedBy: workerUser._id,
        summary: 'Repaired broken footpath stone with cement mortar',
        verificationStatus: 'verified',
        verifiedBy: citizenUser._id,
        closureStatus: 'open',
        citizenFeedback: { status: 'pending' },
        currentSubmission: {
          summary: 'Repaired broken footpath stone with cement mortar',
          beforeImages: [{ url: '/img/before.jpg', filename: 'before.jpg' }],
          afterImages: [{ url: '/img/after.jpg', filename: 'after.jpg' }]
        }
      });

      // 3. Citizen requests confirmation code in portal
      const resOtp = await request(app)
        .post(`/api/resolutions/${resolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resOtp.status).toBe(200);
      expect(resOtp.body.success).toBe(true);
      expect(resOtp.body.data.isDevMode).toBe(true);
      expect(resOtp.body.data.devOtpCode).toMatch(/^\d{6}$/);
      expect(resOtp.body.message).toMatch(/DEMO ONLY — simulated verification code generated \(no SMS was sent\)/i);

      const repairOtpCode = resOtp.body.data.devOtpCode;

      // 4. Assigned worker confirms on-site using citizen-presented code
      const resConfirm = await request(app)
        .post(`/api/resolutions/${resolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          otpCode: repairOtpCode,
          comments: 'Citizen inspected pavement on-site and confirmed resolution'
        });

      expect(resConfirm.status).toBe(200);
      expect(resConfirm.body.success).toBe(true);
      expect(resConfirm.body.data.resolution.closureStatus).toBe('closed');
      expect(resConfirm.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(resConfirm.body.data.resolution.citizenFeedback.confirmationMethod).toBe('worker_presented_code');

      // 5. Verify single-use: Reusing the code fails
      const resReuse = await request(app)
        .post(`/api/resolutions/${resolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          otpCode: repairOtpCode,
          comments: 'Attempting code reuse'
        });
      expect([400, 409]).toContain(resReuse.status);
    });

    it('returns 503 SMS_UNAVAILABLE with fallbackAllowed for non-allowlisted citizen in production', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ENABLE_DEPLOYED_DEMO_OTP = 'true';
      process.env.DEMO_OTP_ALLOWLIST = '+919999988888,citizen.demo@example.com';

      // Citizen NOT in allowlist
      const otherCitizen = await User.create({
        name: 'Other Non-Demo Citizen',
        email: 'other.citizen@example.com',
        mobileNumber: '+919222233333',
        password: 'Password123',
        role: 'citizen',
        isActive: true
      });
      const resLogin = await request(app).post('/api/auth/login').send({
        email: 'other.citizen@example.com',
        password: 'Password123'
      });
      expect(resLogin.status).toBe(200);
      const otherToken = resLogin.body.data.token;

      const otherReport = await Report.create({
        userId: otherCitizen._id,
        referenceId: 'CS-20261018-R888',
        title: 'Street garbage overflow',
        description: 'Report by other citizen',
        category: 'garbage',
        location: {
          address: 'Market Street',
          coordinates: { latitude: 12.9716, longitude: 77.5946 },
          geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
        },
        status: 'in_progress'
      });

      const incident = await Incident.create({
        referenceId: 'INC-2026-8888',
        title: 'Garbage cleanup',
        description: 'Trash bins emptied and area cleared',
        category: 'garbage',
        assignedDepartment: 'Solid Waste Management',
        status: 'resolved',
        priority: 'medium',
        location: {
          address: 'Market Street',
          coordinates: { latitude: 12.9716, longitude: 77.5946 },
          geo: { type: 'Point', coordinates: [77.5946, 12.9716] }
        },
        primaryReportId: otherReport._id,
        reportIds: [otherReport._id],
        createdBy: otherCitizen._id,
        resolvedAt: new Date()
      });

      otherReport.incidentId = incident._id;
      await otherReport.save();

      const assignment = await Assignment.create({
        assignmentReferenceId: 'WO-2026-8888',
        incidentId: incident._id,
        assignedWorkerId: otherCitizen._id,
        assignedBy: otherCitizen._id,
        instructions: 'Clear trash bins',
        department: 'Solid Waste Management',
        status: 'work_completed',
        scheduledDate: new Date()
      });

      const resolution = await Resolution.create({
        incidentId: incident._id,
        assignmentId: assignment._id,
        submittedBy: otherCitizen._id,
        summary: 'Cleared overflowed garbage bins and disinfected area',
        verificationStatus: 'verified',
        closureStatus: 'open',
        citizenFeedback: { status: 'pending' },
        currentSubmission: {
          summary: 'Cleared overflowed garbage bins and disinfected area',
          beforeImages: [{ url: '/img/before.jpg', filename: 'before.jpg' }],
          afterImages: [{ url: '/img/after.jpg', filename: 'after.jpg' }]
        }
      });

      // Request confirmation OTP for non-allowlisted citizen
      const resOtp = await request(app)
        .post(`/api/resolutions/${resolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${otherToken}`);

      expect(resOtp.status).toBe(200);
      expect(resOtp.body.success).toBe(false);
      expect(resOtp.body.code).toBe('SMS_UNAVAILABLE');
      expect(resOtp.body.data.fallbackAllowed).toBe(true);
      expect(resOtp.body.data.devOtpCode).toBeUndefined();
      expect(resOtp.body.data.isDevMode).toBe(false);

      // Non-allowlisted citizen can still confirm directly using authenticated session without code
      const resConfirm = await request(app)
        .post(`/api/resolutions/${resolution._id}/confirm`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({
          feedbackRating: 4,
          comments: 'Confirmed via authenticated session without SMS delivery'
        });

      expect(resConfirm.status).toBe(200);
      expect(resConfirm.body.data.resolution.closureStatus).toBe('closed');
      expect(resConfirm.body.data.resolution.citizenFeedback.confirmationMethod).toBe('direct_authenticated');
    });
  });
});
