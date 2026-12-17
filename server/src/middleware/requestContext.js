const crypto = require('crypto');
const log = require('../utils/logger');

// Gives every request an id (returned in the X-Request-Id header and written to logs) and logs one line when it finishes.
function requestContext(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomBytes(8).toString('hex');
  res.setHeader('X-Request-Id', req.id);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    if (req.path === '/health' || req.path === '/health/ready') return; // keep health probes out of the logs
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    log.info('http.request', { requestId: req.id, method: req.method, path: req.baseUrl + req.path, status: res.statusCode, ms: Math.round(ms * 10) / 10, userId: req.user ? req.user.id : undefined });
  });
  next();
}

module.exports = { requestContext };
