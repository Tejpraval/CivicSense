const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getMyTasks,
  getAssignmentById,
  acceptAssignment,
  startAssignment,
  submitResolution
} = require('../controllers/assignmentController');

// All assignment routes require authentication
router.use(protect);

// Field worker task retrieval (least-privilege tasks assigned to authenticated worker)
router.get('/my-tasks', authorize('field_worker'), getMyTasks);

// Single assignment details (Field worker assigned to it, supervisor, authority, admin)
router.get('/:id', authorize('field_worker', 'supervisor', 'authority', 'admin'), getAssignmentById);

// Field worker status transitions & resolution submission
router.post('/:id/accept', authorize('field_worker'), acceptAssignment);
router.post('/:id/start', authorize('field_worker'), startAssignment);
router.post('/:id/resolution', authorize('field_worker'), submitResolution);

module.exports = router;
