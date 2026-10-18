const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { handleReportUpload } = require('../middleware/upload');
const {
  getPendingResolutions,
  getResolutionById,
  getResolutionForReport,
  verifyResolution,
  rejectResolution,
  confirmResolution,
  confirmResolutionWithWorker,
  disputeResolution,
  requestConfirmationOtp,
  reopenResolution,
  getResolutionImage,
  analyzeVision
} = require('../controllers/resolutionController');

// All resolution routes require authentication
router.use(protect);

// Queue of resolutions pending supervisor/authority verification
router.get('/pending', authorize('supervisor', 'authority', 'admin'), getPendingResolutions);

// Retrieve active resolution for a given report (citizen owner or staff)
router.get('/report/:reportId', getResolutionForReport);

// Authenticated image retrieval (submitted & historical evidence) - both /images and /evidence routes
router.get('/:id/images/:filename', authorize('supervisor', 'authority', 'admin', 'field_worker', 'citizen'), getResolutionImage);
router.get('/:id/evidence/:filename', authorize('supervisor', 'authority', 'admin', 'field_worker', 'citizen'), getResolutionImage);

// Single resolution details (Field worker who submitted, supervisor, authority, admin, or linked citizen)
router.get('/:id', authorize('supervisor', 'authority', 'admin', 'field_worker', 'citizen'), getResolutionById);

// Verification and Rejection/Rework decision endpoints (supervisor, authority, admin only)
router.post('/:id/verify', authorize('supervisor', 'authority', 'admin'), verifyResolution);
router.post('/:id/reject', authorize('supervisor', 'authority', 'admin'), rejectResolution);

// Citizen confirmation, dispute, and controlled reopening endpoints (strictly citizen only)
router.post('/:id/confirmation-otp', authorize('citizen'), requestConfirmationOtp);
router.post('/:id/confirm', authorize('citizen'), confirmResolution);
router.post('/:id/dispute', authorize('citizen'), handleReportUpload, disputeResolution);
router.post('/:id/reopen', authorize('citizen'), handleReportUpload, reopenResolution);

// Field worker repair confirmation with citizen-presented code (field_worker only)
router.post('/:id/worker-confirm', authorize('field_worker'), confirmResolutionWithWorker);

// Vision AI comparative advisory assessment trigger (supervisor, authority, admin only)
router.post('/:id/analyze-vision', authorize('supervisor', 'authority', 'admin'), analyzeVision);

module.exports = router;

