const {
  encryptRepairConfirmationCode,
  decryptRepairConfirmationCode
} = require('../src/utils/cryptoUtils');

describe('CryptoUtils — Authenticated Encryption for Repair Confirmation Codes', () => {
  it('encrypts a 6-digit code and produces a 3-part serialized string', () => {
    const code = '849201';
    const encrypted = encryptRepairConfirmationCode(code);

    expect(encrypted).toBeDefined();
    expect(typeof encrypted).toBe('string');
    const parts = encrypted.split(':');
    expect(parts.length).toBe(3); // ivHex : tagHex : ciphertextHex
    expect(encrypted).not.toContain(code);
  });

  it('decrypts an encrypted payload back to the exact plaintext code', () => {
    const code = '719342';
    const encrypted = encryptRepairConfirmationCode(code);
    const decrypted = decryptRepairConfirmationCode(encrypted);

    expect(decrypted).toBe(code);
  });

  it('generates unique ciphertexts and IVs for identical codes (semantic security)', () => {
    const code = '123456';
    const enc1 = encryptRepairConfirmationCode(code);
    const enc2 = encryptRepairConfirmationCode(code);

    expect(enc1).not.toBe(enc2);
    expect(decryptRepairConfirmationCode(enc1)).toBe(code);
    expect(decryptRepairConfirmationCode(enc2)).toBe(code);
  });

  it('returns null when attempting to decrypt invalid or tampered ciphertext', () => {
    expect(decryptRepairConfirmationCode(null)).toBeNull();
    expect(decryptRepairConfirmationCode('')).toBeNull();
    expect(decryptRepairConfirmationCode('invalid:format')).toBeNull();
    expect(decryptRepairConfirmationCode('bad:payload:here')).toBeNull();

    // Tampered payload
    const valid = encryptRepairConfirmationCode('654321');
    const parts = valid.split(':');
    const tampered = `${parts[0]}:${parts[1]}:bad000000000`;
    expect(decryptRepairConfirmationCode(tampered)).toBeNull();
  });

  it('safely handles falsy input in encryptRepairConfirmationCode', () => {
    expect(encryptRepairConfirmationCode(null)).toBeNull();
    expect(encryptRepairConfirmationCode('')).toBeNull();
  });
});
