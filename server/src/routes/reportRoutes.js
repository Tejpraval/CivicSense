const express = require('express');
const router = express.Router();
const { createReport, getUserReports, getReportById } = require('../controllers/reportController');
const { protect } = require('../middleware/auth');
const { reportValidationRules } = require('../middleware/validate');

router.use(protect); // All report routes require authentication

router.post('/', ...reportValidationRules, createReport);
router.get('/', getUserReports);
router.get('/:id', getReportById);

module.exports = router;
