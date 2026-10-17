const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllRead,
  evaluateOverdue
} = require('../controllers/notificationController');

// All notification endpoints require valid JWT authentication
router.use(protect);

// User notification retrieval & unread count (strictly scoped to req.user)
router.get('/', getNotifications);
router.get('/unread-count', getUnreadCount);

// Read state modifications
router.patch('/mark-all-read', markAllRead);
router.patch('/:id/read', markAsRead);

// Authorized manual overdue assignment evaluation
router.post('/evaluate-overdue', authorize('supervisor', 'authority', 'admin'), evaluateOverdue);

module.exports = router;
