const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getCandidates,
  createIncident,
  getIncidents,
  getIncidentById,
  linkReport,
  unlinkReport,
  updateStatus,
  updatePriority
} = require('../controllers/incidentController');

// All incident endpoints are restricted to authority and admin roles
router.use(protect);
router.use(authorize('authority', 'admin'));

// Candidate retrieval for a citizen report
router.get('/candidates/:reportId', getCandidates);

// Incident creation and listing
router.route('/')
  .get(getIncidents)
  .post(createIncident);

// Individual incident details
router.route('/:id')
  .get(getIncidentById);

// Incident linking and unlinking
router.post('/:id/link', linkReport);
router.post('/:id/unlink', unlinkReport);

// Incident lifecycle updates
router.patch('/:id/status', updateStatus);
router.patch('/:id/priority', updatePriority);

module.exports = router;
