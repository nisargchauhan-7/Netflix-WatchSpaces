const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config');
const { bad, unauthorized, conflict } = require('../utils/errors');
const { sanitizeText, isEmail, isString } = require('../utils/sanitize');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SELF_SERVICE_ROLES = ['viewer', 'host']; // both mean "member" // admin can never be self-assigned

function signAccess(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.displayName }, config.jwt.secret, {
    expiresIn: config.jwt.accessTtlSeconds,
  });
}
function signRefresh(user) {
  return jwt.sign({ sub: user.id, jti: crypto.randomBytes(8).toString('hex') }, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshTtlSeconds,
  });
}
function verifyAccess(token) {
  return jwt.verify(token, config.jwt.secret); // throws on invalid/expired
}

const publicUser = (u) => ({
  id: u.id, email: u.email, displayName: u.displayName, role: u.role, plan: u.plan || 'free', preferences: u.preferences,
});

function createAuthService(repos) {
  async function issue(user) {
    const refreshToken = signRefresh(user);
    await repos.users.update(user.id, { refreshTokenHash: sha(refreshToken) });
    return {
      accessToken: signAccess(user),
      refreshToken,
      expiresIn: config.jwt.accessTtlSeconds,
      user: publicUser(user),
    };
  }

  return {
    async register({ email, password, displayName, role = 'viewer' }) {
      if (!isEmail(email)) throw bad('A valid email is required');
      if (!isString(password) || password.length < 8 || password.length > 100) throw bad('Password must be 8-100 characters');
      const name = sanitizeText(displayName, 40);
      if (name.length < 2) throw bad('Display name must be at least 2 characters');
      if (!SELF_SERVICE_ROLES.includes(role)) throw bad(`Role must be one of: ${SELF_SERVICE_ROLES.join(', ')}`);
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      try {
        const user = await repos.users.create({ email, displayName: name, passwordHash, role });
        return issue(user);
      } catch (e) {
        if (e.code === 11000) throw conflict('An account with that email already exists');
        throw e;
      }
    },

    async login({ email, password }) {
      if (!isString(email) || !isString(password)) throw bad('Email and password are required');
      const user = await repos.users.findByEmail(email);
      // Same error for unknown user / wrong password: no account enumeration.
      const ok = user && (await bcrypt.compare(password, user.passwordHash));
      if (!ok) throw unauthorized('Invalid email or password');
      return issue(user);
    },

    async refresh(refreshToken) {
      if (!isString(refreshToken)) throw bad('refreshToken is required');
      let payload;
      try { payload = jwt.verify(refreshToken, config.jwt.refreshSecret); } catch (e) { throw unauthorized('Invalid refresh token'); }
      const user = await repos.users.findById(payload.sub);
      if (!user || user.refreshTokenHash !== sha(refreshToken)) throw unauthorized('Refresh token revoked');
      return issue(user); // rotation: the old refresh token stops working
    },

    async changePassword(userId, { currentPassword, newPassword }) {
      if (!isString(currentPassword) || !isString(newPassword)) throw bad('Current and new password are required');
      if (newPassword.length < 8 || newPassword.length > 100) throw bad('New password must be 8-100 characters');
      if (newPassword === currentPassword) throw bad('Choose a password you have not used just now');
      const user = await repos.users.findById(userId);
      if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) throw unauthorized('Current password is incorrect');
      const updated = await repos.users.update(userId, { passwordHash: await bcrypt.hash(newPassword, config.bcryptRounds) });
      return issue(updated); // new tokens; every other device's refresh token stops working
    },

    async logout(userId) { await repos.users.update(userId, { refreshTokenHash: null }); },
    verifyAccess,
    publicUser,
  };
}

module.exports = { createAuthService, verifyAccess, signAccess };
