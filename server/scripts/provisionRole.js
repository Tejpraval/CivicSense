/**
 * CivicSense Administrative Role Provisioning Script
 *
 * Safely updates an existing user's role to a privileged role (supervisor, authority, admin, field_worker).
 * Requires an explicit `--confirm` flag to prevent accidental mutations.
 * Never creates new accounts, never alters passwords or other fields, and never prints credentials.
 *
 * Usage:
 *   Dry run:
 *     node server/scripts/provisionRole.js --email <email> --role <role>
 *   Execute:
 *     node server/scripts/provisionRole.js --email <email> --role <role> --confirm
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const User = require('../src/models/User');

const ALLOWED_ROLES = ['supervisor', 'authority', 'admin', 'field_worker'];

/**
 * Parses CLI arguments supporting `--key val` and `--key=val` syntax.
 */
const parseArgs = (argv = process.argv.slice(2)) => {
  const parsed = {
    email: null,
    role: null,
    confirm: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
    } else if (arg === '--confirm') {
      parsed.confirm = true;
    } else if (arg.startsWith('--email=')) {
      parsed.email = arg.slice('--email='.length).trim();
    } else if (arg === '--email' && i + 1 < argv.length) {
      parsed.email = argv[++i].trim();
    } else if (arg.startsWith('--role=')) {
      parsed.role = arg.slice('--role='.length).trim().toLowerCase();
    } else if (arg === '--role' && i + 1 < argv.length) {
      parsed.role = argv[++i].trim().toLowerCase();
    }
  }

  return parsed;
};

const printHelp = () => {
  console.log(`
CivicSense Administrative Role Provisioning Utility

Usage:
  node server/scripts/provisionRole.js --email <email> --role <role> [--confirm]

Options:
  --email <email>   Target user's email address (case-insensitive)
  --role <role>     Permitted roles: ${ALLOWED_ROLES.join(', ')}
  --confirm         Required flag to execute modification (defaults to dry-run)
  --help, -h        Display this help message

Environment:
  MONGODB_URI       Required MongoDB connection string (loaded from server/.env)

Examples:
  Inspect planned change (safe dry-run):
    node server/scripts/provisionRole.js --email officer@example.com --role supervisor

  Apply role update:
    node server/scripts/provisionRole.js --email officer@example.com --role supervisor --confirm
`);
};

/**
 * Core role provisioning logic.
 *
 * @param {Object} options
 * @param {string} options.email - Target user email
 * @param {string} options.role - Target role
 * @param {boolean} options.confirm - Mutation confirmation flag
 * @param {string} [options.mongoUri] - Optional MongoDB URI override (defaults to process.env.MONGODB_URI)
 * @param {boolean} [options.quiet] - Suppress console output if true
 * @returns {Promise<{success: boolean, dryRun: boolean, message: string, user: Object}>}
 */
const provisionRole = async ({
  email,
  role,
  confirm = false,
  mongoUri = null,
  quiet = false
} = {}) => {
  const log = (...args) => {
    if (!quiet) console.log(...args);
  };
  const logError = (...args) => {
    if (!quiet) console.error(...args);
  };

  // 1. Validate Email argument
  if (!email || typeof email !== 'string' || !email.trim()) {
    logError("Error: Missing required argument '--email'.");
    throw new Error("Missing required argument '--email'.");
  }
  const cleanEmail = email.trim().toLowerCase();

  // Basic email syntax sanity check
  const emailRegex = /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/;
  if (!emailRegex.test(cleanEmail)) {
    logError(`Error: Invalid email format '${cleanEmail}'.`);
    throw new Error(`Invalid email format '${cleanEmail}'.`);
  }

  // 2. Validate Role argument
  if (!role || typeof role !== 'string' || !role.trim()) {
    logError("Error: Missing required argument '--role'.");
    throw new Error("Missing required argument '--role'.");
  }
  const targetRole = role.trim().toLowerCase();

  if (!ALLOWED_ROLES.includes(targetRole)) {
    logError(`Error: Invalid role '${targetRole}'. Allowed roles are: ${ALLOWED_ROLES.join(', ')}.`);
    throw new Error(`Invalid role '${targetRole}'. Allowed roles are: ${ALLOWED_ROLES.join(', ')}.`);
  }

  // 3. Connect to Database if not already connected
  const isExternalConnection = mongoose.connection.readyState === 1;
  const rawUri = mongoUri !== undefined && mongoUri !== null ? mongoUri : process.env.MONGODB_URI;
  const targetUri = typeof rawUri === 'string' ? rawUri.trim() : '';

  if (mongoUri !== null && mongoUri !== undefined && !targetUri) {
    logError("Database connection failure: Missing required 'MONGODB_URI' environment variable.");
    throw new Error("Database connection failure: Missing required 'MONGODB_URI' environment variable.");
  }

  if (!isExternalConnection) {
    if (!targetUri) {
      logError("Database connection failure: Missing required 'MONGODB_URI' environment variable.");
      throw new Error("Database connection failure: Missing required 'MONGODB_URI' environment variable.");
    }

    try {
      await mongoose.connect(targetUri);
      const dbName = mongoose.connection.name || 'unknown';
      const dbHost = mongoose.connection.host || 'unknown';
      log(`Connected to database '${dbName}' on host '${dbHost}' successfully.`);
    } catch (connErr) {
      logError(`Database connection failure: ${connErr.message}`);
      throw new Error(`Database connection failure: ${connErr.message}`);
    }
  }

  try {
    // 4. Find user by email (only select needed metadata; never retrieve password hash)
    const user = await User.findOne({ email: cleanEmail }).select('_id name email role createdAt');

    if (!user) {
      logError(`Error: User with email '${cleanEmail}' not found. Exiting safely without creating account.`);
      throw new Error(`User with email '${cleanEmail}' not found. Exiting safely without creating account.`);
    }

    const previousRole = user.role;

    // 5. Dry-run Mode (if --confirm is not passed)
    if (!confirm) {
      log('\n[DRY RUN] Target User Found:');
      log(`  ID:            ${user._id}`);
      log(`  Email:         ${user.email}`);
      log(`  Name:          ${user.name}`);
      log(`  Current Role:  ${previousRole}`);
      log(`  Target Role:   ${targetRole}`);
      log('\n[DRY RUN] No changes were made to the database.');
      log('To apply this role change, re-run with the --confirm flag.\n');

      return {
        success: true,
        dryRun: true,
        message: 'Dry run completed. No modifications made.',
        user: {
          id: user._id.toString(),
          email: user.email,
          previousRole,
          targetRole
        }
      };
    }

    // 6. Confirmed Mode: Atomic Update of ONLY the role field
    log('\nTarget User Found:');
    log(`  ID:            ${user._id}`);
    log(`  Email:         ${user.email}`);
    log(`  Name:          ${user.name}`);
    log(`  Previous Role: ${previousRole}`);
    log(`  New Role:      ${targetRole}`);

    // Update only the role field; zero other fields or users modified
    const updateResult = await User.updateOne(
      { _id: user._id },
      { $set: { role: targetRole } },
      { runValidators: true }
    );

    if (updateResult.matchedCount !== 1) {
      throw new Error('User record was not matched during update operation.');
    }

    log(`\nSUCCESS: User role successfully updated from '${previousRole}' to '${targetRole}'.\n`);

    return {
      success: true,
      dryRun: false,
      message: `User role successfully updated to '${targetRole}'.`,
      user: {
        id: user._id.toString(),
        email: user.email,
        previousRole,
        newRole: targetRole
      }
    };
  } finally {
    // Close connection if script initiated it
    if (!isExternalConnection && mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

/**
 * CLI Execution Entrypoint
 */
const main = async () => {
  const args = parseArgs();

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  try {
    await provisionRole({
      email: args.email,
      role: args.role,
      confirm: args.confirm
    });
    process.exit(0);
  } catch (err) {
    process.exit(1);
  }
};

if (require.main === module) {
  main();
}

module.exports = {
  ALLOWED_ROLES,
  parseArgs,
  provisionRole
};
