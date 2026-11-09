/**
 * Annotation Service Integration Layer for Node.js Express Backend.
 * Bridges Node.js Express endpoints directly to the Python AnnotationAccessController.
 * Enforces secure password hashing (bcrypt), failed-attempt lockouts,
 * dynamic JWT secrets, and explicit token claims (iss, aud).
 */

const { spawn } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// Resolve path to the Python bridge script in ai-services
const BRIDGE_SCRIPT_PATH = path.resolve(
  __dirname,
  '../../../ai-services/evaluation/scripts/annotation_bridge.py'
);

const ADJUDICATOR_SECRET_TOKEN = 'PANEL_ADJUDICATOR_AUTH';

// Compromised passwords blocklist (previously exposed in development code/bundles)
const COMPROMISED_PASSWORDS = new Set([
  'Rater1@CivicEval2026',
  'Rater2@CivicEval2026',
  'Rater3@CivicEval2026',
  'AdjudicatorLead@CivicEval2026',
  'password',
  '123456',
  'admin'
]);

// JWT Claims Constants
const JWT_ISSUER = 'civicsense-annotation-authority';
const JWT_AUDIENCE = 'civicsense-research-panel';

/**
 * Resolve JWT secret with strict production requirement.
 * Never uses static fallback strings in production.
 */
function getJwtSecret() {
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.JWT_SECRET) {
      throw new Error('FATAL SECURITY ERROR: JWT_SECRET environment variable is mandatory in production.');
    }
    return process.env.JWT_SECRET;
  }
  // In development/test, use environment variable or generate process-lifetime cryptographically strong secret
  if (!process.env.JWT_SECRET) {
    if (!global._civicsenseRuntimeJwtSecret) {
      global._civicsenseRuntimeJwtSecret = crypto.randomBytes(32).toString('hex');
    }
    return global._civicsenseRuntimeJwtSecret;
  }
  return process.env.JWT_SECRET;
}

/**
 * Invoke Python AnnotationAccessController via annotation_bridge.py.
 * @param {string} command
 * @param {object} params
 * @returns {Promise<any>}
 */
function callPythonBridge(command, params = {}) {
  return new Promise((resolve, reject) => {
    const payload = { command, params };
    const pythonBin = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
    const py = spawn(pythonBin, [BRIDGE_SCRIPT_PATH], {
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8'
      }
    });

    let stdoutData = '';
    let stderrData = '';

    py.stdout.on('data', (chunk) => {
      stdoutData += chunk.toString('utf-8');
    });

    py.stderr.on('data', (chunk) => {
      stderrData += chunk.toString('utf-8');
    });

    py.on('error', (err) => {
      reject(new Error(`Failed to spawn Python process: ${err.message}`));
    });

    py.on('close', (code) => {
      if (!stdoutData.trim()) {
        return reject(
          new Error(`Python bridge exited with code ${code} without output: ${stderrData}`)
        );
      }

      try {
        const response = JSON.parse(stdoutData.trim());
        if (!response.success) {
          const err = new Error(response.error || 'Unknown annotation bridge error');
          err.errorType = response.error_type;
          return reject(err);
        }
        return resolve(response.data);
      } catch (parseErr) {
        return reject(
          new Error(`Failed to parse bridge output: ${stdoutData}. Stderr: ${stderrData}`)
        );
      }
    });

    // Write input payload via stdin and close
    py.stdin.write(JSON.stringify(payload));
    py.stdin.end();
  });
}

class AnnotationService {
  constructor() {
    this.failedAttempts = new Map(); // username -> { count: number, lockedUntil: number }
    this.MAX_FAILED_ATTEMPTS = 5;
    this.LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
    this.accounts = this._initializeAccounts();
  }

  /**
   * Initialize individually provisioned annotator accounts with bcrypt password hashes.
   * Enforces that in production, only bcrypt hashes are accepted via environment variables.
   * Plaintext password configuration in production is strictly rejected.
   * Contains zero hardcoded or literal passwords in source code.
   */
  _initializeAccounts() {
    const isProd = process.env.NODE_ENV === 'production';

    // In production, reject any plaintext password environment-variable configuration
    if (isProd) {
      const plaintextEnvs = [
        'ANNOTATOR_R1_PASSWORD',
        'ANNOTATOR_R2_PASSWORD',
        'ANNOTATOR_R3_PASSWORD',
        'ANNOTATOR_ADJUDICATOR_PASSWORD'
      ];
      for (const envKey of plaintextEnvs) {
        if (process.env[envKey]) {
          throw new Error(
            `FATAL SECURITY CONFIGURATION: Plaintext environment variable '${envKey}' is forbidden in production. ` +
            `Production requires salted bcrypt hashes configured via ${envKey}_HASH only.`
          );
        }
      }
    }

    // Helper to resolve hash strictly without literal passwords in source
    const resolveHash = (accountKey, envHashVar, testEnvPassVar) => {
      // 1. Production & standard: use bcrypt hash environment variable
      const envHash = process.env[envHashVar];
      if (envHash && envHash.trim()) {
        return envHash.trim();
      }

      // In production, unprovisioned accounts have null hash and cannot authenticate
      if (isProd) {
        return null;
      }

      // 2. In non-production (dev/test): allow test-only environment variable
      const testEnvPass = process.env[testEnvPassVar];
      if (testEnvPass && testEnvPass.trim()) {
        if (COMPROMISED_PASSWORDS.has(testEnvPass.trim())) {
          console.error(`[SECURITY WARNING] Compromised test password rejected for ${accountKey}.`);
          return null;
        }
        return bcrypt.hashSync(testEnvPass.trim(), 10);
      }

      // 3. In non-production without env vars: generate process-isolated random secret in memory
      // to ensure no default credentials exist and account can be configured via provisionAccountCredentials()
      const runtimeSecret = crypto.randomBytes(24).toString('base64url');
      return bcrypt.hashSync(runtimeSecret, 10);
    };

    return [
      {
        raterId: 'rater_1',
        username: 'rater_1',
        name: 'Human Specialist 1 (Rater 1)',
        role: 'annotator',
        description: 'Independent blinded evaluator for CivicEval-III cohort',
        passwordHash: resolveHash('rater_1', 'ANNOTATOR_R1_PASSWORD_HASH', 'TEST_ANNOTATOR_R1_PASSWORD')
      },
      {
        raterId: 'rater_2',
        username: 'rater_2',
        name: 'Human Specialist 2 (Rater 2)',
        role: 'annotator',
        description: 'Independent blinded evaluator for CivicEval-III cohort',
        passwordHash: resolveHash('rater_2', 'ANNOTATOR_R2_PASSWORD_HASH', 'TEST_ANNOTATOR_R2_PASSWORD')
      },
      {
        raterId: 'rater_3',
        username: 'rater_3',
        name: 'Human Specialist 3 (Rater 3)',
        role: 'annotator',
        description: 'Independent blinded evaluator for CivicEval-III cohort',
        passwordHash: resolveHash('rater_3', 'ANNOTATOR_R3_PASSWORD_HASH', 'TEST_ANNOTATOR_R3_PASSWORD')
      },
      {
        raterId: 'adjudicator',
        username: 'adjudicator',
        name: 'Senior Lead Adjudicator',
        role: 'adjudicator',
        description: 'Stage B Evidence-Assisted Panel Adjudication Lead',
        passwordHash: resolveHash('adjudicator', 'ANNOTATOR_ADJUDICATOR_PASSWORD_HASH', 'TEST_ANNOTATOR_ADJUDICATOR_PASSWORD')
      }
    ];
  }

  /**
   * Helper to re-provision an account password during runtime/testing.
   */
  provisionAccountCredentials(username, newPassword) {
    if (COMPROMISED_PASSWORDS.has(newPassword)) {
      throw new Error('Password rejected: previously compromised credential.');
    }
    const acc = this.accounts.find((a) => a.username.toLowerCase() === username.trim().toLowerCase());
    if (!acc) throw new Error(`Account ${username} not found`);
    acc.passwordHash = bcrypt.hashSync(newPassword, 10);
  }

  /**
   * Verify username and password credentials for an annotator or adjudicator.
   * Enforces bcrypt comparison, brute-force lockout, and generic error messaging.
   */
  async authenticate(username, password) {
    if (!username || !password) {
      return null;
    }

    const normUsername = username.trim().toLowerCase();

    // Check brute-force lockout
    const lockInfo = this.failedAttempts.get(normUsername);
    const now = Date.now();
    if (lockInfo && lockInfo.lockedUntil && now < lockInfo.lockedUntil) {
      const remainingSec = Math.ceil((lockInfo.lockedUntil - now) / 1000);
      const err = new Error(`Account locked due to consecutive failed attempts. Try again in ${remainingSec}s.`);
      err.code = 'ACCOUNT_LOCKED';
      throw err;
    }

    // Immediately reject compromised legacy passwords
    if (COMPROMISED_PASSWORDS.has(password.trim())) {
      try {
        await this.logEvent(
          'AUTH_LOGIN_REJECTED_COMPROMISED_CREDENTIAL',
          normUsername,
          null,
          'BLOCKED',
          { reason: 'Exposed legacy credential blocked' }
        );
      } catch (logErr) {
        console.warn('[AnnotationService] Failed to log compromised credential event:', logErr.message);
      }
      this._recordFailedAttempt(normUsername);
      return null;
    }

    const account = this.accounts.find((acc) => acc.username.toLowerCase() === normUsername);
    if (!account || !account.passwordHash) {
      this._recordFailedAttempt(normUsername);
      return null;
    }

    const isMatch = bcrypt.compareSync(password.trim(), account.passwordHash);
    if (!isMatch) {
      this._recordFailedAttempt(normUsername);
      return null;
    }

    // Reset failed attempts on successful login
    this.failedAttempts.delete(normUsername);

    const jwtSecret = getJwtSecret();
    const token = jwt.sign(
      {
        raterId: account.raterId,
        username: account.username,
        role: account.role,
        name: account.name
      },
      jwtSecret,
      {
        expiresIn: '8h',
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        subject: account.raterId
      }
    );

    try {
      await this.logEvent(
        'AUTH_LOGIN',
        account.raterId,
        null,
        'SUCCESS',
        { role: account.role }
      );
    } catch (logErr) {
      console.warn('[AnnotationService] Failed to log AUTH_LOGIN event:', logErr.message);
    }

    return {
      token,
      annotator: {
        raterId: account.raterId,
        username: account.username,
        role: account.role,
        name: account.name,
        description: account.description
      }
    };
  }

  _recordFailedAttempt(username) {
    const now = Date.now();
    const current = this.failedAttempts.get(username) || { count: 0, lockedUntil: null };
    current.count += 1;
    if (current.count >= this.MAX_FAILED_ATTEMPTS) {
      current.lockedUntil = now + this.LOCKOUT_DURATION_MS;
      try {
        this.logEvent(
          'AUTH_LOCKOUT_TRIGGERED',
          username,
          null,
          'LOCKED_OUT',
          { attempts: current.count, durationMinutes: 15 }
        );
      } catch (logErr) {
        console.warn('[AnnotationService] Failed to log AUTH_LOCKOUT_TRIGGERED event:', logErr.message);
      }
    }
    this.failedAttempts.set(username, current);
  }

  async getSummary() {
    return callPythonBridge('summary');
  }

  async getRaterSequence(raterId) {
    return callPythonBridge('rater_sequence', { rater_id: raterId });
  }

  async getStageAView(caseId, raterId) {
    return callPythonBridge('stage_a_view', { case_id: caseId, rater_id: raterId });
  }

  async submitStageARating(caseId, raterId, submission) {
    return callPythonBridge('submit_stage_a', {
      case_id: caseId,
      rater_id: raterId,
      submission
    });
  }

  async getAdjudicationCaseList() {
    return callPythonBridge('stage_b_case_list', {
      adjudicator_token: ADJUDICATOR_SECRET_TOKEN
    });
  }

  async getStageBView(caseId) {
    return callPythonBridge('stage_b_view', {
      case_id: caseId,
      adjudicator_token: ADJUDICATOR_SECRET_TOKEN
    });
  }

  async submitStageBConsensus(caseId, consensusSubmission) {
    return callPythonBridge('submit_stage_b', {
      case_id: caseId,
      adjudicator_token: ADJUDICATOR_SECRET_TOKEN,
      consensus: consensusSubmission
    });
  }

  async getAuditLogs(limit = 100) {
    return callPythonBridge('audit_logs', { limit });
  }

  async logEvent(eventType, actor, caseId = null, status = 'INFO', details = {}) {
    return callPythonBridge('log_event', {
      event_type: eventType,
      actor,
      case_id: caseId,
      status,
      details
    });
  }

  async resetSession() {
    this.failedAttempts.clear();
    return callPythonBridge('reset_session');
  }
}

const instance = new AnnotationService();
instance.getJwtSecret = getJwtSecret;
instance.JWT_ISSUER = JWT_ISSUER;
instance.JWT_AUDIENCE = JWT_AUDIENCE;

module.exports = instance;
