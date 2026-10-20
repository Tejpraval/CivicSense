const express = require('express');
const router = express.Router();
const followUpController = require('../controllers/followUpController');
const { protect, authorize } = require('../middleware/auth');

// All follow-up engine management routes require authentication and supervisor/authority/admin role
router.use(protect);
router.use(authorize('supervisor', 'authority', 'admin'));

router.post('/process', followUpController.triggerProcessEvents);
router.post('/reconcile', followUpController.triggerReconciliation);
router.get('/events', followUpController.getEvents);
router.get('/stats', followUpController.getEventStats);

module.exports = router;
