const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getPendingResolutions,
  getResolutionById,
  verifyResolution,
  rejectResolution,
  getResolutionImage,
  analyzeVision
} = require('../controllers/resolutionController');

// All resolution routes require authentication
router.use(protect);

// Queue of resolutions pending supervisor/authority verification
router.get('/pending', authorize('supervisor', 'authority', 'admin'), getPendingResolutions);

// Authenticated image retrieval (submitted & historical evidence)
router.get('/:id/images/:filename', authorize('supervisor', 'authority', 'admin', 'field_worker'), getResolutionImage);

// Single resolution details (Field worker who submitted, supervisor, authority, admin)
router.get('/:id', authorize('supervisor', 'authority', 'admin', 'field_worker'), getResolutionById);

// Verification and Rejection/Rework decision endpoints (supervisor, authority, admin only)
router.post('/:id/verify', authorize('supervisor', 'authority', 'admin'), verifyResolution);
router.post('/:id/reject', authorize('supervisor', 'authority', 'admin'), rejectResolution);

// Vision AI comparative advisory assessment trigger (supervisor, authority, admin only)
router.post('/:id/analyze-vision', authorize('supervisor', 'authority', 'admin'), analyzeVision);

module.exports = router;
