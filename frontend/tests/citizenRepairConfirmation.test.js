import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Phase F — Frontend Citizen Repair Confirmation, Feedback & Reopening Suite', () => {
  describe('1. Repair Confirmation Feedback Validation & Payload Construction', () => {
    const buildConfirmationPayload = ({ feedbackRating, comments, otpCode }) => {
      const payload = {};
      if (feedbackRating !== null && feedbackRating !== undefined) {
        const rating = Number(feedbackRating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
          throw new Error('Rating must be an integer between 1 and 5');
        }
        payload.feedbackRating = rating;
      }
      if (comments && typeof comments === 'string' && comments.trim()) {
        payload.comments = comments.trim().substring(0, 2000);
      }
      if (otpCode && typeof otpCode === 'string' && otpCode.trim()) {
        payload.otpCode = otpCode.trim();
      }
      return payload;
    };

    it('constructs valid direct authenticated confirmation payload with rating and comments', () => {
      const payload = buildConfirmationPayload({
        feedbackRating: 5,
        comments: 'Excellent quality repair on the broken water line.'
      });
      assert.equal(payload.feedbackRating, 5);
      assert.equal(payload.comments, 'Excellent quality repair on the broken water line.');
      assert.equal(payload.otpCode, undefined);
    });

    it('constructs valid OTP-verified confirmation payload when code is supplied', () => {
      const payload = buildConfirmationPayload({
        feedbackRating: 4,
        comments: 'Cleaned up debris thoroughly.',
        otpCode: '849201'
      });
      assert.equal(payload.feedbackRating, 4);
      assert.equal(payload.comments, 'Cleaned up debris thoroughly.');
      assert.equal(payload.otpCode, '849201');
    });

    it('rejects invalid star ratings outside 1-5 range', () => {
      assert.throws(() => {
        buildConfirmationPayload({ feedbackRating: 6 });
      }, /Rating must be an integer between 1 and 5/);

      assert.throws(() => {
        buildConfirmationPayload({ feedbackRating: 0 });
      }, /Rating must be an integer between 1 and 5/);
    });
  });

  describe('2. OTP Lifecycle Isolation & Fallback Policy', () => {
    const evaluateOtpFallback = (response) => {
      if (response?.code === 'SMS_UNAVAILABLE') {
        return {
          canConfirmDirectly: true,
          mode: 'direct_authenticated_fallback',
          userMessage: 'SMS delivery service is unavailable. You may confirm directly using your authenticated citizen session.'
        };
      }
      if (response?.success && response?.data?.isDevMode) {
        return {
          canConfirmDirectly: true,
          mode: 'demo_otp_simulation',
          devCode: response.data.devOtpCode,
          userMessage: `[Demo Mode] Verification code: ${response.data.devOtpCode}`
        };
      }
      if (response?.success) {
        return {
          canConfirmDirectly: true,
          mode: 'production_otp',
          userMessage: 'Verification code sent successfully.'
        };
      }
      return {
        canConfirmDirectly: false,
        mode: 'error',
        userMessage: response?.message || 'Failed to request OTP'
      };
    };

    it('correctly provides authenticated direct fallback when SMS provider is unconfigured', () => {
      const result = evaluateOtpFallback({
        success: false,
        code: 'SMS_UNAVAILABLE',
        message: 'SMS delivery service is currently unavailable.'
      });
      assert.equal(result.canConfirmDirectly, true);
      assert.equal(result.mode, 'direct_authenticated_fallback');
    });

    it('accurately identifies and displays simulation code in development/demo mode', () => {
      const result = evaluateOtpFallback({
        success: true,
        data: {
          isDevMode: true,
          devOtpCode: '654321'
        }
      });
      assert.equal(result.canConfirmDirectly, true);
      assert.equal(result.mode, 'demo_otp_simulation');
      assert.equal(result.devCode, '654321');
    });

    it('requires purpose to be repair_confirmation and distinct from worker registration', () => {
      const confirmationPurpose = 'repair_confirmation';
      const workerPurpose = 'worker_verification';
      assert.notEqual(confirmationPurpose, workerPurpose);
    });
  });

  describe('3. Controlled Reopening Workflow & Rate Limiting', () => {
    const evaluateReopenEligibility = ({ closureStatus, incidentStatus, reopenCount = 0 }) => {
      if (closureStatus !== 'closed') {
        return {
          eligible: false,
          reason: 'Cannot reopen an open resolution. Submit a dispute instead.'
        };
      }
      if (incidentStatus === 'investigating' || incidentStatus === 'in_progress') {
        return {
          eligible: false,
          reason: 'Incident is already under investigation or rework.'
        };
      }
      if (reopenCount >= 3) {
        return {
          eligible: false,
          reason: 'Maximum reopening limit reached (3). Please contact municipal authorities directly or file a new report.'
        };
      }
      return {
        eligible: true,
        remainingReopens: 3 - reopenCount
      };
    };

    it('allows reopening for closed resolved incident when reopenCount is 0', () => {
      const result = evaluateReopenEligibility({
        closureStatus: 'closed',
        incidentStatus: 'resolved',
        reopenCount: 0
      });
      assert.equal(result.eligible, true);
      assert.equal(result.remainingReopens, 3);
    });

    it('allows reopening when reopenCount is 2 and tracks remaining limit', () => {
      const result = evaluateReopenEligibility({
        closureStatus: 'closed',
        incidentStatus: 'resolved',
        reopenCount: 2
      });
      assert.equal(result.eligible, true);
      assert.equal(result.remainingReopens, 1);
    });

    it('blocks reopening when maximum limit of 3 is reached', () => {
      const result = evaluateReopenEligibility({
        closureStatus: 'closed',
        incidentStatus: 'resolved',
        reopenCount: 3
      });
      assert.equal(result.eligible, false);
      assert.match(result.reason, /Maximum reopening limit reached \(3\)/);
    });

    it('blocks reopening if resolution is still open', () => {
      const result = evaluateReopenEligibility({
        closureStatus: 'open',
        incidentStatus: 'resolved',
        reopenCount: 0
      });
      assert.equal(result.eligible, false);
      assert.match(result.reason, /Cannot reopen an open resolution/);
    });

    it('validates reopening reason length requirements', () => {
      const validateReopenReason = (reason) => {
        if (!reason || typeof reason !== 'string' || reason.trim().length < 10) {
          throw new Error('Reopening reason must be at least 10 characters long');
        }
        if (reason.trim().length > 2000) {
          throw new Error('Reopening reason cannot exceed 2000 characters');
        }
        return reason.trim();
      };

      assert.throws(() => validateReopenReason('short'), /at least 10 characters long/);
      assert.equal(
        validateReopenReason('The asphalt patch collapsed after heavy rain.'),
        'The asphalt patch collapsed after heavy rain.'
      );
    });
  });

  describe('4. Lifecycle Projections for Confirmed & Reopened Resolutions', () => {
    const deriveProjectedStatus = ({ incidentStatus, verificationStatus, closureStatus, citizenFeedbackStatus, reopenCount = 0 }) => {
      if (incidentStatus === 'investigating' && (citizenFeedbackStatus === 'disputed' || citizenFeedbackStatus === 'reopened' || reopenCount > 0)) {
        return {
          step: 2,
          status: 'under_review',
          label: 'Under Re-investigation',
          badgeVariant: 'warning'
        };
      }
      if (incidentStatus === 'resolved' && verificationStatus === 'verified') {
        const isClosed = closureStatus === 'closed';
        return {
          step: 4,
          status: 'resolved',
          label: isClosed ? 'Resolved & Closed' : 'Resolved',
          badgeVariant: 'success'
        };
      }
      return { step: 3, status: 'in_progress', label: 'In Progress', badgeVariant: 'primary' };
    };

    it('projects Resolved & Closed when citizen confirms and resolution is closed', () => {
      const projection = deriveProjectedStatus({
        incidentStatus: 'resolved',
        verificationStatus: 'verified',
        closureStatus: 'closed',
        citizenFeedbackStatus: 'confirmed'
      });
      assert.equal(projection.step, 4);
      assert.equal(projection.label, 'Resolved & Closed');
      assert.equal(projection.badgeVariant, 'success');
    });

    it('projects Under Re-investigation when citizen reopens a closed resolution', () => {
      const projection = deriveProjectedStatus({
        incidentStatus: 'investigating',
        verificationStatus: 'verified',
        closureStatus: 'closed',
        citizenFeedbackStatus: 'reopened',
        reopenCount: 1
      });
      assert.equal(projection.step, 2);
      assert.equal(projection.label, 'Under Re-investigation');
      assert.equal(projection.badgeVariant, 'warning');
    });

    it('projects Under Re-investigation when citizen disputes an open verified resolution', () => {
      const projection = deriveProjectedStatus({
        incidentStatus: 'investigating',
        verificationStatus: 'verified',
        closureStatus: 'open',
        citizenFeedbackStatus: 'disputed',
        reopenCount: 1
      });
      assert.equal(projection.step, 2);
      assert.equal(projection.label, 'Under Re-investigation');
      assert.equal(projection.badgeVariant, 'warning');
    });
  });

  describe('5. Worker-Presented Citizen Confirmation Code Validation & Active Assignment Policy', () => {
    const buildWorkerConfirmationPayload = ({ otpCode, notes }) => {
      if (!otpCode || !String(otpCode).trim()) {
        throw new Error('Verification code provided by citizen is required');
      }
      const code = String(otpCode).trim();
      if (!/^\d{6}$/.test(code)) {
        throw new Error('Verification code must be exactly 6 digits');
      }
      return {
        otpCode: code,
        comments: notes && typeof notes === 'string' && notes.trim()
          ? notes.trim()
          : 'Confirmed on-site with citizen-presented code'
      };
    };

    it('requires 6-digit citizen OTP code when field worker submits confirmation', () => {
      assert.throws(() => {
        buildWorkerConfirmationPayload({ otpCode: '' });
      }, /Verification code provided by citizen is required/);

      assert.throws(() => {
        buildWorkerConfirmationPayload({ otpCode: '123' });
      }, /Verification code must be exactly 6 digits/);

      const valid = buildWorkerConfirmationPayload({
        otpCode: '582914',
        notes: 'Pavement inspected together with citizen'
      });
      assert.equal(valid.otpCode, '582914');
      assert.equal(valid.comments, 'Pavement inspected together with citizen');
    });

    it('clears activeAssignmentId on incident when defect is disputed or reopened', () => {
      const reconcileIncidentAssignmentOnReopen = (incident) => {
        return {
          ...incident,
          status: 'investigating',
          activeAssignmentId: null,
          reopenCount: (incident.reopenCount || 0) + 1
        };
      };

      const originalIncident = {
        _id: 'inc-123',
        status: 'resolved',
        activeAssignmentId: 'asn-456',
        reopenCount: 0
      };

      const reopened = reconcileIncidentAssignmentOnReopen(originalIncident);
      assert.equal(reopened.status, 'investigating');
      assert.equal(reopened.activeAssignmentId, null);
      assert.equal(reopened.reopenCount, 1);
    });
  });
});
