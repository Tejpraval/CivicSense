const express = require('express');
const router = express.Router();
const {
  createReport,
  getUserReports,
  getReportById,
  getReportImage,
  analyzeReport
} = require('../controllers/reportController');
const { protect } = require('../middleware/auth');
const { reportValidationRules, parseMultipartReportBody } = require('../middleware/validate');
const { handleReportUpload } = require('../middleware/upload');

router.use(protect); // All report routes require authentication

router.post(
  '/',
  handleReportUpload,
  parseMultipartReportBody,
  ...reportValidationRules,
  createReport
);
router.get('/', getUserReports);
router.get('/:id/images/:filename', getReportImage);
router.get('/:reportId/images/:filename', getReportImage);
router.get('/:id', getReportById);
router.post('/:id/analyze', analyzeReport);

module.exports = router;
