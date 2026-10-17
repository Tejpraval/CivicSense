const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getWorkerApplications,
  approveWorker,
  rejectWorker,
  updateWorkerStatus
} = require('../controllers/adminWorkerController');

// All worker administration routes require authentication
router.use(protect);

// View worker applications (supervisor, authority, admin)
router.get('/applications', authorize('supervisor', 'authority', 'admin'), getWorkerApplications);

// Approve or reject worker application (supervisor, admin)
router.post('/:id/approve', authorize('supervisor', 'admin'), approveWorker);
router.post('/:id/reject', authorize('supervisor', 'admin'), rejectWorker);

// Suspend or activate worker account (supervisor, admin)
router.patch('/:id/status', authorize('supervisor', 'admin'), updateWorkerStatus);

module.exports = router;
