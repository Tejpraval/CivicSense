const express = require('express');
const router = express.Router();
const { register, login } = require('../controllers/authController');
const { registerValidationRules, loginValidationRules } = require('../middleware/validate');

router.post('/register', ...registerValidationRules, register);
router.post('/login', ...loginValidationRules, login);

module.exports = router;
