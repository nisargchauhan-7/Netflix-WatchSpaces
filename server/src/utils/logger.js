// Minimal structured JSON logger. Never pass secrets/passwords/tokens in fields.
const REDACT = new Set(['password', 'passwordHash', 'token', 'refreshToken', 'accessToken', 'authorization']);

function redact(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = Array.isArray(obj) ? [] : {};
  Object.keys(obj).forEach((k) => {
    out[k] = REDACT.has(k) ? '[redacted]' : redact(obj[k]);
  });
  return out;
}

function log(level, msg, fields = {}) {
  if (process.env.NODE_ENV === 'test' && !process.env.LOG_IN_TEST) return;
  process.stdout.write(`${JSON.stringify({ t: new Date().toISOString(), level, msg, ...redact(fields) })}\n`);
}

module.exports = {
  info: (m, f) => log('info', m, f),
  warn: (m, f) => log('warn', m, f),
  error: (m, f) => log('error', m, f),
};
