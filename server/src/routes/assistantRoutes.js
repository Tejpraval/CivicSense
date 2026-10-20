const express = require('express');
const router = express.Router();
const assistantController = require('../controllers/assistantController');
const { protect } = require('../middleware/auth');

// All assistant routes require authentication
router.use(protect);

router.post('/chat', assistantController.chat);
router.get('/quick-prompts', assistantController.getPrompts);

module.exports = router;
