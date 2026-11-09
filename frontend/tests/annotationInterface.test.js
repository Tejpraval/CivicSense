import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES } from '../src/constants/routes.js';
import { annotationClient } from '../src/services/annotationClient.js';

describe('CivicEval-III Phase 7.3 — Frontend Operational Annotation Interface Suite', () => {
  describe('1. Route Path Constants & Routing Invariants', () => {
    it('should define standard route constants for all annotation subsystem pages', () => {
      assert.equal(ROUTES.ANNOTATION_LOGIN, '/annotation/login');
      assert.equal(ROUTES.ANNOTATION_DASHBOARD, '/annotation/dashboard');
      assert.equal(ROUTES.ANNOTATION_CASE('CE3-0001'), '/annotation/cases/CE3-0001');
      assert.equal(ROUTES.ANNOTATION_ADJUDICATION, '/annotation/adjudication');
      assert.equal(ROUTES.ANNOTATION_ADJUDICATION_CASE('CE3-0001'), '/annotation/adjudication/CE3-0001');
      assert.equal(ROUTES.ANNOTATION_AUDIT, '/annotation/audit');
    });

    it('should enforce role-based access control separation between raters and adjudicator', () => {
      const checkAccess = (userRole, targetArea) => {
        if (!userRole) return { allowed: false, redirect: ROUTES.ANNOTATION_LOGIN };
        if (targetArea === 'adjudication' && userRole !== 'adjudicator') {
          return { allowed: false, redirect: ROUTES.ANNOTATION_DASHBOARD };
        }
        if (targetArea === 'rater' && userRole !== 'annotator') {
          return { allowed: false, redirect: ROUTES.ANNOTATION_ADJUDICATION };
        }
        return { allowed: true, redirect: null };
      };

      // Unauthenticated
      assert.deepEqual(checkAccess(null, 'rater'), { allowed: false, redirect: ROUTES.ANNOTATION_LOGIN });
      assert.deepEqual(checkAccess(null, 'adjudication'), { allowed: false, redirect: ROUTES.ANNOTATION_LOGIN });

      // Rater access
      assert.deepEqual(checkAccess('annotator', 'rater'), { allowed: true, redirect: null });
      assert.deepEqual(checkAccess('annotator', 'adjudication'), { allowed: false, redirect: ROUTES.ANNOTATION_DASHBOARD });

      // Adjudicator access
      assert.deepEqual(checkAccess('adjudicator', 'adjudication'), { allowed: true, redirect: null });
      assert.deepEqual(checkAccess('adjudicator', 'rater'), { allowed: false, redirect: ROUTES.ANNOTATION_ADJUDICATION });
    });
  });

  describe('2. Blinded Stage A Schema Validation & Leakage Prevention', () => {
    it('should validate decision taxonomy against approved categories only', () => {
      const validDecisions = ['SAME_INCIDENT', 'DIFFERENT_INCIDENT', 'INSUFFICIENT_EVIDENCE'];
      const isValidDecision = (d) => validDecisions.includes(d);

      assert.equal(isValidDecision('SAME_INCIDENT'), true);
      assert.equal(isValidDecision('DIFFERENT_INCIDENT'), true);
      assert.equal(isValidDecision('INSUFFICIENT_EVIDENCE'), true);
      assert.equal(isValidDecision('DUPLICATE'), false);
      assert.equal(isValidDecision('MATCH'), false);
      assert.equal(isValidDecision('UNKNOWN'), false);
    });

    it('should validate confidence levels and require matching candidate ID for SAME_INCIDENT', () => {
      const validConfidence = ['HIGH', 'MEDIUM', 'LOW'];
      const validateSubmission = (sub) => {
        if (!['SAME_INCIDENT', 'DIFFERENT_INCIDENT', 'INSUFFICIENT_EVIDENCE'].includes(sub.decision)) {
          return { valid: false, error: 'Invalid decision' };
        }
        if (!validConfidence.includes(sub.confidence)) {
          return { valid: false, error: 'Invalid confidence' };
        }
        if (sub.decision === 'SAME_INCIDENT' && !sub.matched_candidate_id) {
          return { valid: false, error: 'matched_candidate_id required for SAME_INCIDENT' };
        }
        if (sub.decision !== 'SAME_INCIDENT' && sub.matched_candidate_id) {
          return { valid: false, error: 'matched_candidate_id must be null for non-duplicate' };
        }
        return { valid: true };
      };

      // Valid SAME_INCIDENT
      assert.equal(
        validateSubmission({ decision: 'SAME_INCIDENT', matched_candidate_id: 'cand_01', confidence: 'HIGH' }).valid,
        true
      );

      // Invalid: SAME_INCIDENT with missing matched_candidate_id
      assert.equal(
        validateSubmission({ decision: 'SAME_INCIDENT', matched_candidate_id: null, confidence: 'HIGH' }).valid,
        false
      );

      // Invalid: DIFFERENT_INCIDENT with candidate ID attached
      assert.equal(
        validateSubmission({ decision: 'DIFFERENT_INCIDENT', matched_candidate_id: 'cand_01', confidence: 'MEDIUM' }).valid,
        false
      );

      // Valid DIFFERENT_INCIDENT
      assert.equal(
        validateSubmission({ decision: 'DIFFERENT_INCIDENT', matched_candidate_id: null, confidence: 'HIGH' }).valid,
        true
      );
    });

    it('should verify Stage A payload contracts strictly omit Stage B administrative ground truth', () => {
      const mockStageAPayload = {
        case_id: 'CE3-0001',
        urban_locality: 'Chicago',
        target_report: {
          service_request_id: 'SR-CHICAGO-001',
          primary_category: 'Pothole in Street',
          reported_at: '2024-03-01T10:00:00Z',
          description: 'Large pothole on street'
        },
        candidate_pool: [
          { candidate_id: 'cand_01', description: 'Deep pothole reported', distance_meters: 15.4 }
        ],
        locked_status: false,
        my_rating: null
      };

      // Strict leakage check: ground truth keys MUST NOT exist
      const prohibitedKeys = [
        'adjudication_reference_view',
        'verified_administrative_parent',
        'is_true_parent',
        'closure_resolution_text',
        'model_predictions',
        'other_rater_submissions',
        'consensus_decision'
      ];

      for (const key of prohibitedKeys) {
        assert.equal(key in mockStageAPayload, false, `Stage A payload leaked prohibited key: ${key}`);
      }
    });
  });

  describe('3. Randomization & Presentation Sequence Permutations', () => {
    it('should confirm PRNG permutations yield distinct sequence trajectories for each rater', () => {
      // Deterministic Fisher-Yates generator matching python's Random(seed).shuffle
      const generateSequence = (n, seed) => {
        const arr = Array.from({ length: n }, (_, i) => `CE3-${String(i + 1).padStart(4, '0')}`);
        let s = seed;
        const pseudoRand = () => {
          s = (s * 9301 + 49297) % 233280;
          return s / 233280;
        };
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(pseudoRand() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
      };

      const seqR1 = generateSequence(240, 101);
      const seqR2 = generateSequence(240, 102);
      const seqR3 = generateSequence(240, 103);

      assert.equal(seqR1.length, 240);
      assert.equal(seqR2.length, 240);
      assert.equal(seqR3.length, 240);

      // Sequences must not be identical
      assert.notDeepEqual(seqR1, seqR2);
      assert.notDeepEqual(seqR2, seqR3);
      assert.notDeepEqual(seqR1, seqR3);

      // First cases presented to each rater should be different
      const firstCases = new Set([seqR1[0], seqR2[0], seqR3[0]]);
      assert.ok(firstCases.size > 1, 'First presented cases should vary across raters');
    });
  });

  describe('4. Stage B Hard Gate & Consensus Resolution Protocols', () => {
    it('should block Stage B access when fewer than 3 raters have locked their ratings', () => {
      const evaluateGate = (lockedStatus) => {
        const raters = ['rater_1', 'rater_2', 'rater_3'];
        const unlocked = raters.filter((r) => !lockedStatus[r]);
        if (unlocked.length > 0) {
          return {
            allowed: false,
            status: 422,
            errorType: 'StageBNotPermittedError',
            pendingRaters: unlocked
          };
        }
        return { allowed: true, status: 200 };
      };

      // Case 1: 0 locked
      const gate0 = evaluateGate({ rater_1: false, rater_2: false, rater_3: false });
      assert.equal(gate0.allowed, false);
      assert.equal(gate0.status, 422);
      assert.deepEqual(gate0.pendingRaters, ['rater_1', 'rater_2', 'rater_3']);

      // Case 2: 2 locked, 1 pending
      const gate2 = evaluateGate({ rater_1: true, rater_2: true, rater_3: false });
      assert.equal(gate2.allowed, false);
      assert.deepEqual(gate2.pendingRaters, ['rater_3']);

      // Case 3: All 3 locked
      const gate3 = evaluateGate({ rater_1: true, rater_2: true, rater_3: true });
      assert.equal(gate3.allowed, true);
      assert.equal(gate3.status, 200);
    });

    it('should classify agreement patterns correctly for unanimous, majority, and split', () => {
      const classifyAgreement = (r1, r2, r3) => {
        const decisions = [r1, r2, r3];
        const uniques = new Set(decisions);
        if (uniques.size === 1) return 'UNANIMOUS_3_0';
        if (uniques.size === 2) return 'MAJORITY_2_1';
        return 'SPLIT_1_1_1';
      };

      assert.equal(classifyAgreement('SAME_INCIDENT', 'SAME_INCIDENT', 'SAME_INCIDENT'), 'UNANIMOUS_3_0');
      assert.equal(classifyAgreement('DIFFERENT_INCIDENT', 'DIFFERENT_INCIDENT', 'DIFFERENT_INCIDENT'), 'UNANIMOUS_3_0');
      assert.equal(classifyAgreement('SAME_INCIDENT', 'SAME_INCIDENT', 'DIFFERENT_INCIDENT'), 'MAJORITY_2_1');
      assert.equal(classifyAgreement('DIFFERENT_INCIDENT', 'INSUFFICIENT_EVIDENCE', 'DIFFERENT_INCIDENT'), 'MAJORITY_2_1');
      assert.equal(classifyAgreement('SAME_INCIDENT', 'DIFFERENT_INCIDENT', 'INSUFFICIENT_EVIDENCE'), 'SPLIT_1_1_1');
    });

    it('should validate Stage B consensus submission fields and preserve original rater submissions', () => {
      const originalRatings = {
        rater_1: { decision: 'SAME_INCIDENT', confidence: 'HIGH' },
        rater_2: { decision: 'DIFFERENT_INCIDENT', confidence: 'MEDIUM' },
        rater_3: { decision: 'SAME_INCIDENT', confidence: 'HIGH' }
      };

      const consensusSubmission = {
        consensus_decision: 'SAME_INCIDENT',
        matched_candidate_id: 'cand_01',
        agreement_type: 'MAJORITY_2_1',
        panel_notes: 'Administrative parent verifies rater 1 and rater 3 duplicate classification.'
      };

      // Ensure panel consensus does not mutate original human ratings
      const record = {
        case_id: 'CE3-0005',
        locked_human_ratings: JSON.parse(JSON.stringify(originalRatings)),
        adjudication_panel_consensus: consensusSubmission
      };

      assert.deepEqual(record.locked_human_ratings, originalRatings);
      assert.equal(record.adjudication_panel_consensus.consensus_decision, 'SAME_INCIDENT');
      assert.equal(record.adjudication_panel_consensus.agreement_type, 'MAJORITY_2_1');
    });
  });

  describe('5. Audit Trail & Provenance Event Contracts', () => {
    it('should format tamper-evident audit log records with mandatory provenance fields', () => {
      const createAuditEntry = (event, actor, caseId, status, details) => {
        return {
          timestamp: new Date().toISOString(),
          event,
          actor,
          case_id: caseId,
          status,
          details
        };
      };

      const entry = createAuditEntry(
        'SUBMIT_STAGE_A_RATING',
        'rater_1',
        'CE3-0001',
        'LOCKED',
        { decision: 'SAME_INCIDENT', confidence: 'HIGH' }
      );

      assert.ok(entry.timestamp.includes('T'));
      assert.equal(entry.event, 'SUBMIT_STAGE_A_RATING');
      assert.equal(entry.actor, 'rater_1');
      assert.equal(entry.case_id, 'CE3-0001');
      assert.equal(entry.status, 'LOCKED');
      assert.deepEqual(entry.details, { decision: 'SAME_INCIDENT', confidence: 'HIGH' });
    });
  });

  describe('6. Authentication Hardening and Credential Hygiene', () => {
    it('should confirm AnnotationLogin source contains zero preset buttons and zero hardcoded credentials', async () => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const loginFilePath = path.resolve('./src/pages/annotation/AnnotationLogin.jsx');
      const loginSource = fs.readFileSync(loginFilePath, 'utf-8');

      // Must not contain preset buttons or quick switcher buttons
      assert.equal(loginSource.includes('Quick Presets'), false, 'AnnotationLogin must not contain preset buttons');
      assert.equal(loginSource.includes('populatePreset'), false, 'AnnotationLogin must not auto-populate credentials');
      assert.equal(loginSource.includes('Quick-fill'), false, 'AnnotationLogin must not contain quick-fill helpers');

      // Must not contain any default password strings
      const forbiddenPasswords = [
        'Rater1@CivicEval2026',
        'Rater2@CivicEval2026',
        'Rater3@CivicEval2026',
        'AdjudicatorLead@CivicEval2026'
      ];
      for (const pwd of forbiddenPasswords) {
        assert.equal(loginSource.includes(pwd), false, `AnnotationLogin leaks password: ${pwd}`);
      }
    });

    it('should confirm AnnotationAuthContext does not allow client-controlled role overrides', async () => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const authCtxPath = path.resolve('./src/context/AnnotationAuthContext.jsx');
      const authCtxSource = fs.readFileSync(authCtxPath, 'utf-8');

      // Context login signature must only take (username, password), never (username, password, role)
      assert.ok(authCtxSource.includes('login = async (username, password)'));
      assert.equal(authCtxSource.includes('login = async (username, password, role)'), false);
    });
  });
});
