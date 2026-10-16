/**
 * Tests for Administrative Role Provisioning Script (server/scripts/provisionRole.js)
 *
 * Validates:
 * 1. CLI argument parser syntax and flags
 * 2. Missing email and role validations
 * 3. Permitted vs disallowed role validation
 * 4. Safe failure on non-existent users (zero account creation)
 * 5. Dry-run mode without --confirm (zero database mutations)
 * 6. Confirmed role updates for all allowed roles (supervisor, authority, admin, field_worker)
 * 7. Integrity of other user fields during role update
 */

const mongoose = require('mongoose');
const { connectTestDB, clearTestDB, disconnectTestDB } = require('./setup');
const User = require('../src/models/User');
const {
  ALLOWED_ROLES,
  parseArgs,
  provisionRole
} = require('../scripts/provisionRole');

beforeAll(async () => {
  await connectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

describe('Administrative Role Provisioning - Argument Parsing', () => {
  it('should parse space-separated and equals-separated arguments correctly', () => {
    const args1 = ['--email', 'supervisor@example.com', '--role', 'supervisor', '--confirm'];
    const parsed1 = parseArgs(args1);
    expect(parsed1.email).toBe('supervisor@example.com');
    expect(parsed1.role).toBe('supervisor');
    expect(parsed1.confirm).toBe(true);

    const args2 = ['--email=officer@example.com', '--role=authority'];
    const parsed2 = parseArgs(args2);
    expect(parsed2.email).toBe('officer@example.com');
    expect(parsed2.role).toBe('authority');
    expect(parsed2.confirm).toBe(false);
  });

  it('should recognize --help and -h flags', () => {
    expect(parseArgs(['--help']).help).toBe(true);
    expect(parseArgs(['-h']).help).toBe(true);
  });
});

describe('Administrative Role Provisioning - Validation & Error Handling', () => {
  it('should reject when email argument is missing or empty', async () => {
    await expect(
      provisionRole({ role: 'supervisor', confirm: true, quiet: true })
    ).rejects.toThrow("Missing required argument '--email'.");

    await expect(
      provisionRole({ email: '   ', role: 'supervisor', confirm: true, quiet: true })
    ).rejects.toThrow("Missing required argument '--email'.");
  });

  it('should reject when email format is invalid', async () => {
    await expect(
      provisionRole({ email: 'not-an-email', role: 'supervisor', confirm: true, quiet: true })
    ).rejects.toThrow("Invalid email format 'not-an-email'.");
  });

  it('should reject when role argument is missing or empty', async () => {
    await expect(
      provisionRole({ email: 'test@example.com', confirm: true, quiet: true })
    ).rejects.toThrow("Missing required argument '--role'.");

    await expect(
      provisionRole({ email: 'test@example.com', role: '  ', confirm: true, quiet: true })
    ).rejects.toThrow("Missing required argument '--role'.");
  });

  it('should reject disallowed roles including citizen, superadmin, or arbitrary strings', async () => {
    // Only privileged operational roles allowed: supervisor, authority, admin, field_worker
    await expect(
      provisionRole({ email: 'test@example.com', role: 'citizen', confirm: true, quiet: true })
    ).rejects.toThrow(/Invalid role 'citizen'/);

    await expect(
      provisionRole({ email: 'test@example.com', role: 'superadmin', confirm: true, quiet: true })
    ).rejects.toThrow(/Invalid role 'superadmin'/);

    await expect(
      provisionRole({ email: 'test@example.com', role: 'guest', confirm: true, quiet: true })
    ).rejects.toThrow(/Invalid role 'guest'/);
  });

  it('should fail safely when user does not exist and NEVER create an account', async () => {
    const nonExistentEmail = 'ghost.user@example.com';

    await expect(
      provisionRole({
        email: nonExistentEmail,
        role: 'supervisor',
        confirm: true,
        quiet: true
      })
    ).rejects.toThrow(/User with email 'ghost.user@example.com' not found/);

    // Verify database remains empty and no user was created
    const userInDb = await User.findOne({ email: nonExistentEmail });
    expect(userInDb).toBeNull();
    const totalUsers = await User.countDocuments();
    expect(totalUsers).toBe(0);
  });

  it('should reject when programmatic mongoUri is empty or whitespace and make no database writes', async () => {
    await expect(
      provisionRole({
        email: 'officer@example.com',
        role: 'supervisor',
        mongoUri: '   ',
        confirm: true,
        quiet: true
      })
    ).rejects.toThrow(/Missing required 'MONGODB_URI'/);

    await expect(
      provisionRole({
        email: 'officer@example.com',
        role: 'supervisor',
        mongoUri: '',
        confirm: true,
        quiet: true
      })
    ).rejects.toThrow(/Missing required 'MONGODB_URI'/);

    // Verify database remains untouched and no user was created
    const userInDb = await User.findOne({ email: 'officer@example.com' });
    expect(userInDb).toBeNull();
    const totalUsers = await User.countDocuments();
    expect(totalUsers).toBe(0);
  });

  it('should fail safely in standalone CLI execution when MONGODB_URI is missing or empty', () => {
    const { execSync } = require('child_process');
    const path = require('path');
    const scriptPath = path.resolve(__dirname, '../scripts/provisionRole.js');

    try {
      execSync(`node "${scriptPath}" --email officer@example.com --role supervisor`, {
        env: { ...process.env, MONGODB_URI: '' },
        stdio: 'pipe'
      });
      // Should fail before reaching here
      expect(true).toBe(false);
    } catch (err) {
      expect(err.status).toBe(1);
      const combinedOutput = `${err.stdout?.toString() || ''} ${err.stderr?.toString() || ''}`;
      expect(combinedOutput).toContain("Missing required 'MONGODB_URI'");
    }
  });
});

describe('Administrative Role Provisioning - Dry Run Safety Mode', () => {
  it('should NOT modify the database when --confirm is omitted', async () => {
    // Create an initial citizen user
    const user = await User.create({
      name: 'Jane Citizen',
      email: 'jane@example.com',
      password: 'Password123',
      role: 'citizen'
    });

    const result = await provisionRole({
      email: 'jane@example.com',
      role: 'supervisor',
      confirm: false, // Dry run
      quiet: true
    });

    expect(result.success).toBe(true);
    expect(result.dryRun).toBe(true);
    expect(result.message).toContain('Dry run completed. No modifications made.');
    expect(result.user.previousRole).toBe('citizen');
    expect(result.user.targetRole).toBe('supervisor');

    // Verify in database: role is STILL 'citizen'
    const userAfterDryRun = await User.findById(user._id);
    expect(userAfterDryRun.role).toBe('citizen');
  });
});

describe('Administrative Role Provisioning - Confirmed Role Execution', () => {
  it.each(['supervisor', 'authority', 'admin', 'field_worker'])(
    'should successfully update role to %s when confirmed',
    async (targetRole) => {
      const email = `officer.${targetRole}@example.com`;
      const originalUser = await User.create({
        name: `Officer ${targetRole}`,
        email,
        password: 'Password123',
        role: 'citizen'
      });

      const result = await provisionRole({
        email,
        role: targetRole,
        confirm: true,
        quiet: true
      });

      expect(result.success).toBe(true);
      expect(result.dryRun).toBe(false);
      expect(result.user.previousRole).toBe('citizen');
      expect(result.user.newRole).toBe(targetRole);

      // Verify in database: role is updated
      const updatedUser = await User.findById(originalUser._id);
      expect(updatedUser.role).toBe(targetRole);

      // Verify all other fields were preserved untouched
      expect(updatedUser.name).toBe(originalUser.name);
      expect(updatedUser.email).toBe(originalUser.email);
      expect(updatedUser.createdAt.toISOString()).toBe(originalUser.createdAt.toISOString());
    }
  );

  it('should update role case-insensitively and trim input whitespace', async () => {
    const email = 'CaseSensitive@Example.COM';
    const user = await User.create({
      name: 'Case Test User',
      email: email.toLowerCase(),
      password: 'Password123',
      role: 'citizen'
    });

    const result = await provisionRole({
      email: '  CaseSensitive@Example.COM  ',
      role: '  SUPERVISOR  ',
      confirm: true,
      quiet: true
    });

    expect(result.success).toBe(true);
    expect(result.user.newRole).toBe('supervisor');

    const updatedUser = await User.findById(user._id);
    expect(updatedUser.role).toBe('supervisor');
  });

  it('should only update the target user and not touch other users in the database', async () => {
    const userA = await User.create({
      name: 'Target Citizen',
      email: 'target@example.com',
      password: 'Password123',
      role: 'citizen'
    });

    const userB = await User.create({
      name: 'Bystander Citizen',
      email: 'bystander@example.com',
      password: 'Password123',
      role: 'citizen'
    });

    await provisionRole({
      email: 'target@example.com',
      role: 'authority',
      confirm: true,
      quiet: true
    });

    const refreshedUserA = await User.findById(userA._id);
    const refreshedUserB = await User.findById(userB._id);

    expect(refreshedUserA.role).toBe('authority');
    expect(refreshedUserB.role).toBe('citizen'); // Untouched
  });
});
