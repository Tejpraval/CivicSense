/**
 * CivicSense Environment Configuration Validator
 *
 * Validates and enforces runtime configuration requirements across environments.
 * Strictly prevents dangerous fallbacks (localhost, mock mode, weak secrets) in production.
 *
 * Security: NEVER returns or logs raw secret values in errors or output.
 */

const validateEnv = (env = process.env) => {
  const isProduction = env.NODE_ENV === 'production';
  const errors = [];
  const warnings = [];

  // Check PORT
  const port = parseInt(env.PORT || '5000', 10);
  if (isNaN(port) || port <= 0 || port > 65535) {
    errors.push('PORT must be a valid port number between 1 and 65535.');
  }

  // Check AI_SIMILARITY_TIMEOUT_MS
  if (env.AI_SIMILARITY_TIMEOUT_MS && String(env.AI_SIMILARITY_TIMEOUT_MS).trim()) {
    const timeout = parseInt(String(env.AI_SIMILARITY_TIMEOUT_MS).trim(), 10);
    if (isNaN(timeout) || timeout <= 0) {
      warnings.push('AI_SIMILARITY_TIMEOUT_MS must be a positive integer in milliseconds; falling back to 45000ms default.');
    }
  }

  if (isProduction) {
    // 1. MONGODB_URI check
    if (!env.MONGODB_URI || !env.MONGODB_URI.trim()) {
      errors.push('MONGODB_URI is required in production.');
    } else {
      const uri = env.MONGODB_URI.trim();
      if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
        errors.push('MONGODB_URI must use a valid protocol (mongodb:// or mongodb+srv://).');
      }
      // Strictly prevent loopback or localhost fallbacks in production
      if (
        uri.includes('localhost') ||
        uri.includes('127.0.0.1') ||
        uri.includes('::1')
      ) {
        errors.push('MONGODB_URI must not point to localhost or loopback in production.');
      }
    }

    // 2. JWT_SECRET check
    const defaultPlaceholderSecrets = [
      'civicsense_jwt_secret_key_change_in_production_2026',
      'secret',
      'changeme',
      'jwt_secret',
      'default_secret'
    ];
    if (!env.JWT_SECRET || !env.JWT_SECRET.trim()) {
      errors.push('JWT_SECRET is required in production.');
    } else if (defaultPlaceholderSecrets.includes(env.JWT_SECRET.trim())) {
      errors.push('JWT_SECRET cannot use default development placeholder in production.');
    } else if (env.JWT_SECRET.trim().length < 32) {
      errors.push('JWT_SECRET must be at least 32 characters long in production.');
    }

    // 3. STORAGE_PROVIDER check
    const storageProvider = (env.STORAGE_PROVIDER || '').toLowerCase().trim();
    if (!storageProvider) {
      errors.push('STORAGE_PROVIDER is required in production and must be "s3" or "s3-compatible".');
    } else if (storageProvider === 's3' || storageProvider === 's3-compatible' || storageProvider === 'aws') {
      if (!env.S3_BUCKET_NAME || !env.S3_BUCKET_NAME.trim()) {
        errors.push('S3_BUCKET_NAME is required when STORAGE_PROVIDER is s3.');
      }
      if (env.S3_ENDPOINT && env.S3_ENDPOINT.trim()) {
        const ep = env.S3_ENDPOINT.trim();
        if (!ep.startsWith('http://') && !ep.startsWith('https://')) {
          errors.push('S3_ENDPOINT must use http:// or https:// protocol.');
        }
      }
      const hasAwsCreds = (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) ||
                          (env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY);
      if (!hasAwsCreds) {
        warnings.push('S3 credentials not explicitly set in environment; relying on IAM instance profile / role.');
      }
    } else if (storageProvider === 'local') {
      errors.push('STORAGE_PROVIDER cannot be "local" in production; persistent S3-compatible storage is required.');
    } else {
      errors.push(`STORAGE_PROVIDER "${storageProvider}" is unrecognized; must be "s3" or "s3-compatible".`);
    }

    // 4. AI_SERVICE configuration check
    if (!env.AI_SERVICE_URL || !env.AI_SERVICE_URL.trim()) {
      if (env.ALLOW_DEGRADED_AI === 'true') {
        warnings.push('AI_SERVICE_URL is not configured; running in explicit degraded AI mode without automated inference.');
      } else {
        errors.push('AI_SERVICE_URL is required in production for AI integration (or set ALLOW_DEGRADED_AI=true for explicit degraded mode).');
      }
    } else {
      const aiUrl = env.AI_SERVICE_URL.trim();
      if (!aiUrl.startsWith('http://') && !aiUrl.startsWith('https://')) {
        errors.push('AI_SERVICE_URL must use http:// or https:// protocol.');
      }
      if (
        aiUrl.includes('localhost') ||
        aiUrl.includes('127.0.0.1') ||
        aiUrl.includes('::1')
      ) {
        errors.push('AI_SERVICE_URL must not point to localhost or loopback in production.');
      }
      if (!env.AI_SERVICE_TOKEN || !env.AI_SERVICE_TOKEN.trim()) {
        errors.push('AI_SERVICE_TOKEN is required when AI_SERVICE_URL is configured in production.');
      } else if (env.AI_SERVICE_TOKEN.trim().length < 16) {
        errors.push('AI_SERVICE_TOKEN must be at least 16 characters long in production.');
      }
    }

    // 5. CORS Origins check
    const corsOrigins = env.CORS_ORIGINS || env.CORS_ORIGIN || env.FRONTEND_URL;
    if (!corsOrigins || !corsOrigins.trim()) {
      errors.push('CORS_ORIGINS is required in production to permit browser access.');
    }

    // 6. Deployed Demo Mode check
    if (env.ENABLE_DEPLOYED_DEMO_OTP === 'true') {
      if (!env.DEMO_OTP_ALLOWLIST || !env.DEMO_OTP_ALLOWLIST.trim()) {
        errors.push('DEMO_OTP_ALLOWLIST is required when ENABLE_DEPLOYED_DEMO_OTP is true in production.');
      } else {
        warnings.push('ENABLE_DEPLOYED_DEMO_OTP is active in production. Demo OTP simulation is enabled strictly for allowlisted test accounts.');
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
};

module.exports = { validateEnv };
