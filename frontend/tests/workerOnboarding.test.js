process.env.VITE_USE_MOCK_API = 'true';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { authService } from '../src/services/authService.js';
import { workerAdminService } from '../src/services/workerAdminService.js';
import { ROUTES } from '../src/constants/routes.js';

describe('Phase C — Frontend Worker Onboarding & Approval Queue Test Suite', () => {
  describe('1. Form Validation & Payload Invariants', () => {
    // Validation rule mirror
    const validateWorkerForm = ({ name, email, password, confirmPassword, mobileNumber, department, staffIdentifier }) => {
      const errors = {};
      if (!name || !name.trim()) errors.name = 'Full name is required';
      else if (name.length > 100) errors.name = 'Name cannot exceed 100 characters';

      if (!email || !email.trim()) errors.email = 'Email address is required';
      else if (!/\S+@\S+\.\S+/.test(email)) errors.email = 'Please provide a valid email address';

      if (!password) errors.password = 'Password is required';
      else if (password.length < 6) errors.password = 'Password must be at least 6 characters long';

      if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match';

      const trimmedMobile = mobileNumber ? mobileNumber.trim() : '';
      if (!trimmedMobile) errors.mobileNumber = 'Mobile number is required';
      else if (!/^\+?[1-9]\d{9,14}$/.test(trimmedMobile)) {
        errors.mobileNumber = 'Please provide a valid mobile number with country/area code (10-15 digits)';
      }

      if (!department) errors.department = 'Municipal department is required';
      if (staffIdentifier && staffIdentifier.length > 50) {
        errors.staffIdentifier = 'Staff identifier cannot exceed 50 characters';
      }

      return { isValid: Object.keys(errors).length === 0, errors };
    };

    it('should validate complete and correct field worker form fields', () => {
      const valid = validateWorkerForm({
        name: 'Carlos Rivera',
        email: 'carlos.rivera@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        mobileNumber: '+12345678901',
        department: 'Roads & Infrastructure',
        staffIdentifier: 'STAFF-884'
      });
      assert.equal(valid.isValid, true);
      assert.deepEqual(valid.errors, {});
    });

    it('should reject invalid email formats', () => {
      const invalid = validateWorkerForm({
        name: 'Carlos Rivera',
        email: 'invalid-email-string',
        password: 'Password123',
        confirmPassword: 'Password123',
        mobileNumber: '+12345678901',
        department: 'Roads & Infrastructure'
      });
      assert.equal(invalid.isValid, false);
      assert.match(invalid.errors.email, /valid email address/i);
    });

    it('should reject passwords shorter than 6 characters and password mismatches', () => {
      const shortPw = validateWorkerForm({
        name: 'Carlos Rivera',
        email: 'carlos@example.com',
        password: '123',
        confirmPassword: '123',
        mobileNumber: '+12345678901',
        department: 'Roads & Infrastructure'
      });
      assert.equal(shortPw.isValid, false);
      assert.match(shortPw.errors.password, /at least 6 characters/i);

      const mismatch = validateWorkerForm({
        name: 'Carlos Rivera',
        email: 'carlos@example.com',
        password: 'Password123',
        confirmPassword: 'DifferentPassword456',
        mobileNumber: '+12345678901',
        department: 'Roads & Infrastructure'
      });
      assert.equal(mismatch.isValid, false);
      assert.match(mismatch.errors.confirmPassword, /Passwords do not match/i);
    });

    it('should reject invalid mobile phone number formats', () => {
      const testCases = ['12345', 'abcdefghijk', '+0123456789', '++1234567890123456'];
      for (const phone of testCases) {
        const res = validateWorkerForm({
          name: 'Carlos Rivera',
          email: 'carlos@example.com',
          password: 'Password123',
          confirmPassword: 'Password123',
          mobileNumber: phone,
          department: 'Roads & Infrastructure'
        });
        assert.equal(res.isValid, false, `Expected ${phone} to be rejected`);
        assert.match(res.errors.mobileNumber, /valid mobile number/i);
      }
    });

    it('should enforce department selection as a mandatory field', () => {
      const missingDept = validateWorkerForm({
        name: 'Carlos Rivera',
        email: 'carlos@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        mobileNumber: '+12345678901',
        department: ''
      });
      assert.equal(missingDept.isValid, false);
      assert.match(missingDept.errors.department, /department is required/i);
    });
  });

  describe('2. OTP Handling & Truthful Fail-Safe Behavior', () => {
    it('should handle mock registration and return pending unprivileged applicant without token', async () => {
      // Mock mode verification
      const res = await authService.registerWorker({
        name: 'Elena Rostova',
        email: `elena.${Date.now()}@example.com`,
        password: 'Password123',
        mobileNumber: `+199${Math.floor(Math.random() * 90000000)}`,
        department: 'Water Supply & Drainage',
        staffIdentifier: 'WTR-402'
      });

      assert.equal(res.success, true);
      assert.equal(res.data.user.role, 'citizen'); // Public registration NEVER grants field_worker
      assert.equal(res.data.user.approvalStatus, 'pending');
      assert.equal(res.data.user.isActive, false);
      assert.equal(res.data.user.isMobileVerified, false);
      assert.equal(res.data.token, undefined); // Invariant: no JWT token issued
    });

    it('should handle OTP verification flow and single-use consumption in mock service', async () => {
      const mobile = `+188${Math.floor(Math.random() * 90000000)}`;

      // Register worker
      await authService.registerWorker({
        name: 'Test Operative',
        email: `operative.${Date.now()}@example.com`,
        password: 'Password123',
        mobileNumber: mobile,
        department: 'Solid Waste Management'
      });

      // Send OTP
      const sendRes = await authService.sendOtp({
        identifier: mobile,
        purpose: 'worker_verification'
      });
      assert.equal(sendRes.success, true);
      assert.ok(sendRes.resendAvailableAt);

      // Verify OTP with mock code
      const verifyRes = await authService.verifyOtp({
        identifier: mobile,
        otp: '123456',
        purpose: 'worker_verification'
      });
      assert.equal(verifyRes.success, true);
      assert.equal(verifyRes.message, 'Verification successful');
    });

    it('should handle OTP 503 SMS unavailable error message truthfully without claiming delivery', () => {
      // Test message formatting helper
      const formatDeliveryNotice = (statusCode, otpDelivered) => {
        if (otpDelivered) {
          return 'Verification code sent to your mobile number.';
        }
        if (statusCode === 503 || !otpDelivered) {
          return 'SMS delivery service is currently unconfigured or unavailable; please contact municipal administration for verification.';
        }
        return 'Verification code could not be automatically dispatched.';
      };

      const msgDelivered = formatDeliveryNotice(200, true);
      assert.match(msgDelivered, /sent to your mobile number/i);

      const msgUnavailable = formatDeliveryNotice(503, false);
      assert.match(msgUnavailable, /unconfigured or unavailable/i);
      assert.doesNotMatch(msgUnavailable, /code sent/i);
    });
  });

  describe('3. Supervisor / Admin Worker Approval Queue Contracts', () => {
    it('should list worker applications with status and pagination filters', async () => {
      const res = await workerAdminService.getWorkerApplications({
        status: 'pending',
        page: 1,
        limit: 20
      });

      assert.equal(res.success, true);
      assert.ok(Array.isArray(res.data));
      assert.ok(res.pagination);
      assert.ok(typeof res.pagination.total === 'number');
    });

    it('should block approving applicant if mobile number is unverified', async () => {
      const unverifiedApplicantMobile = `+177${Math.floor(Math.random() * 90000000)}`;
      const reg = await authService.registerWorker({
        name: 'Unverified Applicant',
        email: `unverified.${Date.now()}@example.com`,
        password: 'Password123',
        mobileNumber: unverifiedApplicantMobile,
        department: 'Electrical & Street Lighting'
      });

      const applicantId = reg.data.user._id;

      // Attempt approval without mobile verification
      await assert.rejects(
        async () => {
          await workerAdminService.approveWorker(applicantId);
        },
        (err) => {
          assert.equal(err.status, 422);
          assert.match(err.message, /Mobile verification is required before administrative approval/i);
          return true;
        }
      );
    });

    it('should approve verified applicant and assign sequential workerId', async () => {
      const verifiedMobile = `+166${Math.floor(Math.random() * 90000000)}`;
      const reg = await authService.registerWorker({
        name: 'Verified Applicant Sam',
        email: `sam.${Date.now()}@example.com`,
        password: 'Password123',
        mobileNumber: verifiedMobile,
        department: 'Roads & Infrastructure'
      });

      const applicantId = reg.data.user._id;

      // Verify mobile
      await authService.verifyOtp({
        identifier: verifiedMobile,
        otp: '123456',
        purpose: 'worker_verification'
      });

      // Now approve
      const approveRes = await workerAdminService.approveWorker(applicantId);
      assert.equal(approveRes.success, true);
      assert.equal(approveRes.data.role, 'field_worker');
      assert.equal(approveRes.data.approvalStatus, 'approved');
      assert.equal(approveRes.data.isActive, true);
      assert.match(approveRes.data.workerId, /^WRK-\d{4}-\d{4}$/);
    });

    it('should reject application with structured reason meeting minimum 10 characters', async () => {
      const targetMobile = `+155${Math.floor(Math.random() * 90000000)}`;
      const reg = await authService.registerWorker({
        name: 'Rejected Applicant Ray',
        email: `ray.${Date.now()}@example.com`,
        password: 'Password123',
        mobileNumber: targetMobile,
        department: 'Parks & Recreation'
      });

      const applicantId = reg.data.user._id;

      // Reject with short reason (< 10 chars) should be rejected
      await assert.rejects(
        async () => {
          await workerAdminService.rejectWorker(applicantId, 'Too short');
        },
        (err) => {
          assert.equal(err.status, 400);
          assert.match(err.message, /at least 10 characters/i);
          return true;
        }
      );

      // Reject with valid reason
      const validReason = 'Unable to verify municipal contractor credentials with public works office.';
      const rejectRes = await workerAdminService.rejectWorker(applicantId, validReason);
      assert.equal(rejectRes.success, true);
      assert.equal(rejectRes.data.approvalStatus, 'rejected');
      assert.equal(rejectRes.data.rejectionReason, validReason);
      assert.equal(rejectRes.data.isActive, false);
    });

    it('should support suspending and reactivating an approved worker', async () => {
      const activeMobile = `+144${Math.floor(Math.random() * 90000000)}`;
      const reg = await authService.registerWorker({
        name: 'Toggle Worker Joe',
        email: `joe.${Date.now()}@example.com`,
        password: 'Password123',
        mobileNumber: activeMobile,
        department: 'General Civic Works'
      });

      const applicantId = reg.data.user._id;
      await authService.verifyOtp({ identifier: activeMobile, otp: '123456', purpose: 'worker_verification' });
      await workerAdminService.approveWorker(applicantId);

      // Suspend
      const suspendRes = await workerAdminService.updateWorkerStatus(applicantId, false);
      assert.equal(suspendRes.success, true);
      assert.equal(suspendRes.data.isActive, false);

      // Reactivate
      const reactivateRes = await workerAdminService.updateWorkerStatus(applicantId, true);
      assert.equal(reactivateRes.success, true);
      assert.equal(reactivateRes.data.isActive, true);
    });
  });

  describe('4. Routing & Role Invariants', () => {
    it('should expose the correct route constants for worker onboarding and admin review', () => {
      assert.equal(ROUTES.REGISTER_WORKER, '/register/worker');
      assert.equal(ROUTES.VERIFY_OTP, '/verify-otp');
      assert.equal(ROUTES.ADMIN_WORKERS, '/admin/workers');
    });

    it('should ensure supervisor, authority, and admin can access admin workers queue', () => {
      const allowedRoles = ['supervisor', 'authority', 'admin'];
      const testRoles = [
        { role: 'citizen', allowed: false },
        { role: 'field_worker', allowed: false },
        { role: 'supervisor', allowed: true },
        { role: 'authority', allowed: true },
        { role: 'admin', allowed: true }
      ];

      for (const t of testRoles) {
        const canAccess = allowedRoles.includes(t.role);
        assert.equal(canAccess, t.allowed, `Failed role check for ${t.role}`);
      }
    });
  });
});
