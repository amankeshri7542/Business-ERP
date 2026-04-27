const { streamChat } = require('./ai.service');

const MAX_HISTORY = 20; // keep last 20 messages
const MAX_MESSAGE_LEN = 1000;

async function chat(req, res) {
  const { message, history } = req.body || {};

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ success: false, error: 'message is required' });
  }
  if (message.length > MAX_MESSAGE_LEN) {
    return res.status(400).json({ success: false, error: `message too long (max ${MAX_MESSAGE_LEN})` });
  }

  // Sanitize history → keep only role/content, truncate to MAX_HISTORY
  const sanitized = Array.isArray(history)
    ? history
        .filter((m) => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant'))
        .slice(-MAX_HISTORY)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
    : [];

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // disable nginx buffering for SSE
  res.flushHeaders?.();

  // Heartbeat every 15s (keeps proxies/clients from timing out)
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => clearInterval(heartbeat));

  try {
    await streamChat(res, sanitized, message.trim());
  } catch (err) {
    console.error('[AI controller] unexpected error:', err);
    try {
      res.write(`event: error\ndata: ${JSON.stringify({ message: 'Server error' })}\n\n`);
    } catch {
      // socket already closed
    }
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}

module.exports = { chat };
