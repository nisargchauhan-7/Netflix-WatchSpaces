// Fails fast on unsafe production settings, instead of starting a server that is quietly insecure.
// Returns { errors, warnings }; src/index.js refuses to start when errors is not empty.
function validateConfig(cfg, env = process.env) {
  const errors = [];
  const warnings = [];
  const prod = cfg.env === 'production';

  if (prod) {
    if (!cfg.jwt.secretFromEnv) errors.push('JWT_SECRET is not set (tokens would be signed with a random key that changes on every restart).');
    if (!cfg.jwt.refreshSecretFromEnv) errors.push('JWT_REFRESH_SECRET is not set.');
    if (cfg.jwt.secretFromEnv && cfg.jwt.secret.length < 32) errors.push('JWT_SECRET must be at least 32 characters.');
    if (cfg.jwt.refreshSecretFromEnv && cfg.jwt.refreshSecret.length < 32) errors.push('JWT_REFRESH_SECRET must be at least 32 characters.');
    if (cfg.jwt.secretFromEnv && cfg.jwt.secret === cfg.jwt.refreshSecret) errors.push('JWT_SECRET and JWT_REFRESH_SECRET must be different.');
    if (cfg.store === 'memory') errors.push('STORE=memory is for demos and tests only: all data is lost on restart.');
    if (!env.MONGO_URI) errors.push('MONGO_URI is not set.');
    if (cfg.seedOnBoot) errors.push('SEED_ON_BOOT=true would create demo accounts with a known password. Use "npm run seed:catalog" and "npm run create-admin" instead.');
    if (cfg.clientOrigin.some((o) => o === '*')) errors.push('CLIENT_ORIGIN must list exact origins, not "*".');
    if (cfg.clientOrigin.every((o) => /localhost|127\.0\.0\.1/.test(o))) warnings.push('CLIENT_ORIGIN only lists localhost: browsers on your real domain will be blocked by CORS.');
    if (!cfg.trustProxy) warnings.push('TRUST_PROXY is 0: behind nginx or a load balancer, every user shares one IP for rate limiting. Set TRUST_PROXY=1.');
    if (!cfg.llm.apiKey) warnings.push('No LLM configured: AI answers use the built-in extractive path (this is fine).');
  }
  if (cfg.jwt.accessTtlSeconds > 3600) errors.push('JWT_ACCESS_TTL_SECONDS must be 3600 or less (PRD).');
  return { errors, warnings };
}

module.exports = { validateConfig };
