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
  sendOtp,
  getLastSentOtpForTest,
  clearTestOtpStore,
  setDeliveryAdapter,
  resetDeliveryAdapter
} = require('../src/services/otpService');
const { deriveCitizenLifecycle } = require('../src/utils/lifecycleProjection');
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

describe('Phase F — Citizen Repair Confirmation, Feedback & Reopening Suite', () => {
  let citizenUser, citizenToken;
  let unrelatedCitizen, unrelatedCitizenToken;
  let workerUser, workerToken;
  let supervisorUser, supervisorToken;
  let authorityUser, authorityToken;
  let testReport, testIncident, testAssignment, testResolution;

  beforeEach(async () => {
    // 1. Citizen (Report Owner)
    citizenUser = await User.create({
      name: 'Ramesh Citizen',
      email: 'ramesh.citizen@example.com',
      mobileNumber: '+919876543210',
      password: 'Password123',
      role: 'citizen'
    });
    const resCit = await request(app).post('/api/auth/login').send({
      email: 'ramesh.citizen@example.com',
      password: 'Password123'
    });
    citizenToken = resCit.body.data.token;

    // 2. Unrelated Citizen
    unrelatedCitizen = await User.create({
      name: 'Pooja Neighbor',
      email: 'pooja.neighbor@example.com',
      mobileNumber: '+919876543211',
      password: 'Password123',
      role: 'citizen'
    });
    const resUnrelated = await request(app).post('/api/auth/login').send({
      email: 'pooja.neighbor@example.com',
      password: 'Password123'
    });
    unrelatedCitizenToken = resUnrelated.body.data.token;

    // 3. Field Worker
    workerUser = await User.create({
      name: 'Suresh Fieldworker',
      email: 'suresh.worker@cityworks.gov',
      mobileNumber: '+919876543220',
      password: 'Password123',
      role: 'field_worker',
      workerId: 'WRK-2026-0099',
      approvalStatus: 'approved'
    });
    const resWorker = await request(app).post('/api/auth/login').send({
      email: 'suresh.worker@cityworks.gov',
      password: 'Password123'
    });
    workerToken = resWorker.body.data.token;

    // 4. Supervisor
    supervisorUser = await User.create({
      name: 'Kavitha Supervisor',
      email: 'kavitha.supervisor@cityworks.gov',
      password: 'Password123',
      role: 'supervisor'
    });
    const resSup = await request(app).post('/api/auth/login').send({
      email: 'kavitha.supervisor@cityworks.gov',
      password: 'Password123'
    });
    supervisorToken = resSup.body.data.token;

    // 5. Municipal Authority
    authorityUser = await User.create({
      name: 'Anand Authority',
      email: 'anand.authority@cityworks.gov',
      password: 'Password123',
      role: 'authority',
      department: 'Road Infrastructure'
    });
    const resAuth = await request(app).post('/api/auth/login').send({
      email: 'anand.authority@cityworks.gov',
      password: 'Password123'
    });
    authorityToken = resAuth.body.data.token;

    // 6. Test Report
    testReport = await Report.create({
      userId: citizenUser._id,
      referenceId: 'CS-20261018-R101',
      title: 'Pothole on 80ft Road',
      description: 'Dangerous pothole near the intersection',
      category: 'roads',
      location: {
        address: '80ft Road, Koramangala 4th Block',
        coordinates: { latitude: 12.9345, longitude: 77.6255 },
        geo: { type: 'Point', coordinates: [77.6255, 12.9345] }
      },
      status: 'in_progress'
    });

    // 7. Test Incident (already marked resolved after supervisor verification)
    testIncident = await Incident.create({
      referenceId: 'INC-2026-0888',
      title: 'Pothole cluster on 80ft Road',
      category: 'roads',
      status: 'resolved',
      priority: 'high',
      location: {
        address: '80ft Road, Koramangala 4th Block',
        coordinates: { latitude: 12.9345, longitude: 77.6255 },
        geo: { type: 'Point', coordinates: [77.6255, 12.9345] }
      },
      primaryReportId: testReport._id,
      reportIds: [testReport._id],
      assignedDepartment: 'Road Infrastructure',
      createdBy: authorityUser._id,
      resolvedAt: new Date()
    });

    testReport.incidentId = testIncident._id;
    await testReport.save();

    // 8. Test Assignment
    testAssignment = await Assignment.create({
      assignmentReferenceId: 'ASN-2026-0888',
      incidentId: testIncident._id,
      department: 'Road Infrastructure',
      assignedWorkerId: workerUser._id,
      assignedBy: supervisorUser._id,
      instructions: 'Compact and pave pothole with bitumen',
      priority: 'high',
      status: 'work_completed',
      scheduledDate: new Date()
    });

    // 9. Verified Resolution
    testResolution = await Resolution.create({
      incidentId: testIncident._id,
      assignmentId: testAssignment._id,
      submittedBy: workerUser._id,
      summary: 'Filled pothole with hot mix asphalt and rolled flush with road grade.',
      beforeImages: [
        {
          url: '/api/assignments/ASN-2026-0888/evidence/before.webp',
          filename: 'before.webp',
          mimeType: 'image/webp',
          size: 154200
        }
      ],
      afterImages: [
        {
          url: '/api/assignments/ASN-2026-0888/evidence/after.webp',
          filename: 'after.webp',
          mimeType: 'image/webp',
          size: 182300
        }
      ],
      verificationStatus: 'verified',
      verifiedBy: supervisorUser._id,
      verifiedAt: new Date(),
      verificationNotes: 'Inspected on-site; road surface restored.',
      closureStatus: 'open',
      citizenFeedback: {
        status: 'pending'
      }
    });
  });

  describe('1. Citizen Repair Confirmation with Direct Authenticated Session', () => {
    it('successfully confirms resolution with rating and comments, closing resolution', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          feedbackRating: 5,
          comments: 'Road surface is completely smooth now. Excellent job!'
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolution.closureStatus).toBe('closed');
      expect(res.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(res.body.data.resolution.citizenFeedback.feedbackRating).toBe(5);
      expect(res.body.data.resolution.citizenFeedback.comments).toBe('Road surface is completely smooth now. Excellent job!');
      expect(res.body.data.resolution.citizenFeedback.confirmationMethod).toBe('direct_authenticated');

      // Verify IncidentAudit entries
      const audits = await IncidentAudit.find({ incidentId: testIncident._id }).sort({ timestamp: -1 });
      const confirmAudit = audits.find((a) => a.action === 'citizen_confirmed');
      expect(confirmAudit).toBeDefined();
      expect(confirmAudit.actorId.toString()).toBe(citizenUser._id.toString());
      expect(confirmAudit.actorRole).toBe('citizen');
      expect(confirmAudit.afterState.confirmationMethod).toBe('direct_authenticated');

      // Verify Persisted Notifications delivered to supervisor and worker
      const supervisorNotif = await Notification.findOne({
        recipient: supervisorUser._id,
        type: 'resolution_confirmed'
      });
      expect(supervisorNotif).toBeDefined();
      expect(supervisorNotif.message).toMatch(/confirmed/i);

      const workerNotif = await Notification.findOne({
        recipient: workerUser._id,
        type: 'resolution_confirmed'
      });
      expect(workerNotif).toBeDefined();
      expect(workerNotif.message).toMatch(/confirmed your repair work/i);
    });

    it('rejects confirmation rating outside 1 to 5', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          feedbackRating: 6
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/between 1 and 5/i);
    });

    it('rejects confirmation if resolution is already closed with 409 Conflict', async () => {
      // First confirmation succeeds
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ feedbackRating: 4 });

      // Second confirmation attempts duplicate
      const resDuplicate = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ feedbackRating: 5 });

      expect(resDuplicate.statusCode).toBe(409);
      expect(resDuplicate.body.error).toMatch(/already closed|already been submitted/i);
    });
  });

  describe('2. Separate Repair Confirmation OTP Lifecycle & Isolation', () => {
    it('requests repair confirmation OTP with strictly isolated purpose repair_confirmation', async () => {
      const resOtp = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resOtp.statusCode).toBe(200);
      expect(resOtp.body.success).toBe(true);
      expect(resOtp.body.data.deliveryChannel).toBe('sms');

      // Verify in DB that OTP was created with purpose repair_confirmation
      const otpDoc = await Otp.findOne({
        identifier: citizenUser.mobileNumber.toLowerCase(),
        purpose: 'repair_confirmation'
      });
      expect(otpDoc).toBeDefined();
      expect(otpDoc.purpose).toBe('repair_confirmation');
      expect(otpDoc.consumed).toBe(false);

      // Verify getLastSentOtpForTest retrieves the code
      const sentCode = getLastSentOtpForTest(citizenUser.mobileNumber, 'repair_confirmation');
      expect(sentCode).toBeDefined();
      expect(sentCode).toMatch(/^\d{6}$/);

      // Confirm with the OTP code
      const resConfirm = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          feedbackRating: 5,
          comments: 'Verified via OTP',
          otpCode: sentCode
        });

      expect(resConfirm.statusCode).toBe(200);
      expect(resConfirm.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(resConfirm.body.data.resolution.citizenFeedback.confirmationMethod).toBe('otp_verified');

      // Verify OTP is now consumed
      const refreshedOtp = await Otp.findById(otpDoc._id);
      expect(refreshedOtp.consumed).toBe(true);
    });

    it('rejects an incorrect OTP code and decrements attempt counter', async () => {
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);

      const resFail = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          feedbackRating: 4,
          otpCode: '000000'
        });

      expect(resFail.statusCode).toBe(400);
      expect(resFail.body.error).toMatch(/incorrect verification code/i);

      // Verify resolution remains open and unconfirmed
      const resDoc = await Resolution.findById(testResolution._id);
      expect(resDoc.closureStatus).toBe('open');
      expect(resDoc.citizenFeedback.status).toBe('pending');
    });

    it('NEVER allows a worker registration OTP to confirm a repair (strict purpose isolation)', async () => {
      // Simulate an active worker registration OTP for the citizen's mobile number
      await sendOtp(citizenUser.mobileNumber, 'worker_verification');

      const workerOtpCode = getLastSentOtpForTest(citizenUser.mobileNumber, 'worker_verification');
      expect(workerOtpCode).toBeDefined();

      // Citizen attempts to confirm repair using the worker registration OTP
      const resCrossConfirm = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          feedbackRating: 5,
          otpCode: workerOtpCode
        });

      // Must be rejected because no active repair_confirmation OTP exists for this code
      expect(resCrossConfirm.statusCode).toBe(400);
      expect(resCrossConfirm.body.error).toMatch(/no active verification code found/i);

      // Verify resolution remains unconfirmed
      const resDoc = await Resolution.findById(testResolution._id);
      expect(resDoc.closureStatus).toBe('open');
    });

    it('enforces 60-second resend cooldown on confirmation OTP requests', async () => {
      // First request
      const res1 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(res1.statusCode).toBe(200);

      // Immediate second request
      const res2 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(res2.statusCode).toBe(429);
      expect(res2.body.error).toMatch(/please wait/i);
    });
  });

  describe('3. Truthful SMS Unavailability Handling & Graceful Fallback', () => {
    it('returns 503 SMS_UNAVAILABLE with fallbackAllowed true when delivery adapter fails', async () => {
      // Mock unconfigured SMS provider in production
      setDeliveryAdapter({
        deliver: async () => {
          const err = new Error('SMS delivery service is currently unavailable. No approved production SMS delivery provider is configured.');
          err.statusCode = 503;
          throw err;
        }
      });

      const resOtp = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);

      expect(resOtp.statusCode).toBe(200);
      expect(resOtp.body.success).toBe(false);
      expect(resOtp.body.code).toBe('SMS_UNAVAILABLE');
      expect(resOtp.body.data.fallbackAllowed).toBe(true);

      // Citizen proceeds safely via authenticated session without OTP
      const resConfirm = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          feedbackRating: 5,
          comments: 'Confirmed directly without SMS delivery'
        });

      expect(resConfirm.statusCode).toBe(200);
      expect(resConfirm.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(resConfirm.body.data.resolution.citizenFeedback.confirmationMethod).toBe('direct_authenticated');
    });
  });

  describe('4. Citizen Dispute Workflow', () => {
    it('disputes verified resolution, transitioning incident back to investigating', async () => {
      const resDispute = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          disputeReason: 'The pothole was filled with loose gravel and washed away with light rain.'
        });

      expect(resDispute.statusCode).toBe(200);
      expect(resDispute.body.success).toBe(true);
      expect(resDispute.body.data.resolution.citizenFeedback.status).toBe('disputed');
      expect(resDispute.body.data.incident.status).toBe('investigating');

      // Verify incident state in database
      const refreshedIncident = await Incident.findById(testIncident._id);
      expect(refreshedIncident.status).toBe('investigating');
      expect(refreshedIncident.reopenCount).toBe(1);
      expect(refreshedIncident.reopenReason).toBe('The pothole was filled with loose gravel and washed away with light rain.');
      expect(refreshedIncident.lastReopenedBy.toString()).toBe(citizenUser._id.toString());

      // Verify IncidentAudit
      const audit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'citizen_disputed'
      });
      expect(audit).toBeDefined();
      expect(audit.actorId.toString()).toBe(citizenUser._id.toString());
      expect(audit.reason).toMatch(/washed away/i);

      // Verify Persisted Notifications: supervisor, authority, worker
      const supNotif = await Notification.findOne({
        recipient: supervisorUser._id,
        type: 'resolution_disputed'
      });
      expect(supNotif).toBeDefined();
      expect(supNotif.priority).toBe('high');

      const authNotif = await Notification.findOne({
        recipient: authorityUser._id,
        type: 'resolution_disputed'
      });
      expect(authNotif).toBeDefined();

      const workerNotif = await Notification.findOne({
        recipient: workerUser._id,
        type: 'resolution_disputed'
      });
      expect(workerNotif).toBeDefined();
      expect(workerNotif.title).toMatch(/Repair Follow-up/i);
    });

    it('rejects dispute reason shorter than 10 characters', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          disputeReason: 'Bad fix'
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/at least 10 characters/i);
    });
  });

  describe('5. Controlled Reopening Workflow for Closed Resolutions', () => {
    beforeEach(async () => {
      // Mark resolution as confirmed & closed initially
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ feedbackRating: 4, comments: 'Initial fix was confirmed.' });
    });

    it('reopens a closed resolution, increments reopenCount, and transitions incident to investigating', async () => {
      const resReopen = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          reopenReason: 'After two weeks of traffic, the patch sank by 2 inches and cracked.'
        });

      expect(resReopen.statusCode).toBe(200);
      expect(resReopen.body.success).toBe(true);
      expect(resReopen.body.data.resolution.citizenFeedback.status).toBe('reopened');
      expect(resReopen.body.data.incident.status).toBe('investigating');
      expect(resReopen.body.data.incident.reopenCount).toBe(1);

      // Verify Incident in DB
      const refreshedInc = await Incident.findById(testIncident._id);
      expect(refreshedInc.status).toBe('investigating');
      expect(refreshedInc.reopenCount).toBe(1);
      expect(refreshedInc.lastReopenedBy.toString()).toBe(citizenUser._id.toString());

      // Verify Audit record
      const audit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'incident_reopened'
      });
      expect(audit).toBeDefined();
      expect(audit.actorRole).toBe('citizen');
      expect(audit.reason).toMatch(/patch sank by 2 inches/i);

      // Verify Persisted Notifications: supervisor, authority, worker
      const supNotif = await Notification.findOne({
        recipient: supervisorUser._id,
        type: 'incident_reopened'
      });
      expect(supNotif).toBeDefined();

      const workerNotif = await Notification.findOne({
        recipient: workerUser._id,
        type: 'incident_reopened'
      });
      expect(workerNotif).toBeDefined();
    });

    it('enforces maximum rate limit of 3 reopenings and rejects the 4th with 409 Conflict', async () => {
      // Reopen 1
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reopenReason: 'First recurrence: patch cracked and water accumulated.' });

      // Supervisor resolves again
      await Incident.findByIdAndUpdate(testIncident._id, { $set: { status: 'resolved' } });

      // Reopen 2
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reopenReason: 'Second recurrence: bitumen peeled off completely.' });

      // Supervisor resolves again
      await Incident.findByIdAndUpdate(testIncident._id, { $set: { status: 'resolved' } });

      // Reopen 3
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reopenReason: 'Third recurrence: gravel scattered across both lanes.' });

      // Verify reopenCount is 3
      const incAfter3 = await Incident.findById(testIncident._id);
      expect(incAfter3.reopenCount).toBe(3);

      // Supervisor resolves again
      await Incident.findByIdAndUpdate(testIncident._id, { $set: { status: 'resolved' } });

      // Attempt 4th reopening
      const res4 = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reopenReason: 'Fourth recurrence: problem still persists.' });

      expect(res4.statusCode).toBe(409);
      expect(res4.body.error).toMatch(/maximum reopening limit reached/i);
    });

    it('rejects reopening if incident is already active under investigation with 409 Conflict', async () => {
      // Reopen once -> incident is investigating
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reopenReason: 'First recurrence: patch cracked and water accumulated.' });

      // Concurrent or duplicate reopen attempt while already investigating
      const resDup = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reopenReason: 'Duplicate click attempting to reopen again.' });

      expect(resDup.statusCode).toBe(409);
      expect(resDup.body.error).toMatch(/already active/i);
    });
  });

  describe('6. Authorization & RBAC Invariants', () => {
    it('forbids unrelated citizen who does not own a report from confirming resolution', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${unrelatedCitizenToken}`)
        .send({ feedbackRating: 5 });

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toMatch(/do not own a report/i);
    });

    it('forbids field worker from disputing or reopening resolutions', async () => {
      const resDispute = await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ disputeReason: 'Worker attempting dispute' });

      expect(resDispute.statusCode).toBe(403);

      const resReopen = await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ reopenReason: 'Worker attempting reopen' });

      expect(resReopen.statusCode).toBe(403);
    });

    it('forbids non-owner citizen from requesting confirmation OTP', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${unrelatedCitizenToken}`);

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toMatch(/do not own a report/i);
    });
  });

  describe('7. Lifecycle Projection Integration', () => {
    it('projects Under Re-investigation when incident is investigating and resolution is disputed', () => {
      const projection = deriveCitizenLifecycle(
        testReport,
        { ...testIncident.toObject(), status: 'investigating', reopenCount: 1 },
        testAssignment,
        { ...testResolution.toObject(), citizenFeedback: { status: 'disputed' } }
      );

      expect(projection.step).toBe(2);
      expect(projection.status).toBe('under_review');
      expect(projection.label).toBe('Under Re-investigation');
      expect(projection.badgeVariant).toBe('warning');
    });

    it('projects Under Re-investigation when incident is investigating and resolution is reopened', () => {
      const projection = deriveCitizenLifecycle(
        testReport,
        { ...testIncident.toObject(), status: 'investigating', reopenCount: 1 },
        testAssignment,
        { ...testResolution.toObject(), citizenFeedback: { status: 'reopened' } }
      );

      expect(projection.step).toBe(2);
      expect(projection.status).toBe('under_review');
      expect(projection.label).toBe('Under Re-investigation');
      expect(projection.badgeVariant).toBe('warning');
    });

    it('projects Resolved & Closed when resolution is confirmed and closureStatus is closed', () => {
      const projection = deriveCitizenLifecycle(
        testReport,
        testIncident,
        testAssignment,
        {
          ...testResolution.toObject(),
          closureStatus: 'closed',
          citizenFeedback: { status: 'confirmed' }
        }
      );

      expect(projection.step).toBe(4);
      expect(projection.status).toBe('resolved');
      expect(projection.label).toBe('Resolved & Closed');
      expect(projection.badgeVariant).toBe('success');
    });
  });

  describe('8. Worker-Presented Citizen Confirmation Code Workflow & Active Assignment Integrity', () => {
    it('allows assigned field worker to confirm repair using citizen-presented OTP code', async () => {
      // 1. Citizen requests confirmation code
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);

      const citizenOtp = getLastSentOtpForTest(citizenUser.mobileNumber, 'repair_confirmation');
      expect(citizenOtp).toBeDefined();

      // 2. Assigned field worker presents the citizen's code on-site via /worker-confirm
      const resConfirm = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({
          otpCode: citizenOtp,
          comments: 'Inspected with citizen Ramesh on-site'
        });

      expect(resConfirm.statusCode).toBe(200);
      expect(resConfirm.body.data.resolution.citizenFeedback.status).toBe('confirmed');
      expect(resConfirm.body.data.resolution.citizenFeedback.confirmationMethod).toBe('worker_presented_code');
      expect(resConfirm.body.data.resolution.closureStatus).toBe('closed');

      // 3. Verify IncidentAudit entry records worker presentation
      const audit = await IncidentAudit.findOne({
        incidentId: testIncident._id,
        action: 'citizen_confirmed'
      }).sort({ timestamp: -1 });
      expect(audit).toBeDefined();
      expect(audit.actorRole).toBe('field_worker');
      expect(audit.reason).toMatch(/Inspected with citizen Ramesh on-site/i);

      // 4. Verify notification is sent to reporting citizen
      const citizenNotif = await Notification.findOne({
        recipient: citizenUser._id,
        type: 'resolution_confirmed'
      });
      expect(citizenNotif).toBeDefined();
    });

    it('rejects field worker attempting to call citizen-only /confirm route with 403 Forbidden', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirm`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ comments: 'Trying citizen route' });

      expect(res.statusCode).toBe(403);
    });

    it('rejects worker confirmation when OTP code is missing with 400 Bad Request', async () => {
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${workerToken}`)
        .send({ comments: 'Attempting confirmation without code' });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/verification code provided by citizen is required/i);
    });

    it('forbids unassigned field worker from confirming repair even with OTP code (403)', async () => {
      // 1. Generate code for citizen
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/confirmation-otp`)
        .set('Authorization', `Bearer ${citizenToken}`);
      const citizenOtp = getLastSentOtpForTest(citizenUser.mobileNumber, 'repair_confirmation');

      // 2. Create another worker
      const otherWorker = await User.create({
        name: 'Gopal OtherWorker',
        email: 'gopal.other@cityworks.gov',
        password: 'Password123',
        role: 'field_worker',
        workerId: 'WRK-2026-0888',
        approvalStatus: 'approved'
      });
      const resLogin = await request(app).post('/api/auth/login').send({
        email: 'gopal.other@cityworks.gov',
        password: 'Password123'
      });
      const otherToken = resLogin.body.data.token;

      // 3. Unassigned worker attempts to confirm
      const res = await request(app)
        .post(`/api/resolutions/${testResolution._id}/worker-confirm`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ otpCode: citizenOtp });

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toMatch(/only the assigned field worker/i);
    });

    it('clears activeAssignmentId on Incident when disputed or reopened to avoid falsely active completed assignment', async () => {
      // Ensure incident starts with activeAssignmentId set to testAssignment
      await Incident.findByIdAndUpdate(testIncident._id, { $set: { activeAssignmentId: testAssignment._id } });

      // Citizen disputes -> activeAssignmentId must be cleared to null
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/dispute`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ disputeReason: 'Pothole patch broke down after heavy trucks passed.' });

      const incAfterDispute = await Incident.findById(testIncident._id);
      expect(incAfterDispute.status).toBe('investigating');
      expect(incAfterDispute.activeAssignmentId).toBeNull();

      // Reset to resolved and activeAssignmentId set for reopen test
      await Incident.findByIdAndUpdate(testIncident._id, {
        $set: { status: 'resolved', activeAssignmentId: testAssignment._id }
      });
      await Resolution.findByIdAndUpdate(testResolution._id, {
        $set: { closureStatus: 'closed', 'citizenFeedback.status': 'confirmed' }
      });

      // Citizen reopens -> activeAssignmentId must be cleared to null
      await request(app)
        .post(`/api/resolutions/${testResolution._id}/reopen`)
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ reopenReason: 'Defect recurred in exactly the same spot.' });

      const incAfterReopen = await Incident.findById(testIncident._id);
      expect(incAfterReopen.status).toBe('investigating');
      expect(incAfterReopen.activeAssignmentId).toBeNull();
    });
  });
});
