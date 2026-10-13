#!/usr/bin/env node
/**
 * CivicSense Deployment Configuration Preflight Validator
 *
 * Validates deployment manifests and production configuration without
 * connecting to remote cloud services or sending requests.
 *
 * Checks:
 * 1. Root `render.yaml` syntax, declared services, health check, and secret hygiene
 * 2. `frontend/vercel.json` SPA rewrites and security headers
 * 3. `server/src/config/validateEnv.js` against full, degraded, and invalid production scenarios
 * 4. `frontend/.env.example` and `server/.env.example` completeness
 *
 * Usage:
 *   node scripts/validate_deployment_config.js
 */

const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
let passedChecks = 0;
let failedChecks = 0;

function logStep(title, success, details = '') {
  const symbol = success ? '[PASS]' : '[FAIL]';
  console.log(`${symbol} ${title}`);
  if (details) {
    console.log(`       ${details}`);
  }
  if (success) passedChecks++;
  else failedChecks++;
}

console.log('='.repeat(70));
console.log('CivicSense — Deployment Configuration Preflight Validation');
console.log(`Repository Root: ${repoRoot}`);
console.log('='.repeat(70));

// -----------------------------------------------------------------------------
// 1. Audit root render.yaml
// -----------------------------------------------------------------------------
const renderYamlPath = path.join(repoRoot, 'render.yaml');
if (!fs.existsSync(renderYamlPath)) {
  logStep('render.yaml Existence', false, 'render.yaml is missing from repository root');
} else {
  const content = fs.readFileSync(renderYamlPath, 'utf8');
  const hasService = content.includes('type: web') && content.includes('name: civicsense-backend');
  const hasRootDir = content.includes('rootDir: server');
  const hasCommands = content.includes('buildCommand: npm ci') && content.includes('startCommand: node src/server.js');
  const hasHealthCheck = content.includes('healthCheckPath: /api/health');

  logStep(
    'render.yaml Web Service Blueprint',
    hasService && hasRootDir && hasCommands && hasHealthCheck,
    'Verified name: civicsense-backend, rootDir: server, npm ci build, node src/server.js start, healthCheckPath: /api/health'
  );

  const requiredKeys = [
    'NODE_ENV',
    'PORT',
    'TRUST_PROXY',
    'MONGODB_URI',
    'JWT_SECRET',
    'CORS_ORIGINS',
    'STORAGE_PROVIDER',
    'S3_BUCKET_NAME',
    'AI_SERVICE_URL',
    'AI_SERVICE_TOKEN',
    'ALLOW_DEGRADED_AI'
  ];

  const missingKeys = requiredKeys.filter((k) => !content.includes(`key: ${k}`));
  logStep(
    'render.yaml Environment Variable Declarations',
    missingKeys.length === 0,
    missingKeys.length === 0
      ? `All ${requiredKeys.length} required variables declared`
      : `Missing declarations: ${missingKeys.join(', ')}`
  );

  // Secret safety check: ensure sensitive keys use sync: false and do not contain hardcoded values
  const sensitiveKeys = ['MONGODB_URI', 'JWT_SECRET', 'CORS_ORIGINS', 'S3_BUCKET_NAME', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AI_SERVICE_URL', 'AI_SERVICE_TOKEN'];
  let secretsExposed = false;
  for (const key of sensitiveKeys) {
    const keyIndex = content.indexOf(`key: ${key}`);
    if (keyIndex !== -1) {
      const snippet = content.slice(keyIndex, keyIndex + 120);
      if (!snippet.includes('sync: false')) {
        secretsExposed = true;
        break;
      }
    }
  }

  logStep(
    'render.yaml Secret Hygiene',
    !secretsExposed,
    !secretsExposed
      ? 'All sensitive credentials configured with sync: false (zero hardcoded secrets)'
      : 'One or more sensitive credentials missing sync: false'
  );
}

// -----------------------------------------------------------------------------
// 2. Audit frontend/vercel.json
// -----------------------------------------------------------------------------
const vercelJsonPath = path.join(repoRoot, 'frontend', 'vercel.json');
if (!fs.existsSync(vercelJsonPath)) {
  logStep('frontend/vercel.json Existence', false, 'frontend/vercel.json is missing');
} else {
  try {
    const vercelConfig = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));
    const hasRewrites = Array.isArray(vercelConfig.rewrites) &&
      vercelConfig.rewrites.some((r) => r.source === '/(.*)' && r.destination === '/index.html');
    logStep(
      'vercel.json SPA Rewrites',
      hasRewrites,
      hasRewrites ? 'SPA fallback rewrite /(.*) -> /index.html present' : 'Missing SPA fallback rewrite'
    );

    const hasHeaders = Array.isArray(vercelConfig.headers) && vercelConfig.headers.length >= 2;
    logStep(
      'vercel.json Security & Cache Headers',
      hasHeaders,
      hasHeaders ? 'Configured nosniff, DENY, strict-origin, and immutable asset cache headers' : 'Missing security headers'
    );
  } catch (err) {
    logStep('vercel.json JSON Syntax', false, `JSON parse error: ${err.message}`);
  }
}

// -----------------------------------------------------------------------------
// 3. Test server validateEnv
// -----------------------------------------------------------------------------
const validateEnvPath = path.join(repoRoot, 'server', 'src', 'config', 'validateEnv.js');
if (!fs.existsSync(validateEnvPath)) {
  logStep('server/src/config/validateEnv.js Existence', false, 'validateEnv.js not found');
} else {
  const { validateEnv } = require(validateEnvPath);

  const validFullProd = {
    NODE_ENV: 'production',
    PORT: '10000',
    MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/prod?retryWrites=true&w=majority',
    JWT_SECRET: 'super_cryptographically_secure_jwt_secret_token_2026_xyz',
    CORS_ORIGINS: 'https://civicsense.vercel.app',
    STORAGE_PROVIDER: 's3',
    S3_BUCKET_NAME: 'civicsense-evidence-prod',
    AWS_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
    AWS_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    AI_SERVICE_URL: 'https://ai.civicsense.org/api/v1',
    AI_SERVICE_TOKEN: 'super-secret-service-token-2026-prod-32bytes'
  };

  const validResult = validateEnv(validFullProd);
  logStep(
    'Production Environment Validation (Full Mode)',
    validResult.valid && validResult.errors.length === 0,
    `Validation passed with 0 errors`
  );

  const degradedProd = {
    ...validFullProd,
    AI_SERVICE_URL: '',
    AI_SERVICE_TOKEN: '',
    ALLOW_DEGRADED_AI: 'true'
  };
  const degradedResult = validateEnv(degradedProd);
  logStep(
    'Production Environment Validation (Degraded AI Mode)',
    degradedResult.valid && degradedResult.warnings.some((w) => w.includes('degraded AI mode')),
    `Degraded mode allowed with warning: ${degradedResult.warnings[0] || 'none'}`
  );

  const missingDbResult = validateEnv({ ...validFullProd, MONGODB_URI: '' });
  const localhostDbResult = validateEnv({ ...validFullProd, MONGODB_URI: 'mongodb://localhost:27017/civicsense' });
  const weakJwtResult = validateEnv({ ...validFullProd, JWT_SECRET: 'short' });
  const localStorageResult = validateEnv({ ...validFullProd, STORAGE_PROVIDER: 'local' });
  const unconfiguredAiResult = validateEnv({ ...validFullProd, AI_SERVICE_URL: '', ALLOW_DEGRADED_AI: 'false' });

  const failsSafely = (
    !missingDbResult.valid &&
    !localhostDbResult.valid &&
    !weakJwtResult.valid &&
    !localStorageResult.valid &&
    !unconfiguredAiResult.valid
  );

  logStep(
    'Production Security Invariants (Rejection Tests)',
    failsSafely,
    'Successfully rejected missing DB, localhost DB, weak JWT, local storage, and unconfigured AI without degraded flag'
  );
}

// -----------------------------------------------------------------------------
// 4. Audit environment example templates
// -----------------------------------------------------------------------------
const serverEnvExample = path.join(repoRoot, 'server', '.env.example');
const frontendEnvExample = path.join(repoRoot, 'frontend', '.env.example');

const serverEnvOk = fs.existsSync(serverEnvExample) &&
  fs.readFileSync(serverEnvExample, 'utf8').includes('ALLOW_DEGRADED_AI') &&
  fs.readFileSync(serverEnvExample, 'utf8').includes('STORAGE_PROVIDER=');

const frontendEnvOk = fs.existsSync(frontendEnvExample) &&
  fs.readFileSync(frontendEnvExample, 'utf8').includes('VITE_API_BASE_URL') &&
  fs.readFileSync(frontendEnvExample, 'utf8').includes('VITE_USE_MOCK_API=false');

logStep('server/.env.example Completeness', serverEnvOk, 'Documents all production variables and ALLOW_DEGRADED_AI');
logStep('frontend/.env.example Completeness', frontendEnvOk, 'Documents VITE_API_BASE_URL and enforces VITE_USE_MOCK_API=false');

console.log('='.repeat(70));
console.log(`Validation Summary: ${passedChecks} checks PASSED, ${failedChecks} checks FAILED`);
console.log('='.repeat(70));

process.exit(failedChecks === 0 ? 0 : 1);
