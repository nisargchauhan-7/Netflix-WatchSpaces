const { verifyAccess } = require('../services/auth');
const { unauthorized, forbidden } = require('../utils/errors');

// Verifies the Bearer JWT and attaches req.user = { id, role, name }.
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

// Server-side RBAC. Every signed-in member can host a room, so 'viewer' and 'host' are one tier (the 'host' value is kept
// only so older accounts keep working). Admin is the only higher tier. Who controls a room is decided per room, not by role.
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
