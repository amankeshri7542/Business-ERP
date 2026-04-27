const express = require('express');
const rateLimit = require('express-rate-limit');
const authenticateJWT = require('../../middleware/authenticateJWT');
const controller = require('./ai.controller');

const router = express.Router();

// AI chat is expensive — 30 messages/min/IP cap
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many AI requests. Please slow down.', code: 'RATE_LIMIT' },
});

router.use(authenticateJWT);
router.post('/chat', aiLimiter, controller.chat);

module.exports = router;
