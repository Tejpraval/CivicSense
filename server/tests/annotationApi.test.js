/**
 * Automated Test Suite for CivicEval-III Annotation Subsystem API.
 * Validates:
 * 1. Authentication & Isolated Sessions (rater_1, rater_2, rater_3, adjudicator)
 * 2. Role-Based Authorization & Boundary Checks
 * 3. Token Hardening (Issuer, Audience, Signature, Expiration, Role Binding)
 * 4. Brute-Force Lockout & Compromised Credential Blocking
 * 5. Blinding & Leakage Prevention (No reference view, no parent IDs, no peer ratings)
 * 6. Randomized Case Permutations per Rater
 * 7. Permanent Submission Locking (Immutability & 409 Conflict)
 * 8. Cross-Rater Impersonation Prevention
 * 9. Stage B Hard Gate Enforcement (422 Unprocessable Entity)
 * 10. Audit Trail Logging & Integrity
 */

const crypto = require('crypto');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const annotationService = require('../src/services/annotationService');

describe('CivicEval-III Human Annotation API Subsystem', () => {
  let rater1Token;
  let rater2Token;
  let rater3Token;
  let adjudicatorToken;

  // Dynamically generated isolated test credentials for this Jest run
  const TEST_CREDENTIALS = {
    rater1: {
      username: 'rater_1',
      password: process.env.TEST_ANNOTATOR_R1_PASSWORD || `Test_R1_${crypto.randomBytes(8).toString('hex')}!Aa1`
    },
    rater2: {
      username: 'rater_2',
      password: process.env.TEST_ANNOTATOR_R2_PASSWORD || `Test_R2_${crypto.randomBytes(8).toString('hex')}!Bb2`
    },
    rater3: {
      username: 'rater_3',
      password: process.env.TEST_ANNOTATOR_R3_PASSWORD || `Test_R3_${crypto.randomBytes(8).toString('hex')}!Cc3`
    },
    adjudicator: {
      username: 'adjudicator',
      password: process.env.TEST_ANNOTATOR_ADJUDICATOR_PASSWORD || `Test_Adj_${crypto.randomBytes(8).toString('hex')}!Dd4`
    }
  };

  beforeAll(async () => {
    // Explicitly provision isolated test credentials inside the Jest harness
    annotationService.provisionAccountCredentials('rater_1', TEST_CREDENTIALS.rater1.password);
    annotationService.provisionAccountCredentials('rater_2', TEST_CREDENTIALS.rater2.password);
    annotationService.provisionAccountCredentials('rater_3', TEST_CREDENTIALS.rater3.password);
    annotationService.provisionAccountCredentials('adjudicator', TEST_CREDENTIALS.adjudicator.password);

    // Reset test active session state before running
    await request(app).post('/api/annotation/session/reset');

    // Authenticate all three raters and adjudicator with dynamically provisioned credentials
    const resR1 = await request(app)
      .post('/api/annotation/auth/login')
      .send(TEST_CREDENTIALS.rater1);
    expect(resR1.status).toBe(200);
    rater1Token = resR1.body.token;

    const resR2 = await request(app)
      .post('/api/annotation/auth/login')
      .send(TEST_CREDENTIALS.rater2);
    expect(resR2.status).toBe(200);
    rater2Token = resR2.body.token;

    const resR3 = await request(app)
      .post('/api/annotation/auth/login')
      .send(TEST_CREDENTIALS.rater3);
    expect(resR3.status).toBe(200);
    rater3Token = resR3.body.token;

    const resAdj = await request(app)
      .post('/api/annotation/auth/login')
      .send(TEST_CREDENTIALS.adjudicator);
    expect(resAdj.status).toBe(200);
    adjudicatorToken = resAdj.body.token;
  });

  describe('1. Authentication and Authorization Boundaries', () => {
    it('should reject unauthenticated requests to protected endpoints', async () => {
      const res = await request(app).get('/api/annotation/summary');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject invalid credentials with generic 401', async () => {
      const res = await request(app)
        .post('/api/annotation/auth/login')
        .send({ username: 'rater_1', password: 'WrongPassword!' });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('Invalid credentials. Access denied.');
    });

    it('should reject exposed legacy credentials with generic 401', async () => {
      const compromised = [
        'Rater1@CivicEval2026',
        'Rater2@CivicEval2026',
        'Rater3@CivicEval2026',
        'AdjudicatorLead@CivicEval2026'
      ];
      for (const pwd of compromised) {
        const res = await request(app)
          .post('/api/annotation/auth/login')
          .send({ username: 'rater_1', password: pwd });
        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
        expect(res.body.error).toBe('Invalid credentials. Access denied.');
      }
    });

    it('should trigger account lockout after 5 consecutive failed attempts (429)', async () => {
      const targetUser = 'lockout_test_user';
      // Register or simulate 5 consecutive failed logins for targetUser
      for (let i = 0; i < 5; i++) {
        const failRes = await request(app)
          .post('/api/annotation/auth/login')
          .send({ username: targetUser, password: `WrongAttempt_${i}` });
        expect(failRes.status).toBe(401);
      }

      // 6th attempt must trigger ACCOUNT_LOCKED (429)
      const lockRes = await request(app)
        .post('/api/annotation/auth/login')
        .send({ username: targetUser, password: 'AnyPassword' });
      expect(lockRes.status).toBe(429);
      expect(lockRes.body.error).toContain('Account locked');
    });

    it('should return session profile for authenticated rater', async () => {
      const res = await request(app)
        .get('/api/annotation/auth/me')
        .set('Authorization', `Bearer ${rater1Token}`);
      expect(res.status).toBe(200);
      expect(res.body.annotator.raterId).toBe('rater_1');
      expect(res.body.annotator.role).toBe('annotator');
    });

    it('should block rater from accessing Stage B adjudication endpoints (403)', async () => {
      const res = await request(app)
        .get('/api/annotation/adjudication/cases')
        .set('Authorization', `Bearer ${rater1Token}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should block adjudicator from accessing Stage A sequence endpoint (403)', async () => {
      const res = await request(app)
        .get('/api/annotation/sequence')
        .set('Authorization', `Bearer ${adjudicatorToken}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should reject tokens with forged signature (401)', async () => {
      const tamperedToken = rater1Token.slice(0, -6) + 'abcdef';
      const res = await request(app)
        .get('/api/annotation/summary')
        .set('Authorization', `Bearer ${tamperedToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Authentication failed');
    });

    it('should reject tokens signed with an invalid secret (401)', async () => {
      const foreignToken = jwt.sign(
        { raterId: 'rater_1', role: 'annotator' },
        'wrong-secret-key-12345678901234567890',
        {
          issuer: annotationService.JWT_ISSUER,
          audience: annotationService.JWT_AUDIENCE
        }
      );
      const res = await request(app)
        .get('/api/annotation/summary')
        .set('Authorization', `Bearer ${foreignToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Authentication failed');
    });

    it('should reject tokens with invalid issuer (401)', async () => {
      const secret = annotationService.getJwtSecret();
      const badIssToken = jwt.sign(
        { raterId: 'rater_1', role: 'annotator' },
        secret,
        {
          issuer: 'forged-authority',
          audience: annotationService.JWT_AUDIENCE
        }
      );
      const res = await request(app)
        .get('/api/annotation/summary')
        .set('Authorization', `Bearer ${badIssToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Authentication failed');
    });

    it('should reject tokens with invalid audience (401)', async () => {
      const secret = annotationService.getJwtSecret();
      const badAudToken = jwt.sign(
        { raterId: 'rater_1', role: 'annotator' },
        secret,
        {
          issuer: annotationService.JWT_ISSUER,
          audience: 'forged-audience'
        }
      );
      const res = await request(app)
        .get('/api/annotation/summary')
        .set('Authorization', `Bearer ${badAudToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Authentication failed');
    });

    it('should reject expired tokens (401)', async () => {
      const secret = annotationService.getJwtSecret();
      const expiredToken = jwt.sign(
        { raterId: 'rater_1', role: 'annotator' },
        secret,
        {
          issuer: annotationService.JWT_ISSUER,
          audience: annotationService.JWT_AUDIENCE,
          expiresIn: '-10s'
        }
      );
      const res = await request(app)
        .get('/api/annotation/summary')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Authentication failed');
    });

    it('should reject privilege escalation attempt where rater claims adjudicator role (401)', async () => {
      const secret = annotationService.getJwtSecret();
      // Token attempts role=adjudicator but raterId=rater_1
      const forgedEscalationToken = jwt.sign(
        { raterId: 'rater_1', role: 'adjudicator' },
        secret,
        {
          issuer: annotationService.JWT_ISSUER,
          audience: annotationService.JWT_AUDIENCE
        }
      );
      const res = await request(app)
        .get('/api/annotation/adjudication/cases')
        .set('Authorization', `Bearer ${forgedEscalationToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Security violation');
    });

    it('should confirm annotationService source contains zero literal password strings', () => {
      const fs = require('fs');
      const path = require('path');
      const servicePath = path.resolve(__dirname, '../src/services/annotationService.js');
      const source = fs.readFileSync(servicePath, 'utf-8');

      // Literal passwords must not appear anywhere in source code
      const forbiddenLiterals = [
        'Rotated_Rater1_2026',
        'Rotated_Rater2_2026',
        'Rotated_Rater3_2026',
        'Rotated_Adjudicator_2026'
      ];
      for (const literal of forbiddenLiterals) {
        expect(source).not.toContain(literal);
      }
    });

    it('should reject plaintext password environment variables when NODE_ENV is production', () => {
      const originalEnv = process.env.NODE_ENV;
      const originalPlaintext = process.env.ANNOTATOR_R1_PASSWORD;
      try {
        process.env.NODE_ENV = 'production';
        process.env.ANNOTATOR_R1_PASSWORD = 'PlaintextPassAttempt123!';

        // Re-invoking _initializeAccounts in production with plaintext env must throw fatal error
        expect(() => {
          annotationService._initializeAccounts();
        }).toThrow(/FATAL SECURITY CONFIGURATION/);
      } finally {
        process.env.NODE_ENV = originalEnv;
        if (originalPlaintext) {
          process.env.ANNOTATOR_R1_PASSWORD = originalPlaintext;
        } else {
          delete process.env.ANNOTATOR_R1_PASSWORD;
        }
      }
    });
  });

  describe('2. Randomized Presentation Ordering', () => {
    it('should return distinct registered permutations for Rater 1, Rater 2, and Rater 3', async () => {
      const res1 = await request(app)
        .get('/api/annotation/sequence')
        .set('Authorization', `Bearer ${rater1Token}`);
      expect(res1.status).toBe(200);
      expect(res1.body.totalCases).toBe(240);
      const seq1 = res1.body.cases;

      const res2 = await request(app)
        .get('/api/annotation/sequence')
        .set('Authorization', `Bearer ${rater2Token}`);
      expect(res2.status).toBe(200);
      const seq2 = res2.body.cases;

      const res3 = await request(app)
        .get('/api/annotation/sequence')
        .set('Authorization', `Bearer ${rater3Token}`);
      expect(res3.status).toBe(200);
      const seq3 = res3.body.cases;

      // Seed 101 starts with CE3-0127
      expect(seq1[0].case_id).toBe('CE3-0127');
      // Seed 102 starts with CE3-0008
      expect(seq2[0].case_id).toBe('CE3-0008');
      // Seed 103 starts with CE3-0187
      expect(seq3[0].case_id).toBe('CE3-0187');

      // Verify permutations are completely distinct
      expect(seq1[0].case_id).not.toBe(seq2[0].case_id);
      expect(seq2[0].case_id).not.toBe(seq3[0].case_id);
    });
  });

  describe('3. Strict Blinding and Ground-Truth Concealment', () => {
    it('should present Stage A view with zero reference evidence or parent IDs', async () => {
      const testCases = ['CE3-0001', 'CE3-0004', 'CE3-0005', 'CE3-0014'];

      for (const cid of testCases) {
        const res = await request(app)
          .get(`/api/annotation/cases/${cid}`)
          .set('Authorization', `Bearer ${rater1Token}`);

        expect(res.status).toBe(200);
        const data = res.body.data;

        // No reference view fields
        expect(data.adjudication_reference_view).toBeUndefined();
        expect(data.verified_administrative_parent).toBeUndefined();
        expect(data.true_parent_retrieved_in_candidate_pool).toBeUndefined();
        expect(data.evidence_stratum).toBeUndefined();

        // No peer submissions exposed
        expect(data.rater_2).toBeUndefined();
        expect(data.rater_3).toBeUndefined();

        // String serialization must not contain forbidden ground-truth parent IDs or metadata
        const serialized = JSON.stringify(data);
        expect(serialized).not.toContain('parent_service_request_id');
        expect(serialized).not.toContain('ground_truth_parent_id');
        expect(serialized).not.toContain('is_true_parent');
        expect(serialized).not.toContain('STRATUM_');

        // Candidate pool must not exceed K=20
        expect(data.candidate_pool.length).toBeLessThanOrEqual(20);
      }
    });

    it('should isolate peer annotations so rater 1 cannot see rater 2 submissions in Stage A', async () => {
      const caseId = 'CE3-0001';
      // Rater 2 submits
      await request(app)
        .post(`/api/annotation/cases/${caseId}/submit`)
        .set('Authorization', `Bearer ${rater2Token}`)
        .send({
          decision: 'DIFFERENT_INCIDENT',
          matched_candidate_id: null,
          confidence: 'HIGH',
          supporting_evidence: 'Rater 2 independent notes.',
          uncertainty_or_disagreement_reason: 'NONE'
        });

      // Rater 1 views caseId
      const res = await request(app)
        .get(`/api/annotation/cases/${caseId}`)
        .set('Authorization', `Bearer ${rater1Token}`);
      expect(res.status).toBe(200);

      // Verify no traces of Rater 2's submission exist in Rater 1's view
      const viewData = res.body.data;
      expect(viewData.rater_2).toBeUndefined();
      expect(JSON.stringify(viewData)).not.toContain('Rater 2 independent notes.');
    });
  });

  describe('4. Submission Locking and Immutability', () => {
    it('should submit rating and lock it permanently, rejecting edits with 409', async () => {
      const caseId = 'CE3-0001';

      // First submission by Rater 1
      const subRes1 = await request(app)
        .post(`/api/annotation/cases/${caseId}/submit`)
        .set('Authorization', `Bearer ${rater1Token}`)
        .send({
          decision: 'DIFFERENT_INCIDENT',
          matched_candidate_id: null,
          confidence: 'HIGH',
          supporting_evidence: 'Different street address and fixture type.',
          uncertainty_or_disagreement_reason: 'NONE'
        });

      expect(subRes1.status).toBe(200);
      expect(subRes1.body.result.status).toBe('LOCKED');

      // Verify case view now shows is_locked = true for rater 1
      const viewRes = await request(app)
        .get(`/api/annotation/cases/${caseId}`)
        .set('Authorization', `Bearer ${rater1Token}`);
      expect(viewRes.body.data.is_locked).toBe(true);
      expect(viewRes.body.data.current_submission.decision).toBe('DIFFERENT_INCIDENT');

      // Attempt to re-submit must be rejected with 409 Conflict
      const subRes2 = await request(app)
        .post(`/api/annotation/cases/${caseId}/submit`)
        .set('Authorization', `Bearer ${rater1Token}`)
        .send({
          decision: 'SAME_INCIDENT',
          matched_candidate_id: 'INC-C-CE3-0001-00',
          confidence: 'LOW',
          supporting_evidence: 'Changed mind.',
          uncertainty_or_disagreement_reason: 'NONE'
        });

      expect(subRes2.status).toBe(409);
      expect(subRes2.body.errorType).toBe('SubmissionLockedError');
    });

    it('should bind submission identity strictly to verified token and ignore body spoofing', async () => {
      const caseId = 'CE3-0004';
      // Rater 1 sends a submission with body claiming to be rater_3
      const subRes = await request(app)
        .post(`/api/annotation/cases/${caseId}/submit`)
        .set('Authorization', `Bearer ${rater1Token}`)
        .send({
          rater_id: 'rater_3', // Body spoofing attempt
          decision: 'DIFFERENT_INCIDENT',
          matched_candidate_id: null,
          confidence: 'MEDIUM',
          supporting_evidence: 'Checking identity binding.',
          uncertainty_or_disagreement_reason: 'NONE'
        });

      expect(subRes.status).toBe(200);

      // Verify that the submission was recorded under rater_1, not rater_3
      const r1View = await request(app)
        .get(`/api/annotation/cases/${caseId}`)
        .set('Authorization', `Bearer ${rater1Token}`);
      expect(r1View.body.data.is_locked).toBe(true);

      const r3View = await request(app)
        .get(`/api/annotation/cases/${caseId}`)
        .set('Authorization', `Bearer ${rater3Token}`);
      expect(r3View.body.data.is_locked).toBe(false);
    });
  });

  describe('5. Stage B Hard Gate Enforcement', () => {
    it('should block Stage B access when Stage A submissions are incomplete (422)', async () => {
      const caseId = 'CE3-0002'; // Neither rater has submitted CE3-0002 yet

      const res = await request(app)
        .get(`/api/annotation/adjudication/cases/${caseId}`)
        .set('Authorization', `Bearer ${adjudicatorToken}`);

      expect(res.status).toBe(422);
      expect(res.body.errorType).toBe('StageBNotPermittedError');
      expect(res.body.error).toContain('incomplete Stage A submissions');
    });

    it('should permit Stage B access once all 3 raters have locked their decisions', async () => {
      const caseId = 'CE3-0003';

      // Submit all 3 raters
      await request(app)
        .post(`/api/annotation/cases/${caseId}/submit`)
        .set('Authorization', `Bearer ${rater1Token}`)
        .send({
          decision: 'SAME_INCIDENT',
          matched_candidate_id: 'INC-C-CE3-0003-00',
          confidence: 'HIGH',
          supporting_evidence: 'Exact location and matching dog description.',
          uncertainty_or_disagreement_reason: 'NONE'
        });

      await request(app)
        .post(`/api/annotation/cases/${caseId}/submit`)
        .set('Authorization', `Bearer ${rater2Token}`)
        .send({
          decision: 'SAME_INCIDENT',
          matched_candidate_id: 'INC-C-CE3-0003-00',
          confidence: 'HIGH',
          supporting_evidence: 'Duplicate animal complaint.',
          uncertainty_or_disagreement_reason: 'NONE'
        });

      await request(app)
        .post(`/api/annotation/cases/${caseId}/submit`)
        .set('Authorization', `Bearer ${rater3Token}`)
        .send({
          decision: 'SAME_INCIDENT',
          matched_candidate_id: 'INC-C-CE3-0003-00',
          confidence: 'HIGH',
          supporting_evidence: 'Verified stray animal report duplicate.',
          uncertainty_or_disagreement_reason: 'NONE'
        });

      // Now Stage B view activates successfully
      const res = await request(app)
        .get(`/api/annotation/adjudication/cases/${caseId}`)
        .set('Authorization', `Bearer ${adjudicatorToken}`);

      expect(res.status).toBe(200);
      const data = res.body.data;
      expect(data.case_id).toBe(caseId);
      expect(data.agreement_pattern).toBe('UNANIMOUS_3_0');
      expect(data.locked_human_ratings.rater_1.decision).toBe('SAME_INCIDENT');
      expect(data.locked_human_ratings.rater_2.decision).toBe('SAME_INCIDENT');
      expect(data.locked_human_ratings.rater_3.decision).toBe('SAME_INCIDENT');

      // Reference evidence is now visible to adjudicator
      expect(data.adjudication_reference_view).toBeDefined();
      expect(data.adjudication_reference_view.administrative_evidence_type).toBe(
        'ADMINISTRATIVE_LINKED_PARENT'
      );
    });
  });

  describe('6. Audit Logging and Integrity', () => {
    it('should retrieve audit trail recording submissions and access events', async () => {
      const res = await request(app)
        .get('/api/annotation/audit-logs?limit=20')
        .set('Authorization', `Bearer ${adjudicatorToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.logs)).toBe(true);
      expect(res.body.logs.length).toBeGreaterThan(0);

      const latestLog = res.body.logs[0];
      expect(latestLog).toHaveProperty('timestamp');
      expect(latestLog).toHaveProperty('event_type');
      expect(latestLog).toHaveProperty('actor');
      expect(latestLog).toHaveProperty('status');
    });
  });
});
