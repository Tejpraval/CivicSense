const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const app = require('./app');
const connectDB = require('./config/db');
const { validateEnv } = require('./config/validateEnv');
const { startFollowUpScheduler, stopFollowUpScheduler, reconcileAllRules } = require('./services/followUpEngine');

// Validate environment configuration before starting
const envValidation = validateEnv();
if (!envValidation.valid) {
  console.error('CRITICAL: Production environment validation failed:');
  envValidation.errors.forEach((err) => console.error(`  - ${err}`));
  if (process.env.NODE_ENV === 'production') {
    process.exit(1);
  }
}
if (envValidation.warnings.length > 0) {
  envValidation.warnings.forEach((warn) => console.warn(`Configuration warning: ${warn}`));
}

const PORT = process.env.PORT || 5000;

// Connect to Database and start server
const startServer = async () => {
  await connectDB();
  // Start unified follow-up engine scheduler (evaluates overdue work orders, evidence, backlogs, rework)
  startFollowUpScheduler();
  // Run one initial non-blocking reconciliation/triage pass shortly after startup
  setTimeout(() => {
    reconcileAllRules().catch((err) => {
      console.warn('[StartupReconcile] Initial follow-up/triage pass skipped:', err.message);
    });
  }, 15000).unref();
  const server = app.listen(PORT, () => {
    console.log(`CivicSense Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  });

  // Graceful shutdown handler
  const gracefulShutdown = (signal) => {
    console.log(`Received ${signal}. Starting graceful shutdown...`);
    stopFollowUpScheduler();
    server.close(async () => {
      console.log('HTTP server closed.');
      try {
        await mongoose.connection.close(false);
        console.log('MongoDB connection closed.');
        process.exit(0);
      } catch (err) {
        console.error(`Error during MongoDB disconnect: ${err.message}`);
        process.exit(1);
      }
    });

    // Force shutdown if cleanup hangs beyond 10 seconds
    setTimeout(() => {
      console.error('Graceful shutdown timed out after 10s. Forcing exit.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (err) => {
    console.error(`Unhandled Rejection Error: ${err && err.message ? err.message : err}`);
    server.close(() => process.exit(1));
  });

  return server;
};

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
