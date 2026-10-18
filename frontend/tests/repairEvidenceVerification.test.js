import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RESOLUTION_VERIFICATION_STATUSES,
  getResolutionVerificationMeta
} from '../src/constants/resolutionStatus.js';

describe('Phase E — Frontend Evidence & Supervisor Verification Hardening Suite', () => {
  describe('1. Resolution Verification Status Metadata & Transitions', () => {
    it('correctly maps pending_supervisor status to Warning badge and Pending Supervisor label', () => {
      const meta = getResolutionVerificationMeta('pending_supervisor');
      assert.equal(meta.key, 'pending_supervisor');
      assert.equal(meta.label, 'Pending Supervisor');
      assert.equal(meta.badgeVariant, 'warning');
    });

    it('correctly maps verified status to Success badge and Verified label', () => {
      const meta = getResolutionVerificationMeta('verified');
      assert.equal(meta.key, 'verified');
      assert.equal(meta.label, 'Verified');
      assert.equal(meta.badgeVariant, 'success');
    });

    it('correctly maps rejected_by_supervisor status to Danger badge and Rework Required label', () => {
      const meta = getResolutionVerificationMeta('rejected_by_supervisor');
      assert.equal(meta.key, 'rejected_by_supervisor');
      assert.equal(meta.label, 'Rework Required');
      assert.equal(meta.badgeVariant, 'danger');
    });

    it('falls back gracefully on unknown status', () => {
      const meta = getResolutionVerificationMeta('unknown_custom_status');
      assert.equal(meta.key, 'unknown_custom_status');
      assert.equal(meta.badgeVariant, 'neutral');
    });
  });

  describe('2. Evidence Requirements & Rework Fallback Logic', () => {
    const evaluateEvidenceRequirement = (evidenceDraft, resolution) => {
      const draftBefore = evidenceDraft?.beforeImages || [];
      const draftAfter = evidenceDraft?.afterImages || [];

      const beforeImages = draftBefore.length > 0
        ? draftBefore
        : (resolution?.beforeImages || resolution?.currentSubmission?.beforeImages || []);
      const afterImages = draftAfter;

      return {
        beforeImages,
        afterImages,
        hasRequiredEvidence: beforeImages.length > 0 && afterImages.length > 0
      };
    };

    it('disallows submission when neither before nor after photos are uploaded', () => {
      const result = evaluateEvidenceRequirement({ beforeImages: [], afterImages: [] }, null);
      assert.equal(result.hasRequiredEvidence, false);
    });

    it('disallows submission when only before photo is uploaded', () => {
      const result = evaluateEvidenceRequirement(
        { beforeImages: [{ url: '/evidence/b.webp' }], afterImages: [] },
        null
      );
      assert.equal(result.hasRequiredEvidence, false);
    });

    it('disallows initial submission when only after photo is uploaded without previous resolution', () => {
      const result = evaluateEvidenceRequirement(
        { beforeImages: [], afterImages: [{ url: '/evidence/a.webp' }] },
        null
      );
      assert.equal(result.hasRequiredEvidence, false);
    });

    it('allows submission when both before and after photos are uploaded', () => {
      const result = evaluateEvidenceRequirement(
        {
          beforeImages: [{ url: '/evidence/b.webp' }],
          afterImages: [{ url: '/evidence/a.webp' }]
        },
        null
      );
      assert.equal(result.hasRequiredEvidence, true);
    });

    it('carries forward cycle 1 before photo in rework cycle when worker uploads only new after photo', () => {
      const previousResolution = {
        currentCycle: 1,
        beforeImages: [{ url: '/evidence/c1_before.webp' }],
        afterImages: [{ url: '/evidence/c1_after.webp' }]
      };

      const result = evaluateEvidenceRequirement(
        { beforeImages: [], afterImages: [{ url: '/evidence/c2_after.webp' }] },
        previousResolution
      );

      assert.equal(result.hasRequiredEvidence, true);
      assert.equal(result.beforeImages.length, 1);
      assert.equal(result.beforeImages[0].url, '/evidence/c1_before.webp');
      assert.equal(result.afterImages[0].url, '/evidence/c2_after.webp');
    });
  });

  describe('3. Anti-Self-Verification Policy Evaluation Logic', () => {
    const isSelfVerificationBlocked = (currentUser, resolution, assignment) => {
      const currentUserId = (currentUser?._id || currentUser?.id || currentUser?.userId || '').toString();
      const submitterId = (resolution?.submittedBy?._id || resolution?.submittedBy || '').toString();
      const assignedWorkerId = (
        assignment?.assignedWorkerId?._id ||
        assignment?.assignedWorkerId ||
        ''
      ).toString();

      return Boolean(
        currentUserId && (currentUserId === submitterId || currentUserId === assignedWorkerId)
      );
    };

    it('blocks self-verification when current user matches the resolution submitter', () => {
      const user = { _id: 'user_123', role: 'supervisor' };
      const resolution = { submittedBy: { _id: 'user_123' } };
      const assignment = { assignedWorkerId: 'worker_999' };

      const blocked = isSelfVerificationBlocked(user, resolution, assignment);
      assert.equal(blocked, true);
    });

    it('blocks self-verification when current user matches the assigned worker', () => {
      const user = { _id: 'user_123', role: 'supervisor' };
      const resolution = { submittedBy: { _id: 'other_worker' } };
      const assignment = { assignedWorkerId: 'user_123' };

      const blocked = isSelfVerificationBlocked(user, resolution, assignment);
      assert.equal(blocked, true);
    });

    it('permits verification when an independent supervisor reviews the repair', () => {
      const supervisor = { _id: 'supervisor_independent', role: 'supervisor' };
      const resolution = { submittedBy: { _id: 'field_worker_1' } };
      const assignment = { assignedWorkerId: 'field_worker_1' };

      const blocked = isSelfVerificationBlocked(supervisor, resolution, assignment);
      assert.equal(blocked, false);
    });
  });

  describe('4. Supervisor Decision Validation Rules', () => {
    const validateRejectionReason = (reason) => {
      if (!reason || typeof reason !== 'string' || !reason.trim()) {
        return { valid: false, error: 'Rejection reason is required' };
      }
      const trimmed = reason.trim();
      if (trimmed.length < 10) {
        return { valid: false, error: 'Rejection reason must be at least 10 characters long' };
      }
      if (trimmed.length > 2000) {
        return { valid: false, error: 'Rejection reason cannot exceed 2000 characters' };
      }
      return { valid: true, error: null };
    };

    it('rejects empty or whitespace-only rejection reasons', () => {
      assert.equal(validateRejectionReason('').valid, false);
      assert.equal(validateRejectionReason('   ').valid, false);
      assert.equal(validateRejectionReason(null).valid, false);
    });

    it('rejects reasons shorter than 10 characters', () => {
      const result = validateRejectionReason('Too short');
      assert.equal(result.valid, false);
      assert.match(result.error, /at least 10 characters/);
    });

    it('accepts meaningful, actionable rejection reasons', () => {
      const result = validateRejectionReason(
        'The water pipe joint requires industrial gasket seal before approval.'
      );
      assert.equal(result.valid, true);
      assert.equal(result.error, null);
    });
  });
});
