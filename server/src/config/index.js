require('dotenv').config({ quiet: true });

const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

const config = {
  env: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 4000),
  store: process.env.STORE || 'mongo',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/watch_spaces',

  clientOrigin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((o) => o.trim()).filter(Boolean),

  trustProxy: num(process.env.TRUST_PROXY, 0),
  shutdownTimeoutMs: num(process.env.SHUTDOWN_TIMEOUT_MS, 10000),
  mongoConnectRetries: num(process.env.MONGO_CONNECT_RETRIES, 10),
  jwt: {
    secretFromEnv: Boolean(process.env.JWT_SECRET),
    refreshSecretFromEnv: Boolean(process.env.JWT_REFRESH_SECRET),
    secret: process.env.JWT_SECRET || require('crypto').randomBytes(32).toString('hex'),
    refreshSecret: process.env.JWT_REFRESH_SECRET || require('crypto').randomBytes(32).toString('hex'),
    accessTtlSeconds: Math.min(num(process.env.JWT_ACCESS_TTL_SECONDS, 900), 3600),
    refreshTtlSeconds: num(process.env.JWT_REFRESH_TTL_SECONDS, 60 * 60 * 24 * 7),
  },
  realtime: {
    reconnectGraceMs: num(process.env.RECONNECT_GRACE_MS, 8000),
    hostGraceMs: num(process.env.HOST_GRACE_MS, 10000),
    tickMs: num(process.env.TRIVIA_TICK_MS, 200),
    chatFlushMs: num(process.env.CHAT_FLUSH_MS, 2000),
    chatFlushCount: num(process.env.CHAT_FLUSH_COUNT, 20),
    seekSettleMs: num(process.env.SEEK_SETTLE_MS, 1200),
    voteDurationMs: num(process.env.VOTE_DURATION_MS, 15000),
    idleEndMs: num(process.env.IDLE_END_MS, 120000),
  },
  llm: {
    baseUrl: process.env.LLM_BASE_URL || '',
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || '',
    timeoutMs: num(process.env.LLM_TIMEOUT_MS, 2400),
  },
  bcryptRounds: num(process.env.BCRYPT_ROUNDS, process.env.NODE_ENV === 'test' ? 4 : 12),
  billing: {

    stripeKey: (process.env.STRIPE_SECRET_KEY || '').trim(),
    webhookSecret: (process.env.STRIPE_WEBHOOK_SECRET || '').trim(),

    demo: process.env.BILLING_DEMO ? process.env.BILLING_DEMO === 'true' : process.env.NODE_ENV !== 'production',

    publicUrl: (process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  },
  seedOnBoot: process.env.SEED_ON_BOOT === 'true',
};

module.exports = config;