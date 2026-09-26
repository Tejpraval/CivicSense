const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getPendingResolutions,
  getResolutionById,
  verifyResolution,
  rejectResolution
} = require('../controllers/resolutionController');

// All resolution routes require authentication
router.use(protect);

// Queue of resolutions pending supervisor/authority verification
router.get('/pending', authorize('supervisor', 'authority', 'admin'), getPendingResolutions);

// Single resolution details (Field worker who submitted, supervisor, authority, admin)
router.get('/:id', authorize('supervisor', 'authority', 'admin', 'field_worker'), getResolutionById);

// Verification and Rejection/Rework decision endpoints (supervisor, authority, admin only)
router.post('/:id/verify', authorize('supervisor', 'authority', 'admin'), verifyResolution);
router.post('/:id/reject', authorize('supervisor', 'authority', 'admin'), rejectResolution);

module.exports = router;
