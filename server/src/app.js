const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const config = require('./config');
const { noSqlSanitize, sanitizeText } = require('./utils/sanitize');
const { HttpError, bad, forbidden, notFound } = require('./utils/errors');
const { authenticate, requireRole, hasRole } = require('./middleware/auth');
const { summarize } = require('./lib/episodes');
const { createAuthService } = require('./services/auth');
const { createBillingService } = require('./services/billing');
const { createRecommendationService } = require('./services/recommendations');
const { newInviteCode } = require('./utils/ids');
const { validateTimeline, parseTimeline, timelineSchema } = require('./ai/timelineSchema');
const { computeSessionStats } = require('./realtime/sessionStats');
const log = require('./utils/logger');
const { requestContext } = require('./middleware/requestContext');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const asBool = (v, d) => (typeof v === 'boolean' ? v : d);

function createApp({ repos, engine, gatewayRef = { current: null } }) {
  const app = express();
  const auth = createAuthService(repos);
  const billing = createBillingService(repos);
  const recs = createRecommendationService(repos);
  const gw = () => gatewayRef.current;
  const isLive = (id) => Boolean(gw() && gw().isLive(id));

  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.use(requestContext);
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  // Stripe signs the exact bytes it sends, so the webhook reads the raw body. It must be registered before express.json().
  app.post('/api/v1/billing/webhook', express.raw({ type: 'application/json', limit: '1mb' }), wrap(async (req, res) => {
    const event = billing.verifyWebhook(req.body.toString('utf8'), req.get('stripe-signature'));
    await billing.handleEvent(event);
    res.json({ received: true });
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(noSqlSanitize);

  // ---- health ---------------------------------------------------------------------------------
  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'api', store: config.store, uptimeSeconds: Math.round(process.uptime()) }));
  // Readiness: 200 only when the database answers. Load balancers and Docker use this; /health only says the process is up.
  app.get('/health/ready', wrap(async (_req, res) => {
    const dbOk = await repos.ping().then(() => true, () => false);
    res.status(dbOk ? 200 : 503).json({ status: dbOk ? 'ready' : 'not_ready', database: dbOk ? 'up' : 'down' });
  }));
  app.get('/health/realtime', (_req, res) => res.json(gw() ? gw().health() : { status: 'starting' }));
  app.get('/health/realtime/metrics', (_req, res) => res.json(gw() ? gw().metrics() : {}));

  const api = express.Router();
  const authLimiter = rateLimit({ windowMs: 60000, limit: config.env === 'test' ? 1000 : 30, standardHeaders: true, legacyHeaders: false });
  const askLimiter = rateLimit({ windowMs: 10000, limit: config.env === 'test' ? 1000 : 10, keyGenerator: (req) => (req.user ? req.user.id : req.ip), standardHeaders: true, legacyHeaders: false, validate: { keyGeneratorIpFallback: false } });

  // ---- auth -----------------------------------------------------------------------------------
  api.post('/auth/register', authLimiter, wrap(async (req, res) => res.status(201).json(await auth.register(req.body || {}))));
  api.post('/auth/login', authLimiter, wrap(async (req, res) => res.json(await auth.login(req.body || {}))));
  api.post('/auth/refresh', authLimiter, wrap(async (req, res) => res.json(await auth.refresh((req.body || {}).refreshToken))));
  api.post('/auth/logout', authenticate, wrap(async (req, res) => { await auth.logout(req.user.id); res.status(204).end(); }));
  api.get('/auth/me', authenticate, wrap(async (req, res) => {
    const u = await repos.users.findById(req.user.id);
    if (!u) throw notFound('User not found');
    res.json({ user: auth.publicUser(u) });
  }));
  api.patch('/auth/me/preferences', authenticate, wrap(async (req, res) => {
    const { subtitleLocale, genreAffinity, onboardingDone } = req.body || {};
    const u = await repos.users.findById(req.user.id);
    const prefs = { ...u.preferences };
    if (subtitleLocale !== undefined) {
      if (typeof subtitleLocale !== 'string' || !/^[a-z]{2}(-[A-Z]{2})?$/.test(subtitleLocale)) throw bad('subtitleLocale must look like "en" or "pt-BR"');
      prefs.subtitleLocale = subtitleLocale;
    }
    if (genreAffinity !== undefined) {
      if (!Array.isArray(genreAffinity) || genreAffinity.length > 10 || genreAffinity.some((g) => typeof g !== 'string')) throw bad('genreAffinity must be up to 10 strings');
      prefs.genreAffinity = genreAffinity.map((g) => sanitizeText(g, 30));
      recs.markDirty();
    }
    if (onboardingDone !== undefined) {
      if (typeof onboardingDone !== 'boolean') throw bad('onboardingDone must be true or false');
      prefs.onboardingDone = onboardingDone;
    }
    const updated = await repos.users.update(u.id, { preferences: prefs });
    res.json({ user: auth.publicUser(updated) });
  }));
  api.patch('/auth/me/profile', authenticate, wrap(async (req, res) => {
    const name = sanitizeText((req.body || {}).displayName, 40);
    if (name.length < 2) throw bad('Display name must be at least 2 characters');
    const updated = await repos.users.update(req.user.id, { displayName: name });
    res.json({ user: auth.publicUser(updated) });
  }));
  api.post('/auth/change-password', authenticate, authLimiter, wrap(async (req, res) => res.json(await auth.changePassword(req.user.id, req.body || {}))));

  // ---- catalog / timeline -----------------------------------------------------------------------
  api.get('/titles', authenticate, wrap(async (req, res) => {
    const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
    // the list leaves out every episode (they are large); the title page asks for them one title at a time
    res.json({ titles: (await repos.titles.list({ genre })).map(({ seasons, ...t }) => ({ ...t, ...summarize({ ...t, seasons }) })) });
  }));
  api.get('/titles/:id', authenticate, wrap(async (req, res) => {
    const t = await repos.titles.findById(req.params.id);
    if (!t) throw notFound('Title not found');
    const { timeline, ...rest } = t;
    res.json({ title: { ...rest, ...summarize(t), timelineEventCount: (timeline || []).length } });
  }));
  // PRD 7.3.2
  api.get('/titles/:id/timeline', authenticate, wrap(async (req, res) => {
    const t = await repos.titles.findById(req.params.id);
    if (!t) throw notFound('Title not found');
    const from = req.query.from === undefined ? 0 : Number(req.query.from);
    const to = req.query.to === undefined ? t.durationSeconds : Number(req.query.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to < from) throw bad('from/to must be numbers with 0 <= from <= to');
    // Clients may hydrate the whole timeline for subtitle rendering; the AI engine itself never looks ahead.
    const events = engine.eventsBetween(t, from, to);
    res.json({ titleId: t.id, from, to, subtitleVersion: t.subtitleVersion, events });
  }));

  // ---- admin: timeline management (server-enforced) -------------------------------------------
  const admin = express.Router();
  admin.use(authenticate, requireRole('admin'));
  admin.get('/timeline-schema', (_req, res) => res.json(timelineSchema));
  admin.post('/timeline/validate', wrap(async (req, res) => {
    const { content, format = 'json', durationSeconds } = req.body || {};
    if (typeof content !== 'string' || !['json', 'yaml'].includes(format)) throw bad('content (string) and format (json|yaml) are required');
    const parsed = parseTimeline(content, format);
    if (parsed.error) return res.status(422).json({ ok: false, errors: [{ path: '/', message: parsed.error }] });
    const result = validateTimeline(parsed.value, { durationSeconds });
    return res.status(result.ok ? 200 : 422).json({ ok: result.ok, errors: result.errors, eventCount: result.ok ? result.timeline.length : 0 });
  }));
  admin.post('/titles', wrap(async (req, res) => {
    const b = req.body || {};
    const name = sanitizeText(b.name, 120);
    const dur = Number(b.durationSeconds);
    if (!name || !Number.isFinite(dur) || dur <= 0) throw bad('name and a positive durationSeconds are required');
    const genres = Array.isArray(b.genres) ? b.genres.filter((g) => typeof g === 'string').map((g) => sanitizeText(g, 30)).slice(0, 6) : [];
    const t = await repos.titles.create({ name, description: sanitizeText(b.description, 600), durationSeconds: dur, genres, videoAssetUrl: typeof b.videoAssetUrl === 'string' ? b.videoAssetUrl.slice(0, 500) : '', posterUrl: typeof b.posterUrl === 'string' ? b.posterUrl.slice(0, 500) : '', year: Number(b.year) || undefined });
    recs.markDirty();
    res.status(201).json({ title: { ...t, timeline: undefined } });
  }));
  admin.put('/titles/:id/timeline', wrap(async (req, res) => {
    const t = await repos.titles.findById(req.params.id);
    if (!t) throw notFound('Title not found');
    const { content, format = 'json' } = req.body || {};
    if (typeof content !== 'string' || !['json', 'yaml'].includes(format)) throw bad('content (string) and format (json|yaml) are required');
    const parsed = parseTimeline(content, format);
    if (parsed.error) return res.status(422).json({ ok: false, errors: [{ path: '/', message: parsed.error }] });
    const result = validateTimeline(parsed.value, { durationSeconds: t.durationSeconds });
    if (!result.ok) return res.status(422).json({ ok: false, errors: result.errors }); // malformed uploads are rejected, nothing is saved
    await repos.titles.update(t.id, { timeline: result.timeline, hasTimeline: true, subtitleVersion: (t.subtitleVersion || 1) + 1 });
    res.json({ ok: true, eventCount: result.timeline.length, subtitleVersion: (t.subtitleVersion || 1) + 1 });
  }));
  admin.post('/recommendations/retrain', wrap(async (_req, res) => res.json(await recs.retrain())));
  api.use('/admin', admin);

  // ---- watch spaces ---------------------------------------------------------------------------
  async function loadMemberSpace(req) {
    const ws = await repos.watchSpaces.findById(req.params.id);
    if (!ws) throw notFound('Watch space not found');
    const member = ws.hostUserId === req.user.id || ws.participantIds.includes(req.user.id) || hasRole(req.user.role, 'admin');
    if (!member) throw forbidden('You are not a member of this watch space');
    return ws;
  }

  // PRD 7.3.1: only hosts (and admins) can create rooms.
  api.post('/watch-spaces', authenticate, requireRole('host'), wrap(async (req, res) => {
    const b = req.body || {};
    const title = await repos.titles.findById(String(b.titleId || ''));
    if (!title) throw bad('titleId does not match a title');
    if (!title.videoAssetUrl || !title.hasTimeline) throw bad('That title has no playable video/timeline yet');
    // Room size depends on the plan: Free 8, Pro 25, Studio 50 (admins 50).
    const me = (await repos.users.findById(req.user.id)) || req.user;
    const limit = billing.maxRoomFor(me);
    const max = b.maxParticipants === undefined ? Math.min(25, limit) : Number(b.maxParticipants);
    if (!Number.isInteger(max) || max < 2 || max > 50) throw bad('maxParticipants must be an integer between 2 and 50');
    if (max > limit) throw new HttpError(402, `Your ${billing.PLANS[billing.planOf(me)].name} plan allows rooms of up to ${limit} people. Upgrade to host more.`, { code: 'plan_limit', limit });
    const aiVerbosity = b.aiVerbosity === undefined ? 'normal' : b.aiVerbosity;
    if (!['minimal', 'normal', 'chatty'].includes(aiVerbosity)) throw bad('aiVerbosity must be minimal, normal or chatty');
    const privacy = b.privacy === undefined ? 'invite' : b.privacy;
    if (!['public', 'invite'].includes(privacy)) throw bad('privacy must be public or invite');
    let ws = null;
    for (let i = 0; i < 5 && !ws; i += 1) { // regenerate on the (rare) invite-code collision
      try {
        ws = await repos.watchSpaces.create({
          name: sanitizeText(b.name, 80) || `${title.name} watch party`, titleId: title.id, hostUserId: req.user.id,
          inviteCode: newInviteCode(), privacy, status: 'scheduled',
          settings: { maxParticipants: max, aiVerbosity, votingEnabled: asBool(b.votingEnabled, true), triviaEnabled: asBool(b.triviaEnabled, true) },
        });
      } catch (e) { if (e.code !== 11000) throw e; }
    }
    if (!ws) throw new HttpError(500, 'Could not allocate an invite code');
    res.status(201).json({ watchSpaceId: ws.id, inviteCode: ws.inviteCode, status: ws.status, hostUserId: ws.hostUserId, createdAt: ws.createdAt, name: ws.name });
  }));

  // ---- billing --------------------------------------------------------------------------------
  api.get('/billing/plans', wrap(async (_req, res) => res.json(billing.publicPlans())));
  api.post('/billing/checkout', authenticate, wrap(async (req, res) => {
    const me = await repos.users.findById(req.user.id);
    res.json(await billing.startCheckout(me, String((req.body || {}).plan || '')));
  }));
  api.post('/billing/demo-activate', authenticate, wrap(async (req, res) => {
    const me = await repos.users.findById(req.user.id);
    res.json({ user: auth.publicUser(await billing.demoActivate(me, String((req.body || {}).plan || ''))) });
  }));
  api.post('/billing/confirm', authenticate, wrap(async (req, res) => {
    const me = await repos.users.findById(req.user.id);
    res.json({ user: auth.publicUser(await billing.confirm(me, (req.body || {}).sessionId)) });
  }));
  api.post('/billing/cancel', authenticate, wrap(async (req, res) => {
    const me = await repos.users.findById(req.user.id);
    res.json({ user: auth.publicUser(await billing.cancel(me)) });
  }));

  api.get('/watch-spaces', authenticate, wrap(async (req, res) => {
    const list = await repos.watchSpaces.listForUser(req.user.id);
    const titles = new Map((await repos.titles.list()).map((t) => [t.id, t]));
    res.json({ watchSpaces: list.map((w) => ({ id: w.id, name: w.name, status: w.status, titleId: w.titleId, titleName: (titles.get(w.titleId) || {}).name, isHost: w.hostUserId === req.user.id, live: isLive(w.id), inviteCode: w.hostUserId === req.user.id ? w.inviteCode : undefined, createdAt: w.createdAt, stats: w.stats })) });
  }));

  api.post('/watch-spaces/join', authenticate, wrap(async (req, res) => {
    const code = sanitizeText((req.body || {}).inviteCode, 16).toUpperCase();
    const ws = code && await repos.watchSpaces.findByInviteCode(code);
    if (!ws || ws.status === 'ended') throw notFound('No active watch space for that code');
    if ((ws.bannedUserIds || []).includes(req.user.id)) throw forbidden('You were removed from this room');
    res.json({ watchSpaceId: ws.id, name: ws.name, inviteCode: ws.inviteCode, status: ws.status });
  }));

  api.get('/watch-spaces/:id', authenticate, wrap(async (req, res) => {
    const ws = await loadMemberSpace(req);
    const title = await repos.titles.findById(ws.titleId);
    res.json({ watchSpace: { id: ws.id, name: ws.name, status: ws.status, hostUserId: ws.hostUserId, settings: ws.settings, privacy: ws.privacy, inviteCode: ws.hostUserId === req.user.id ? ws.inviteCode : undefined, live: isLive(ws.id) }, title: { id: title.id, name: title.name, durationSeconds: title.durationSeconds, videoAssetUrl: title.videoAssetUrl } });
  }));

  api.get('/watch-spaces/:id/messages', authenticate, wrap(async (req, res) => {
    const ws = await loadMemberSpace(req);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    res.json({ messages: await repos.chat.recent(ws.id, limit) });
  }));

  // PRD 7.3.3. userId comes from the verified JWT, never from the request body.
  api.post('/watch-spaces/:id/ai/ask', authenticate, askLimiter, wrap(async (req, res) => {
    const ws = await loadMemberSpace(req);
    if (ws.status === 'ended') throw bad('This session has ended');
    const { question, currentTs } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) throw bad('question is required');
    const ts = Number(currentTs);
    if (!Number.isFinite(ts) || ts < 0) throw bad('currentTs must be a non-negative number');
    const g = gw();
    if (!g) throw new HttpError(503, 'Gateway not ready');
    const out = await g.ask({ watchSpaceId: ws.id, user: req.user, question, currentTs: ts });
    res.json({ answer: out.answer, sourceEvents: out.sourceEvents, sources: out.sources, grounded: out.grounded, generatedAt: out.generatedAt });
  }));

  api.get('/watch-spaces/:id/analytics', authenticate, wrap(async (req, res) => {
    const ws = await loadMemberSpace(req);
    const events = await repos.events.listByWatchSpace(ws.id);
    const fromLog = computeSessionStats(events, { startedAt: ws.startedAt, endedAt: ws.endedAt });
    res.json({ watchSpaceId: ws.id, status: ws.status, stats: fromLog, snapshot: ws.stats, eventCount: events.length, reconciled: ws.stats ? JSON.stringify(ws.stats) === JSON.stringify(fromLog) : null });
  }));

  // ---- interactions, recommendations, dashboard ------------------------------------------------
  api.post('/interactions', authenticate, wrap(async (req, res) => {
    const b = req.body || {};
    const title = await repos.titles.findById(String(b.titleId || ''));
    if (!title) throw bad('titleId does not match a title');
    const rating = b.rating === undefined || b.rating === null ? undefined : Number(b.rating);
    if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw bad('rating must be an integer 1-5');
    const watched = b.watchedSeconds === undefined ? undefined : Number(b.watchedSeconds);
    if (watched !== undefined && (!Number.isFinite(watched) || watched < 0)) throw bad('watchedSeconds must be >= 0');
    const existing = (await repos.interactions.byUser(req.user.id)).find((i) => i.titleId === title.id);
    const i = await repos.interactions.upsert({
      userId: req.user.id, titleId: title.id, rating,
      watchedSeconds: Math.min(title.durationSeconds, watched === undefined ? (existing ? existing.watchedSeconds : 0) : watched),
      completed: b.completed === undefined ? Boolean(existing && existing.completed) : Boolean(b.completed),
    });
    recs.markDirty();
    res.status(201).json({ interaction: i });
  }));
  api.get('/recommendations', authenticate, wrap(async (req, res) => {
    res.json({ recommendations: await recs.forUser(req.user.id, Math.min(20, Number(req.query.limit) || 10)), model: recs.status() });
  }));
  // ---- admin console: users, roles, usage (all admin-only, enforced here on the server) -----------
  const ROLES = ['viewer', 'host', 'admin'];
  api.get('/admin/users', authenticate, requireRole('admin'), wrap(async (_req, res) => {
    const [users, spaces] = await Promise.all([repos.users.all(), repos.watchSpaces.listAll()]);
    const hosted = new Map();
    spaces.forEach((w) => hosted.set(w.hostUserId, (hosted.get(w.hostUserId) || 0) + 1));
    res.json({ users: users.map((u) => ({ id: u.id, email: u.email, displayName: u.displayName, role: u.role, createdAt: u.createdAt, roomsHosted: hosted.get(u.id) || 0 })).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) });
  }));
  api.patch('/admin/users/:id/role', authenticate, requireRole('admin'), wrap(async (req, res) => {
    const role = (req.body || {}).role;
    if (!ROLES.includes(role)) throw bad(`Role must be one of: ${ROLES.join(', ')}`);
    if (req.params.id === req.user.id) throw bad('You cannot change your own role. Ask another admin.');
    const target = await repos.users.findById(req.params.id);
    if (!target) throw notFound('User not found');
    // Clearing the refresh token means the old role stops working as soon as the current access token expires.
    const updated = await repos.users.update(target.id, { role, refreshTokenHash: null });
    log.info('admin.role_changed', { requestId: req.id, by: req.user.id, target: target.id, from: target.role, to: role });
    res.json({ user: auth.publicUser(updated) });
  }));
  api.get('/admin/overview', authenticate, requireRole('admin'), wrap(async (_req, res) => {
    const [users, spaces, titles] = await Promise.all([repos.users.all(), repos.watchSpaces.listAll(), repos.titles.list({})]);
    const byRole = { viewer: 0, host: 0, admin: 0 };
    users.forEach((u) => { byRole[u.role] = (byRole[u.role] || 0) + 1; });
    const ended = spaces.filter((w) => w.status === 'ended' && w.stats);
    const sum = (k) => ended.reduce((n, w) => n + (w.stats[k] || 0), 0);
    const days = [];
    for (let i = 13; i >= 0; i -= 1) { const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); days.push({ date: d, sessions: 0 }); }
    spaces.forEach((w) => { const day = days.find((d) => d.date === String(w.createdAt || '').slice(0, 10)); if (day) day.sessions += 1; });
    const perTitle = new Map();
    spaces.forEach((w) => perTitle.set(w.titleId, (perTitle.get(w.titleId) || 0) + 1));
    const names = new Map(titles.map((t) => [t.id, t.name]));
    res.json({
      users: { total: users.length, byRole },
      titles: { total: titles.length, withTimeline: titles.filter((t) => t.hasTimeline).length },
      rooms: { total: spaces.length, live: spaces.filter((w) => isLive(w.id)).length, ended: ended.length },
      usage: {
        aiQuestions: sum('aiQuestions'), chatMessages: sum('chatMessages'), triviaCards: sum('triviaCards'),
        avgPeakParticipants: ended.length ? Math.round((sum('peakConcurrent') / ended.length) * 10) / 10 : 0,
        sessionsPerDay: days,
      },
      topTitles: [...perTitle.entries()].map(([id, n]) => ({ titleId: id, name: names.get(id) || 'Unknown', sessions: n })).sort((a, b) => b.sessions - a.sessions).slice(0, 5),
    });
  }));

  api.get('/dashboard', authenticate, wrap(async (req, res) => {
    const [titles, mine, interactions, recommendations] = await Promise.all([
      repos.titles.list(), repos.watchSpaces.listForUser(req.user.id), repos.interactions.byUser(req.user.id), recs.forUser(req.user.id, 10),
    ]);
    const tById = new Map(titles.map((t) => [t.id, t]));
    const space = (w) => ({ id: w.id, name: w.name, status: w.status, titleName: (tById.get(w.titleId) || {}).name, isHost: w.hostUserId === req.user.id, live: isLive(w.id), inviteCode: w.hostUserId === req.user.id ? w.inviteCode : undefined });
    res.json({
      recentlyWatched: interactions.slice(0, 10).map((i) => ({ title: tById.get(i.titleId), watchedSeconds: i.watchedSeconds, completed: i.completed, rating: i.rating })),
      quickRejoin: mine.filter((w) => w.status === 'live' || (w.status === 'scheduled' && isLive(w.id))).map(space),
      upcoming: mine.filter((w) => w.status === 'scheduled' && !isLive(w.id)).map(space),
      pastSessions: mine.filter((w) => w.status === 'ended').slice(0, 10).map((w) => ({ ...space(w), stats: w.stats, endedAt: w.endedAt })),
      recommendations,
    });
  }));

  app.use('/api/v1', api);
  app.use((_req, _res, next) => next(notFound('Route not found')));
  // eslint-disable-next-line no-unused-vars
  app.use((e, req, res, _next) => {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message, details: e.details });
    if (e && e.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body' });
    if (e && e.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    log.error('unhandled', { requestId: req.id, error: e && e.message, stack: config.env === 'production' ? undefined : e && e.stack });
    return res.status(500).json({ error: 'Internal server error', requestId: req.id });
  });

  return { app, services: { auth, recs } };
}

module.exports = { createApp };
