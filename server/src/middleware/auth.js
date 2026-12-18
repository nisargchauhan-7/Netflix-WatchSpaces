const { verifyAccess } = require('../services/auth');
const { unauthorized, forbidden } = require('../utils/errors');

function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthorized());
  try {
    const p = verifyAccess(token);
    req.user = { id: p.sub, role: p.role, name: p.name };
    return next();
  } catch (e) {
    return next(unauthorized(e.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token'));
  }
}

const RANK = { viewer: 2, host: 2, admin: 3 };
const hasRole = (userRole, minRole) => (RANK[userRole] || 0) >= RANK[minRole];

function requireRole(minRole) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!hasRole(req.user.role, minRole)) return next(forbidden(`Requires ${minRole} role`));
    return next();
  };
}

module.exports = { authenticate, requireRole, hasRole, RANK };