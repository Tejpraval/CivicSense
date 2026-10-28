const express = require('express');
const router = express.Router();
const agentController = require('../controllers/agentController');
const { protect, authorize } = require('../middleware/auth');

// All agent routes require authentication
router.use(protect);

// Phase C: Read-Only Queries & Context
router.post('/query', agentController.queryAgent);
router.get('/context/report/:id', agentController.getReportContext);
router.get('/context/incident/:id', authorize('supervisor', 'authority', 'admin', 'field_worker'), agentController.getIncidentContext);
router.get('/context/department/:dept', authorize('supervisor', 'authority', 'admin'), agentController.getDepartmentContext);

// Phase D: Controlled Agent Actions
router.post('/actions/propose', authorize('supervisor', 'authority', 'admin'), agentController.proposeAction);
router.get('/actions', authorize('supervisor', 'authority', 'admin'), agentController.listProposals);
router.get('/actions/:id', authorize('supervisor', 'authority', 'admin'), agentController.getProposal);
router.post('/actions/:id/review', authorize('supervisor', 'admin'), agentController.reviewProposal);
router.post('/actions/:id/execute', authorize('supervisor', 'admin'), agentController.executeAction);

// Autonomous Triage & Remediation (CivicOps Agent)
router.post('/triage/run', authorize('supervisor', 'admin'), agentController.triggerTriageRun);
router.get('/triage/status', authorize('supervisor', 'authority', 'admin'), agentController.getTriageStatus);
router.get('/triage/manual-review', authorize('supervisor', 'authority', 'admin'), agentController.getManualReviewQueue);

module.exports = router;
