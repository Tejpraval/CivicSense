const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Incident = require('../src/models/Incident');
const Report = require('../src/models/Report');
const Assignment = require('../src/models/Assignment');
const Resolution = require('../src/models/Resolution');
const Notification = require('../src/models/Notification');
const IncidentAudit = require('../src/models/IncidentAudit');
const Otp = require('../src/models/Otp');
const {
  setDeliveryAdapter,
  resetDeliveryAdapter,
  clearTestOtpStore
} = require('../src/services/otpService');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  clearTestOtpStore();
  resetDeliveryAdapter();
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('Citizen Repair Confirmation Code End-to-End Workflow & Security Suite', () => {
  let citizenUser, citizenToken;
  let unrelatedCitizen, unrelatedCitizenToken;
  let assignedWorker, assignedWorkerToken;
  let unassignedWorker, unassignedWorkerToken;
  let supervisorUser, supervisorToken;
  let testIncident, testReport, testAssignment, testResolution;

  beforeEach(async () => {
    // 1. Reporting Citizen
    citizenUser = await User.create({
      name: 'Priya Sharma',
      email: 'priya.sharma@example.com',
      mobileNumber: '+919876543210',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'priya.sharma@example.com',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    // 2. Unrelated Citizen (does not own report)
    unrelatedCitizen = await User.create({
      name: 'Vikram Singh',
      email: 'vikram.singh@example.com',
      mobileNumber: '+919876543211',
      password: 'Password123',
      role: 'citizen'
    });
    const resUnrel = await request(app).post('/api/auth/login').send({
      email: 'vikram.singh@example.com',
      password: 'Password123'
    });
    unrelatedCitizenToken = resUnrel.body.data.token;

    // 3. Assigned Field Worker
    assignedWorker = await User.create({
      name: 'Ravi Kumar',
      email: 'ravi.worker@cityworks.gov',
      mobileNumber: '+919876543220',
      password: 'Password123',
      role: 'field_worker',
      workerId: 'WRK-2026-1011',
      approvalStatus: 'approved'
    });
    const resWrk = await request(app).post('/api/auth/login').send({
      email: 'ravi.worker@cityworks.gov',
      password: 'Password123'
    });
    assignedWorkerToken = resWrk.body.data.token;

    // 4. Unassigned Field Worker
    unassignedWorker = await User.create({
      name: 'Amit Patel',
      email: 'amit.worker@cityworks.gov',
      mobileNumber: '+919876543221',
      password: 'Password123',
      role: 'field_worker',
      workerId: 'WRK-2026-1012',
      approvalStatus: 'approved'
    });
    const resUnassignedWrk = await request(app).post('/api/auth/login').send({
      email: 'amit.worker@cityworks.gov',
      password: 'Password123'
    });
    unassignedWorkerToken = resUnassignedWrk.body.data.token;

    // 5. Municipal Supervisor
    supervisorUser = await User.create({
      name: 'Deepa Verma',
      email: 'deepa.supervisor@cityworks.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'deepa.supervisor@cityworks.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    // 6. Report
    testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: 'CS-20261019-R001',
      title: 'Water pipe leak on Main Street',
      description: 'Clean water gushing on the road',
      category: 'water',
      location: {
        address: 'Main Street, Block 2',
        coordinates: { latitude: 12.93, longitude: 77.62 },
        geo: { type: 'Point', coordinates: [77.62, 12.93] }
      },
      status: 'in_progress'
    });

    // 7. Incident
    testIncident = await Incident.create({
      referenceId: 'INC-2026-1001',
      title: 'Water pipe leak on Main Street',
      category: 'water',
      status: 'in_progress',
      priority: 'high',
      location: {
        address: 'Main Street, Block 2',
        coordinates: { latitude: 12.93, longitude: 77.62 },
        geo: { type: 'Point', coordinates: [77.62, 12.93] }
      },
      primaryReportId: testReport._id,
      reportIds: [testReport._id],
      assignedDepartment: 'Water Supply & Sewerage',
      createdBy: supervisorUser._id
    });

    testReport.incidentId = testIncident._id;
    await testReport.save();

    // 8. Assignment
    testAssignment = await Assignment.create({
      assignmentReferenceId: 'ASN-2026-1001',
      incidentId: testIncident._id,
      department: 'Water Supply & Sewerage',
      assignedWorkerId: assignedWorker._id,
      assignedBy: supervisorUser._id,
      instructions: 'Repair leaking municipal water valve',
      priority: 'high',
      status: 'work_completed',
      scheduledDate: new Date()
    });

    // 9. Submitted Resolution (pending supervisor verification)
    testResolution = await Resolution.create({
      incidentId: testIncident._id,
      assignmentId: testAssignment._id,
      submittedBy: assignedWorker._id,
      summary: 'Replaced cracked union pipe and sealed with waterproof gasket.',
      beforeImages: [{ url: '/api/resolutions/test/images/before.webp', filename: 'before.webp' }],
      afterImages: [{ url: '/api/resolutions/test/images/after.webp', filename: 'after.webp' }],
      verificationStatus: 'pending_supervisor',
      closureStatus: 'open',
      citizenFeedback: { status: 'pending' }
    });
  });

  describe('1. Code Generation after Supervisor Verification', () => {
    it('automatically generates and activates a secure 6-digit confirmation code upon supervisor verification', async () => {
      // Supervisor verifies resolution
      const resVerify = await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Excellent repair work, verified and approved.' });

      expect(resVerify.statusCode).toBe(200);
      expect(resVerify.body.data.resolution.verificationStatus).toBe('verified');
      expect(resVerify.body.data.incident.status).toBe('resolved');

      // Verify in DB that an encrypted repairConfirmation record exists on Resolution
      const updatedResolution = await Resolution.findById(testResolution._id);
      expect(updatedResolution.repairConfirmation).toBeDefined();
      expect(updatedResolution.repairConfirmation.codeEncrypted).toBeDefined();
      expect(typeof updatedResolution.repairConfirmation.codeEncrypted).toBe('string');
      // Must NOT store plaintext 6-digit code
      expect(updatedResolution.repairConfirmation.codeEncrypted).not.toMatch(/^\d{6}$/);

      // Verify in DB that an Otp record with purpose 'repair_confirmation' exists with bcrypt hash
      const otpDoc = await Otp.findOne({
        identifier: citizenUser.mobileNumber.toLowerCase(),
        purpose: 'repair_confirmation',
        consumed: false
      });
      expect(otpDoc).toBeDefined();
      expect(otpDoc.purpose).toBe('repair_confirmation');
      expect(otpDoc.otpHash).toBeDefined();
      // Must be a bcrypt hash ($2a$ or $2b$)
      expect(otpDoc.otpHash).toMatch(/^\$2[ab]\$/);
      // Plaintext must never be stored in Otp record
      expect(otpDoc.otpHash).not.toMatch(/^\d{6}$/);
    });
  });

  describe('2. Authorized Citizen Retrieval & Portal Visibility', () => {
    beforeEach(async () => {
      // Complete supervisor verification
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Verified' });
    });

    it('allows reporting citizen to retrieve the 6-digit confirmation code via report detail endpoint', async () => {
      const res = await request(app)
        .get(`/api/resolutions/report/${testReport._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution).toBeDefined();
      expect(res.body.data.resolution.confirmationCode).toBeDefined();
      expect(res.body.data.resolution.confirmationCode).toMatch(/^\d{6}$/);
      // Internal encrypted ciphertext must NOT be exposed
      expect(res.body.data.resolution.repairConfirmation).toBeUndefined();
    });

    it('allows reporting citizen to retrieve the 6-digit code via resolution detail endpoint', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.data.resolution.confirmationCode).toBeDefined();
      expect(res.body.data.resolution.confirmationCode).toMatch(/^\d{6}$/);
      expect(res.body.data.resolution.repairConfirmation).toBeUndefined();
    });

    it('provides the confirmation code even when SMS provider is unconfigured (SMS_UNAVAILABLE fallback)', async () => {
      // Mock SMS delivery failure (production without SMS provider)
      setDeliveryAdapter({
        deliver: async () => {
          const err = new Error('SMS delivery service is currently unavailable. No approved production SMS delivery provider is configured.');
          err.statusCode = 503;
          throw err;
        }
      });

      // Clear 60s cooldown from auto-generation during supervisor verification
      await Otp.updateMany(
        { identifier: citizenUser.mobileNumber.toLowerCase(), purpose: 'repair_confirmation' },
        { $set: { resendAvailableAt: new Date(Date.now() - 1000) } }
      );

      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.code).toBe('SMS_UNAVAILABLE');
      expect(res.body.data.fallbackAllowed).toBe(true);
      expect(res.body.data.smsDelivered).toBe(false);
      expect(res.body.data.deliveryChannel).toBe('portal');
      // The 6-digit code MUST be provided in data so the citizen can see it on-site
      expect(res.body.data.confirmationCode).toBeDefined();
      expect(res.body.data.confirmationCode).toMatch(/^\d{6}$/);
    });
  });

  describe('3. Role Isolation: Field Workers and Unrelated Citizens Cannot Access Code', () => {
    beforeEach(async () => {
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Verified' });
    });

    it('NEVER exposes the plaintext confirmation code or encrypted payload to the assigned field worker', async () => {
      const res = await request(app)
        .get(`/api/resolutions/${testResolution._id}`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.data.resolution.confirmationCode).toBeUndefined();
      expect(res.body.data.resolution.repairConfirmation).toBeUndefined();
    });

    it('forbids field worker from requesting the citizen confirmation code (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`);

      expect(res.statusCode).toBe(403);
    });

    it('forbids an unrelated citizen from viewing resolution for a report they do not own (403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/resolutions/report/${testReport._id}`)
        .set('Authorization', `Bearer ${unrelatedCitizenToken}`);

      expect(res.statusCode).toBe(403);
    });

    it('forbids an unrelated citizen from requesting confirmation code for a resolution they do not own (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${unrelatedCitizenToken}`);

      expect(res.statusCode).toBe(403);
    });
  });

  describe('4. Worker Code Submission & Verification Invariants', () => {
    let citizenCode;

    beforeEach(async () => {
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Verified' });

      // Citizen retrieves their code
      const resCit = await request(app)
        .get(`/api/resolutions/report/${testReport._id}`)
        .set('Authorization', `Bearer ${citizenToken}`);
      citizenCode = resCit.body.data.resolution.confirmationCode;
    });

    it('succeeds when assigned worker submits the correct citizen code on-site', async () => {
      const resConfirm = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({
          otpCode: citizenCode,
          comments: 'Inspected with citizen Priya Sharma on-site'
        });

      expect(resConfirm.statusCode).toBe(200);
      expect(resConfirm.body.data.resolution.closureStatus).toBe('closed');
      expect(resConfirm.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(resConfirm.body.data.resolution.citizenFeedback.confirmationMethod).toBe('worker_presented_code');

      // Verify single-use: OTP document is consumed in DB
      const otpDoc = await Otp.findOne({
        identifier: citizenUser.mobileNumber.toLowerCase(),
        purpose: 'repair_confirmation'
      }).sort({ createdAt: -1 });
      expect(otpDoc.consumed).toBe(true);

      // Verify notification sent to reporting citizen
      const notif = await Notification.findOne({
        recipient: citizenUser._id,
        type: 'resolution_confirmed'
      });
      expect(notif).toBeDefined();
    });

    it('rejects an unassigned field worker even if they have the code (403 Forbidden)', async () => {
      const resConfirm = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${unassignedWorkerToken}`)
        .send({
          otpCode: citizenCode,
          comments: 'Unassigned worker trying to confirm'
        });

      expect(resConfirm.statusCode).toBe(403);
      expect(resConfirm.body.error).toMatch(/only the assigned field worker/i);
    });

    it('rejects an incorrect confirmation code and increments attempts', async () => {
      const resFail = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({
          otpCode: '000000',
          comments: 'Wrong code'
        });

      expect(resFail.statusCode).toBe(400);
      expect(resFail.body.error).toMatch(/incorrect verification code/i);

      // Resolution remains open
      const resDoc = await Resolution.findById(testResolution._id);
      expect(resDoc.closureStatus).toBe('open');
      expect(resDoc.citizenFeedback.status).toBe('pending');
    });

    it('locks out verification when 3 incorrect attempts are exceeded (429 Rate Limited)', async () => {
      // 1st failed attempt
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({ otpCode: '111111' });

      // 2nd failed attempt
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({ otpCode: '222222' });

      // 3rd failed attempt (exceeds max attempts)
      const res3 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({ otpCode: '333333' });

      expect(res3.statusCode).toBe(429);
      expect(res3.body.error).toMatch(/maximum attempts exceeded/i);

      // Now even the correct code fails because attempts are exhausted
      const resRetry = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({ otpCode: citizenCode });

      expect(resRetry.statusCode).toBe(400);
      expect(resRetry.body.error).toMatch(/no active verification code found/i);
    });

    it('rejects code reuse after successful verification (single-use enforcement)', async () => {
      // First verification succeeds
      const res1 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({ otpCode: citizenCode });
      expect(res1.statusCode).toBe(200);

      // Second verification with the same code is rejected
      const res2 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({ otpCode: citizenCode });
      expect(res2.statusCode).toBe(400);
    });

    it('rejects expired confirmation codes', async () => {
      // Force expiration in DB
      await Otp.updateMany(
        { identifier: citizenUser.mobileNumber.toLowerCase(), purpose: 'repair_confirmation' },
        { $set: { expiresAt: new Date(Date.now() - 10000) } }
      );

      const resExpired = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${assignedWorkerToken}`)
        .send({ otpCode: citizenCode });

      expect(resExpired.statusCode).toBe(400);
      expect(resExpired.body.error).toMatch(/code has expired/i);
    });
  });

  describe('5. Intact Citizen Direct Confirmation, Ratings & Feedback', () => {
    beforeEach(async () => {
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/verify`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ verificationNotes: 'Verified' });
    });

    it('preserves citizen direct confirmation with 5-star rating and comments', async () => {
      const resConfirm = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          feedbackRating: 5,
          comments: 'Leak fixed completely, water pressure restored!'
        });

      expect(resConfirm.statusCode).toBe(200);
      expect(resConfirm.body.data.resolution.closureStatus).toBe('closed');
      expect(resConfirm.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(resConfirm.body.data.resolution.citizenFeedback.feedbackRating).toBe(5);
      expect(resConfirm.body.data.resolution.citizenFeedback.comments).toBe('Leak fixed completely, water pressure restored!');
      expect(resConfirm.body.data.resolution.citizenFeedback.confirmationMethod).toBe('direct_authenticated');

      // Verify active repair code is cleaned up
      const updatedRes = await Resolution.findById(testResolution._id);
      expect(updatedRes.repairConfirmation.codeEncrypted).toBeNull();
    });
  });
});
