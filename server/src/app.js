const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const authRoutes = require('./routes/authRoutes');
const reportRoutes = require('./routes/reportRoutes');
const incidentRoutes = require('./routes/incidentRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const resolutionRoutes = require('./routes/resolutionRoutes');
const adminWorkerRoutes = require('./routes/adminWorkerRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const followUpRoutes = require('./routes/followUpRoutes');
const agentRoutes = require('./routes/agentRoutes');
const assistantRoutes = require('./routes/assistantRoutes');
const annotationRoutes = require('./routes/annotationRoutes');
const errorHandler = require('./middleware/errorHandler');

const path = require('path');
const app = express();

// Configure reverse proxy trust for Render / Cloudflare / ALB load balancers
const isProd = process.env.NODE_ENV === 'production';
const trustProxySetting = process.env.TRUST_PROXY !== undefined
  ? (process.env.TRUST_PROXY === 'true' ? 1 : Number(process.env.TRUST_PROXY) || 0)
  : (isProd ? 1 : 0);

if (trustProxySetting) {
  app.set('trust proxy', trustProxySetting);
}

// Security HTTP headers with cross-origin policy allowing image display across origins
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

// Build list of allowed origins
const parseAllowedOrigins = () => {
  const raw = process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '';
  const configured = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (configured.length > 0) {
    return configured;
  }

  // Development defaults
  if (!isProd) {
    return [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:3000',
      'http://127.0.0.1:3000'
    ];
  }

  return [];
};

const allowedOrigins = parseAllowedOrigins();

// Hardened CORS policy: Rejects unauthorized origins while supporting credentials and preflight
const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser server-to-server or same-origin requests without Origin header
    if (!origin) {
      return callback(null, true);
    }

    if (allowedOrigins.includes(origin) || (!isProd && origin.startsWith('http://localhost:'))) {
      return callback(null, true);
    }

    const corsError = new Error(`CORS Error: Origin '${origin}' is not permitted.`);
    corsError.statusCode = 403;
    return callback(corsError, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  optionsSuccessStatus: 200
};

app.use(cors(corsOptions));

const { protect } = require('./middleware/auth');
const { getLegacyReportImage } = require('./controllers/reportController');

// Authenticated legacy report image serving (JWT + Report RBAC protected, no public static exposure)
app.get('/uploads/reports/:filename', protect, getLegacyReportImage);

// Express rate limiting for API protection
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === 'test' ? 10000 : 200, // limit each IP to 200 requests per windowMs (elevated in test)
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again after 15 minutes'
  }
});
app.use('/api', limiter);

// Body parser
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health Check Routes
// Liveness Check: verifies application process is operational
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'CivicSense Backend Engine is operational',
    status: 'operational',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// Readiness Check: verifies critical dependencies (database availability)
app.get('/api/health/ready', (req, res) => {
  const isDbConnected = mongoose.connection.readyState === 1;
  const dbStatus = isDbConnected ? 'connected' : 'disconnected';

  if (!isDbConnected) {
    return res.status(503).json({
      success: false,
      status: 'not_ready',
      message: 'Database dependency is unavailable',
      database: dbStatus,
      timestamp: new Date().toISOString()
    });
  }

  return res.status(200).json({
    success: true,
    status: 'ready',
    message: 'CivicSense Backend Engine and dependencies are ready',
    database: dbStatus,
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/resolutions', resolutionRoutes);
app.use('/api/admin/workers', adminWorkerRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/follow-up', followUpRoutes);
app.use('/api/agent', agentRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/annotation', annotationRoutes);

// 404 Route Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Resource not found: ${req.originalUrl}`
  });
});

// Global Error Handler Middleware
app.use(errorHandler);

module.exports = app;
