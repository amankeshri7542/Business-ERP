const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load .env first (production defaults), then .env.local overrides keys for local dev.
// dotenv won't overwrite already-set keys, so we apply .env.local first, then fill gaps from .env.
const localEnv = path.resolve(__dirname, '.env.local');
if (fs.existsSync(localEnv)) {
  dotenv.config({ path: localEnv });
}
dotenv.config({ path: path.resolve(__dirname, '.env') });

// ─── Startup env var check ────────────────────────────────────────
const REQUIRED_ENV = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`[Server] FATAL: Missing required environment variables: ${missing.join(', ')}`);
  console.error('[Server] Copy .env.example to .env and fill in all required values.');
  process.exit(1);
}

const app = require('./src/app');
const { testConnection } = require('./src/config/db');

const PORT = process.env.PORT || 4000;

async function start() {
  await testConnection();

  app.listen(PORT, () => {
    console.log(`[Server] Hardware ERP API running on port ${PORT}`);
    console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
  });
}

start();
