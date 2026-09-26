const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const authRoutes = require('./routes/authRoutes');
const reportRoutes = require('./routes/reportRoutes');
const incidentRoutes = require('./routes/incidentRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const resolutionRoutes = require('./routes/resolutionRoutes');
const errorHandler = require('./middleware/errorHandler');

const path = require('path');
const app = express();

// Security HTTP headers with cross-origin policy allowing image display across origins
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

// Enable CORS
app.use(cors());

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

// Health Check Route
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'CivicSense Backend Engine is operational',
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/resolutions', resolutionRoutes);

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
