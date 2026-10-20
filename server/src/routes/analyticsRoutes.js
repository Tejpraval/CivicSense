const express = require('express');
const router = express.Router();
const analyticsController = require('../controllers/analyticsController');
const { protect, authorize } = require('../middleware/auth');

// All analytics endpoints require authentication and supervisor/authority/admin role
router.use(protect);
router.use(authorize('supervisor', 'authority', 'admin'));

// Operational Overview
router.get('/overview', analyticsController.getOverview);
router.get('/summary', analyticsController.getOverview);

// Department Performance & Backlog
router.get('/departments', analyticsController.getDepartments);

// Worker Operations & Workload
router.get('/workers', analyticsController.getWorkers);

// Time-Series Trends
router.get('/trends', analyticsController.getTrends);

// City-Level Intelligence (Phase F)
router.get('/city-intelligence', analyticsController.getCityIntelligence);

module.exports = router;
