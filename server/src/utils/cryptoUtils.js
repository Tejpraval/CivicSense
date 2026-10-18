const crypto = require('crypto');

/**
 * Derives a consistent 32-byte key for AES-256-GCM encryption.
 * Uses REPAIR_CODE_SECRET or JWT_SECRET as key material.
 */
const getEncryptionKey = () => {
  const secret =
    process.env.REPAIR_CODE_SECRET ||
    process.env.JWT_SECRET ||
    'civicsense_jwt_secret_key_change_in_production_2026';
  return crypto.createHash('sha256').update(String(secret)).digest();
};

/**
 * Encrypts a plaintext repair confirmation code using authenticated AES-256-GCM.
 * Never exposes plaintext code in persistent storage.
 * @param {string|number} code - 6-digit confirmation code
 * @returns {string|null} Serialized encrypted string "ivHex:tagHex:cipherHex"
 */
const encryptRepairConfirmationCode = (code) => {
  if (!code) return null;
  const strCode = String(code).trim();
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12); // Recommended 96-bit IV for AES-GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  let encrypted = cipher.update(strCode, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
};

/**
 * Decrypts an authenticated AES-256-GCM encrypted confirmation code payload.
 * Verifies authenticity tag; returns null if tampered or invalid.
 * @param {string} encryptedPayload - "ivHex:tagHex:cipherHex"
 * @returns {string|null} Plaintext 6-digit code or null
 */
const decryptRepairConfirmationCode = (encryptedPayload) => {
  if (!encryptedPayload || typeof encryptedPayload !== 'string') return null;
  const parts = encryptedPayload.split(':');
  if (parts.length !== 3) return null;

  try {
    const [ivHex, tagHex, encryptedHex] = parts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch {
    return null;
  }
};

module.exports = {
  encryptRepairConfirmationCode,
  decryptRepairConfirmationCode
};
