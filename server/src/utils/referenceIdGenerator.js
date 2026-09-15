const crypto = require('crypto');

/**
 * Generates a unique readable reference identifier for civic reports.
 * Format: CS-YYYYMMDD-XXXX (e.g. CS-20260915-8F3A)
 */
const generateReferenceId = () => {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CS-${dateStr}-${randomHex}`;
};

module.exports = { generateReferenceId };
