// Real-time sync & event gateway (Socket.IO). One Socket.IO room per watchSpaceId.
// Authoritative playback state lives in memory per room; only coarse data is persisted
// (batched chat + session event log, session summary on end) per PRD 9.4.
const { Server } = require('socket.io');
const crypto = require('crypto');
const config = require('../config');
const log = require('../utils/logger');
const { sanitizeText } = require('../utils/sanitize');
const { verifyAccess } = require('../services/auth');
const { createState, currentPosition, transition, computeCorrection, driftOf } = require('./playbackState');
const { computeSessionStats } = require('./sessionStats');
const { tallyVotes } = require('../ai/engine');

const REACTIONS = new Set(['👍', '❤️', '😂', '😮', '👏', '🔥', '😢']);
const qualityOf = (rtt) => (rtt === null || rtt === undefined ? 'unknown' : rtt < 120 ? 'good' : rtt < 350 ? 'fair' : 'poor');

function createGateway({ httpServer, repos, engine, cfg = config.realtime, onInteraction = () => {}, corsOrigin = config.clientOrigin }) {
  const io = new Server(httpServer, { cors: { origin: corsOrigin, credentials: true } });
  const rooms = new Map();
  const loading = new Map();
  const startedAt = Date.now();
  const stats = { sockets: 0, eventsIn: 0, eventsOut: 0 };

  // ---- helpers --------------------------------------------------------------------------------
  const envelope = (room, event, payload) => ({ event, watchSpaceId: room.id, payload, ts: Date.now() });
  function emitRoom(room, event, payload) { stats.eventsOut += 1; io.to(room.id).emit(event, envelope(room, event, payload)); }
  function emitUser(room, userId, event, payload) {
    const p = room.participants.get(userId);
    if (p) p.sockets.forEach((sid) => io.to(sid).emit(event, envelope(room, event, payload)));
  }
  const err = (ack, message, code = 'bad_request') => { if (typeof ack === 'function') ack({ ok: false, error: message, code }); };
  const isHost = (room, userId) => room.hostId === userId;
  const connectedCount = (room) => [...room.participants.values()].filter((p) => p.sockets.size > 0).length;

  function logEvent(room, type, userId = null, meta = {}) {
    room.eventBuffer.push({ watchSpaceId: room.id, type, userId, at: new Date().toISOString(), meta });
    log.info('room.event', { correlationId: room.correlationId, watchSpaceId: room.id, type, userId, ...meta });
  }

  async function flush(room) {
    clearTimeout(room.flushTimer); room.flushTimer = null;
    const msgs = room.chatBuffer.splice(0); const evts = room.eventBuffer.splice(0);
    try {
      await repos.chat.insertMany(msgs);
      await repos.events.append(evts);
    } catch (e) {
      room.chatBuffer.unshift(...msgs); room.eventBuffer.unshift(...evts); // retry next flush
      log.error('flush.failed', { watchSpaceId: room.id, error: e.message });
    }
  }
  function scheduleFlush(room) {
    if (room.chatBuffer.length >= cfg.chatFlushCount) { flush(room); return; }
    if (!room.flushTimer) room.flushTimer = setTimeout(() => flush(room), cfg.chatFlushMs);
  }

  const positionNow = (room) => currentPosition(room.state, Date.now(), room.title.durationSeconds);
  const stateView = (room) => ({
    status: room.state.status,
    positionSeconds: positionNow(room),
    serverTime: Date.now(),
    resume: room.state.resume,
  });
  const presenceList = (room) => [...room.participants.values()].map((p) => ({
    userId: p.userId, displayName: p.displayName, isHost: isHost(room, p.userId), muted: room.muted.has(p.userId),
    quality: qualityOf(p.rtt), connected: p.sockets.size > 0,
  }));

  // ---- room lifecycle -----------------------------------------------------------------------
  async function getRoom(id) {
    if (rooms.has(id)) return rooms.get(id);
    if (loading.has(id)) return loading.get(id);
    const p = (async () => {
      const ws = await repos.watchSpaces.findById(id);
      if (!ws || ws.status === 'ended') return null;
      const title = await repos.titles.findById(ws.titleId);
      if (!title) return null;
      const last = await repos.chat.recent(id, 1);
      const room = {
        id, name: ws.name, inviteCode: ws.inviteCode, privacy: ws.privacy, settings: { ...ws.settings },
        title, hostId: ws.hostUserId, state: createState(), participants: new Map(),
        banned: new Set(ws.bannedUserIds || []), muted: new Set(), locked: false,
        seq: last.length ? last[last.length - 1].seq || 0 : 0, chatBuffer: [], eventBuffer: [], flushTimer: null,
        lastTick: 0, ticker: null, hostTimer: null, hostDisconnected: false, vote: null, applied: {},
        pinned: [], offered: new Set(), correlationId: crypto.randomBytes(6).toString('hex'), idleTimer: null,
        metrics: { driftSamples: [], maxDrift: 0, corrections: 0 }, startedAt: ws.startedAt || null, seekTimer: null,
        lastMsgAt: new Map(), lastAskAt: new Map(),
      };
      room.ticker = setInterval(() => tick(room), cfg.tickMs);
      if (room.ticker.unref) room.ticker.unref();
      rooms.set(id, room);
      return room;
    })();
    loading.set(id, p);
    try { return await p; } finally { loading.delete(id); }
  }

  // The host never sends drift reports (it is the reference), so track how far it has watched from the room clock.
  function trackHost(room) {
    const h = room.participants.get(room.hostId);
    if (h) h.maxPosition = Math.max(h.maxPosition || 0, positionNow(room));
  }

  function tick(room) {
    if (room.state.status !== 'playing' || room.hostDisconnected) return;
    trackHost(room);
    const pos = positionNow(room);
    const prev = room.lastTick;
    room.lastTick = pos;
    if (pos <= prev) return;
    if (room.settings.triviaEnabled) {
      engine.dueCards(room.title, prev, pos, room.settings.aiVerbosity).forEach((e) => {
        emitRoom(room, 'room.ai.trivia', {
          eventId: e.id, kind: e.type, title: e.name || e.term || null, text: e.text || e.definition, tsSeconds: e.ts,
        });
        logEvent(room, 'trivia', null, { eventId: e.id });
      });
    }
    // Offer approaching variation points to the host (never applied without host/vote approval).
    room.title.timeline.filter((e) => e.type === 'variationPoint' && !room.applied[e.variationId] && !room.offered.has(e.variationId)
      && e.ts - 10 <= pos && e.ts > pos - 1).forEach((e) => {
      room.offered.add(e.variationId);
      emitUser(room, room.hostId, 'room.variation.offer', { variationId: e.variationId, options: e.options, tsSeconds: e.ts, votingEnabled: room.settings.votingEnabled });
    });
  }

  function setState(room, action, opts) {
    const r = transition(room.state, action, { ...opts, now: Date.now(), durationSeconds: room.title.durationSeconds });
    if (!r.ok) return r;
    room.state = r.state;
    trackHost(room);
    room.lastTick = positionNow(room) - (action === 'seek' ? 0.001 : 0);
    if (action === 'seek') {
      clearTimeout(room.seekTimer);
      room.seekTimer = setTimeout(() => { // fallback if the host never reports seekDone
        if (room.state.status === 'seeking') { broadcastPlayback(room, 'seekDone', room.hostId); }
      }, cfg.seekSettleMs);
    }
    return r;
  }

  function broadcastPlayback(room, action, issuedBy) {
    if (action === 'seekDone') {
      const r = setState(room, 'seekDone', {});
      if (!r.ok) return;
    }
    const s = stateView(room);
    emitRoom(room, 'room.playback.update', { state: action === 'seekDone' ? (s.status === 'playing' ? 'play' : 'pause') : action, action, status: s.status, positionSeconds: s.positionSeconds, serverTime: s.serverTime, issuedBy });
  }

  function promoteHost(room, userId, reason) {
    const p = room.participants.get(userId);
    if (!p) return false;
    room.hostId = userId;
    room.hostDisconnected = false;
    repos.watchSpaces.update(room.id, { hostUserId: userId }).catch(() => {});
    emitRoom(room, 'room.host.changed', { hostId: userId, hostName: p.displayName, reason, participants: presenceList(room) });
    logEvent(room, 'host_changed', userId, { reason });
    return true;
  }

  function onHostGone(room) {
    // Deterministic: pause for everyone immediately, flag the room, then promote after a grace window.
    room.hostDisconnected = true;
    if (room.state.status !== 'paused') {
      const r = setState(room, 'pause', {});
      if (r.ok) broadcastPlayback(room, 'pause', 'system');
    }
    emitRoom(room, 'room.host.disconnected', { graceMs: cfg.hostGraceMs, participants: presenceList(room) });
    logEvent(room, 'host_disconnected', room.hostId);
    clearTimeout(room.hostTimer);
    room.hostTimer = setTimeout(() => {
      if (!room.hostDisconnected) return;
      const next = [...room.participants.values()]
        .filter((p) => p.userId !== room.hostId && p.sockets.size > 0)
        .sort((a, b) => a.joinedAt - b.joinedAt || (a.userId < b.userId ? -1 : 1))[0]; // earliest joiner wins
      if (next) promoteHost(room, next.userId, 'host_timeout');
    }, cfg.hostGraceMs);
  }

  function removeParticipant(room, userId, reason = 'left') {
    const p = room.participants.get(userId);
    if (!p) return;
    clearTimeout(p.leaveTimer);
    room.participants.delete(userId);
    emitRoom(room, 'room.presence.update', { participantId: userId, displayName: p.displayName, action: 'left', reason, participantCount: room.participants.size, participants: presenceList(room) });
    logEvent(room, 'leave', userId, { reason });
    room.finished = room.finished || new Map();
    room.finished.set(userId, p);
    if (room.participants.size === 0) {
      room.idleTimer = setTimeout(() => endRoom(room, 'idle'), cfg.idleEndMs || 120000);
      if (room.idleTimer.unref) room.idleTimer.unref();
    }
  }

  async function endRoom(room, reason = 'ended_by_host') {
    if (!rooms.has(room.id)) return null;
    rooms.delete(room.id);
    clearInterval(room.ticker); clearTimeout(room.hostTimer); clearTimeout(room.seekTimer); clearTimeout(room.idleTimer);
    if (room.vote) clearTimeout(room.vote.timer);
    [...room.participants.values()].forEach((p) => clearTimeout(p.leaveTimer));
    // Participants still present leave "implicitly" so the log is complete and peaks reconcile.
    [...room.participants.values()].forEach((p) => logEvent(room, 'leave', p.userId, { reason: 'session_end' }));
    trackHost(room);
    const everyone = new Map([...(room.finished || new Map()), ...room.participants]);
    const endedAt = new Date().toISOString();
    logEvent(room, 'session_end', null, { reason });
    await flush(room);
    const events = await repos.events.listByWatchSpace(room.id);
    const summary = computeSessionStats(events, { startedAt: room.startedAt, endedAt });
    await repos.watchSpaces.update(room.id, { status: 'ended', endedAt, stats: summary });
    emitRoom(room, 'room.ended', { reason, stats: summary });
    // Feed the recommender: one interaction per participant.
    const ids = [...everyone.keys()];
    const dur = room.title.durationSeconds;
    await Promise.all(ids.map(async (uid) => {
      const p = everyone.get(uid);
      const watched = Math.min(dur, Math.round(Math.max(p.maxPosition || 0, 0)));
      await repos.interactions.upsert({
        userId: uid, titleId: room.title.id, watchedSeconds: watched, completed: watched >= 0.9 * dur,
        coWatchedWith: ids.filter((x) => x !== uid),
      });
    })).catch((e) => log.error('interaction.failed', { error: e.message }));
    onInteraction();
    io.in(room.id).socketsLeave(room.id);
    return summary;
  }

  // ---- AI (shared by sockets and REST) ------------------------------------------------------
  async function ask({ watchSpaceId, user, question, currentTs }) {
    const room = rooms.get(watchSpaceId);
    const title = room ? room.title : null;
    const t0 = Date.now();
    const ts = room ? positionNow(room) : currentTs; // live rooms: trust the room clock, not the client
    const answer = await engine.ask({ title: title || (await loadTitleForSpace(watchSpaceId)), currentTs: ts, question });
    const payload = {
      questionId: crypto.randomBytes(6).toString('hex'), userId: user.id, displayName: user.name,
      question: sanitizeText(question, 300), ...answer, tsSeconds: ts, latencyMs: Date.now() - t0,
    };
    log.info('ai.exchange', { correlationId: room ? room.correlationId : undefined, watchSpaceId, userId: user.id, question: payload.question, answer: answer.answer, sourceEvents: answer.sourceEvents, grounded: answer.grounded, mode: answer.mode || 'none', atSeconds: Math.round(ts), latencyMs: payload.latencyMs });
    if (room) {
      room.seq += 1;
      room.chatBuffer.push({ watchSpaceId: room.id, userId: null, displayName: 'AI Co-Pilot', type: 'ai_answer', body: answer.answer, seq: room.seq, tsSeconds: ts, meta: { question: payload.question, sourceEvents: answer.sourceEvents, askedBy: user.id } });
      logEvent(room, 'ai_question', user.id, { grounded: answer.grounded, latencyMs: payload.latencyMs });
      scheduleFlush(room);
      emitRoom(room, 'room.ai.answer', { ...payload, seq: room.seq });
    } else {
      await repos.events.append([{ watchSpaceId, type: 'ai_question', userId: user.id, at: new Date().toISOString(), meta: { grounded: answer.grounded, latencyMs: payload.latencyMs } }]);
    }
    return payload;
  }
  async function loadTitleForSpace(watchSpaceId) {
    const ws = await repos.watchSpaces.findById(watchSpaceId);
    return repos.titles.findById(ws.titleId);
  }

  // ---- socket wiring ------------------------------------------------------------------------
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next(new Error('unauthorized'));
    try {
      const p = verifyAccess(token);
      socket.data.user = { id: p.sub, role: p.role, name: p.name };
      socket.data.exp = p.exp;
      return next();
    } catch (e) { return next(new Error(e.name === 'TokenExpiredError' ? 'token_expired' : 'unauthorized')); }
  });

  // Re-validate the JWT on room-sensitive actions, not just at handshake.
  function guard(socket, ack) {
    if (socket.data.exp * 1000 <= Date.now()) {
      socket.emit('auth.expired', { ts: Date.now() });
      err(ack, 'Token expired', 'token_expired');
      return false;
    }
    return true;
  }
  function ctx(socket, ack) {
    if (!guard(socket, ack)) return null;
    const room = rooms.get(socket.data.watchSpaceId);
    if (!room) { err(ack, 'Not in a room', 'not_in_room'); return null; }
    const user = socket.data.user;
    if (!room.participants.has(user.id)) { err(ack, 'Not a participant', 'not_in_room'); return null; }
    return { room, user, me: room.participants.get(user.id) };
  }
  function hostCtx(socket, ack) {
    const c = ctx(socket, ack);
    if (!c) return null;
    // Server-side RBAC on the socket path: room host (or platform admin) only.
    if (!isHost(c.room, c.user.id) && c.user.role !== 'admin') { err(ack, 'Only the host can do that', 'forbidden'); return null; }
    return c;
  }

  io.on('connection', (socket) => {
    stats.sockets += 1;
    const user = socket.data.user;

    socket.on('auth.refresh', ({ token } = {}, ack) => {
      try {
        const p = verifyAccess(token);
        if (p.sub !== user.id) throw new Error('mismatch');
        socket.data.exp = p.exp; socket.data.user = { id: p.sub, role: p.role, name: p.name };
        if (typeof ack === 'function') ack({ ok: true });
      } catch (e) { err(ack, 'Invalid token', 'unauthorized'); }
    });

    socket.on('room.join', async (data = {}, ack) => {
      stats.eventsIn += 1;
      if (!guard(socket, ack)) return;
      try {
        const room = await getRoom(String(data.watchSpaceId || ''));
        if (!room) return err(ack, 'Watch space not found or already ended', 'not_found');
        const existing = room.participants.get(user.id);
        if (room.banned.has(user.id)) return err(ack, 'You were removed from this room', 'banned');
        if (!existing) {
          if (room.locked && !isHost(room, user.id)) return err(ack, 'This room is locked', 'locked');
          if (room.privacy === 'invite' && !isHost(room, user.id) && data.inviteCode !== room.inviteCode) return err(ack, 'A valid invite code is required', 'invite_required');
          if (room.participants.size >= room.settings.maxParticipants) return err(ack, 'This room is full', 'full');
        }
        clearTimeout(room.idleTimer);
        let p = existing;
        const firstJoin = !p;
        const reconnect = p && p.sockets.size === 0; // within the grace window: no duplicate join event
        if (!p) {
          p = { userId: user.id, displayName: user.name, role: user.role, sockets: new Set(), joinedAt: Date.now(), rtt: null, maxPosition: 0, lastDrift: null, leaveTimer: null };
          room.participants.set(user.id, p);
        }
        clearTimeout(p.leaveTimer); p.leaveTimer = null;
        p.sockets.add(socket.id);
        socket.join(room.id);
        socket.data.watchSpaceId = room.id;

        if (firstJoin) {
          await repos.watchSpaces.addParticipant(room.id, user.id);
          if (!room.startedAt) {
            room.startedAt = new Date().toISOString();
            await repos.watchSpaces.update(room.id, { status: 'live', startedAt: room.startedAt });
          }
          logEvent(room, 'join', user.id, {});
          emitRoom(room, 'room.presence.update', { participantId: user.id, displayName: user.name, action: 'joined', participantCount: room.participants.size, participants: presenceList(room) });
        } else if (reconnect) {
          logEvent(room, 'reconnect', user.id, {});
        }
        if (isHost(room, user.id) && room.hostDisconnected) {
          room.hostDisconnected = false; clearTimeout(room.hostTimer);
          emitRoom(room, 'room.host.reconnected', { hostId: user.id });
        }
        const history = await repos.chat.recent(room.id, 50);
        const merged = [...history, ...room.chatBuffer.map((m) => ({ ...m }))];
        const seen = new Set(); const messages = merged.filter((m) => (seen.has(m.seq) ? false : seen.add(m.seq))).sort((a, b) => a.seq - b.seq).slice(-50);
        if (typeof ack === 'function') {
          ack({
            ok: true, serverNow: Date.now(),
            room: { id: room.id, name: room.name, hostId: room.hostId, locked: room.locked, settings: room.settings, hostDisconnected: room.hostDisconnected, inviteCode: isHost(room, user.id) ? room.inviteCode : undefined },
            title: { id: room.title.id, name: room.title.name, durationSeconds: room.title.durationSeconds, videoAssetUrl: room.title.videoAssetUrl },
            state: stateView(room), participants: presenceList(room), applied: room.applied,
            vote: room.vote ? { variationId: room.vote.variationId, options: room.vote.options, closesAt: room.vote.closesAt } : null,
            pinned: room.pinned, messages, you: { userId: user.id, isHost: isHost(room, user.id), muted: room.muted.has(user.id) },
          });
        }
      } catch (e) { log.error('join.failed', { error: e.message }); err(ack, 'Could not join the room', 'server_error'); }
    });

    socket.on('room.sync.ping', (data = {}, ack) => {
      stats.eventsIn += 1;
      const t = Date.now();
      if (typeof ack === 'function') ack({ clientSentAt: data.clientSentAt, serverReceivedAt: t, serverSentAt: Date.now() });
    });

    socket.on('room.sync.report', (data = {}, ack) => {
      stats.eventsIn += 1;
      const c = ctx(socket, ack); if (!c) return;
      const { room, me } = c;
      const position = Number(data.position);
      if (!Number.isFinite(position)) return err(ack, 'position required');
      if (Number.isFinite(Number(data.rtt))) {
        const before = qualityOf(me.rtt); me.rtt = Math.max(0, Number(data.rtt));
        if (qualityOf(me.rtt) !== before) emitRoom(room, 'room.presence.update', { participantId: me.userId, action: 'quality', quality: qualityOf(me.rtt), participantCount: room.participants.size, participants: presenceList(room) });
      }
      me.maxPosition = Math.max(me.maxPosition, position);
      if (isHost(room, me.userId)) return typeof ack === 'function' && ack({ ok: true, action: 'none' });
      const now = Date.now();
      const drift = driftOf({ reportedPosition: position, state: room.state, now, oneWayLatencyMs: (me.rtt || 0) / 2, durationSeconds: room.title.durationSeconds });
      me.lastDrift = drift;
      room.metrics.driftSamples.push(Math.abs(drift)); if (room.metrics.driftSamples.length > 5000) room.metrics.driftSamples.shift();
      room.metrics.maxDrift = Math.max(room.metrics.maxDrift, Math.abs(drift));
      const status = room.state.status === 'playing' ? 'playing' : 'paused';
      const fix = computeCorrection({ drift, status });
      if (fix.action !== 'none') room.metrics.corrections += 1;
      const out = { ...fix, drift, targetPosition: positionNow(room) + (me.rtt || 0) / 2000, serverTime: now, status: room.state.status };
      if (typeof ack === 'function') ack({ ok: true, ...out });
      if (fix.action !== 'none') socket.emit('room.sync.correction', envelope(room, 'room.sync.correction', out));
    });

    socket.on('room.playback.update', (data = {}, ack) => {
      stats.eventsIn += 1;
      const c = hostCtx(socket, ack); if (!c) return;
      const { room, user: u } = c;
      const map = { play: 'play', pause: 'pause', seek: 'seek', seekDone: 'seekDone', bufferStart: 'bufferStart', bufferEnd: 'bufferEnd' };
      const action = map[data.state];
      if (!action) return err(ack, 'Unknown playback state');
      if (room.hostDisconnected) return err(ack, 'Host is disconnected');
      const position = data.positionSeconds === undefined ? undefined : Number(data.positionSeconds);
      const r = setState(room, action, { position });
      if (!r.ok) return err(ack, r.reason, 'invalid_transition');
      const s = stateView(room);
      emitRoom(room, 'room.playback.update', { state: data.state, action, status: s.status, positionSeconds: s.positionSeconds, serverTime: s.serverTime, issuedBy: u.id });
      if (typeof ack === 'function') ack({ ok: true, state: s });
    });

    socket.on('room.chat.message', (data = {}, ack) => {
      stats.eventsIn += 1;
      const c = ctx(socket, ack); if (!c) return;
      const { room, user: u } = c;
      if (room.muted.has(u.id)) return err(ack, 'You are muted by the host', 'muted');
      const body = sanitizeText(data.body, 500);
      if (!body) return err(ack, 'Message is empty');
      const last = room.lastMsgAt.get(u.id) || 0; const now = Date.now();
      if (now - last < 100) return err(ack, 'You are sending messages too fast', 'rate_limited');
      room.lastMsgAt.set(u.id, now);
      room.seq += 1;
      const msg = { messageId: crypto.randomBytes(6).toString('hex'), seq: room.seq, userId: u.id, displayName: u.name, body, tsSeconds: positionNow(room), at: new Date(now).toISOString(), type: 'chat' };
      room.chatBuffer.push({ watchSpaceId: room.id, userId: u.id, displayName: u.name, type: 'chat', body, seq: room.seq, tsSeconds: msg.tsSeconds });
      logEvent(room, 'chat', u.id, {});
      scheduleFlush(room);
      emitRoom(room, 'room.chat.message', msg);
      if (typeof ack === 'function') ack({ ok: true, seq: room.seq });
    });

    socket.on('room.chat.typing', () => {
      const c = ctx(socket); if (!c) return;
      const now = Date.now(); const last = c.room.lastMsgAt.get(`t:${c.user.id}`) || 0;
      if (now - last < 1500) return;
      c.room.lastMsgAt.set(`t:${c.user.id}`, now);
      socket.to(c.room.id).emit('room.chat.typing', envelope(c.room, 'room.chat.typing', { userId: c.user.id, displayName: c.user.name }));
    });

    socket.on('room.reaction', ({ emoji } = {}) => {
      const c = ctx(socket); if (!c || !REACTIONS.has(emoji)) return;
      const now = Date.now(); const last = c.room.lastMsgAt.get(`r:${c.user.id}`) || 0;
      if (now - last < 250) return;
      c.room.lastMsgAt.set(`r:${c.user.id}`, now);
      emitRoom(c.room, 'room.reaction', { userId: c.user.id, displayName: c.user.name, emoji });
    });

    socket.on('room.ai.ask', async (data = {}, ack) => {
      stats.eventsIn += 1;
      const c = ctx(socket, ack); if (!c) return;
      const now = Date.now(); const last = c.room.lastAskAt.get(c.user.id) || 0;
      if (now - last < 1000) return err(ack, 'Slow down a little', 'rate_limited');
      c.room.lastAskAt.set(c.user.id, now);
      try {
        const out = await ask({ watchSpaceId: c.room.id, user: c.user, question: data.question });
        if (typeof ack === 'function') ack({ ok: true, ...out });
      } catch (e) { log.error('ask.failed', { error: e.message }); err(ack, 'The co-pilot could not answer right now', 'server_error'); }
    });

    socket.on('room.ai.pin', ({ eventId } = {}, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      const e = engine.findEvent(c.room.title, eventId);
      if (!e || e.ts > positionNow(c.room) + 1) return err(ack, 'Nothing to pin');
      const card = { eventId: e.id, kind: e.type, title: e.name || e.term || null, text: e.text || e.definition, tsSeconds: e.ts };
      c.room.pinned.push(card);
      emitRoom(c.room, 'room.ai.pinned', card);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('room.ai.triviaRound', (_d, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      const pos = positionNow(c.room);
      const pool = engine.eventsBetween(c.room.title, 0, pos).filter((e) => e.type === 'trivia');
      if (!pool.length) return err(ack, 'No trivia available yet');
      const e = pool[Math.floor(Math.random() * pool.length)];
      emitRoom(c.room, 'room.ai.trivia', { eventId: e.id, kind: 'trivia', title: null, text: e.text, tsSeconds: e.ts, onDemand: true });
      logEvent(c.room, 'trivia', null, { eventId: e.id, onDemand: true });
      if (typeof ack === 'function') ack({ ok: true });
    });

    // ---- variations / voting
    socket.on('room.variation.start', ({ variationId, durationMs } = {}, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      const { room } = c;
      if (!room.settings.votingEnabled) return err(ack, 'Voting is disabled for this room');
      if (room.vote) return err(ack, 'A vote is already open');
      const vp = engine.variationPoint(room.title, variationId);
      if (!vp) return err(ack, 'Unknown variation point');
      if (room.applied[variationId]) return err(ack, 'Already applied');
      const dur = Math.min(Math.max(Number(durationMs) || cfg.voteDurationMs, 1000), 120000);
      room.vote = { variationId, options: vp.options, votes: {}, closesAt: Date.now() + dur, vp };
      room.vote.timer = setTimeout(() => closeVote(room), dur);
      emitRoom(room, 'room.variation.voteOpen', { variationId, options: vp.options, closesAt: room.vote.closesAt, tsSeconds: vp.ts, endTs: vp.endTs });
      logEvent(room, 'vote_open', c.user.id, { variationId });
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('room.variation.vote', ({ variationId, optionId } = {}, ack) => {
      const c = ctx(socket, ack); if (!c) return;
      const { room, user: u } = c;
      if (!room.vote || room.vote.variationId !== variationId) return err(ack, 'No open vote for that variation');
      if (!room.vote.options.some((o) => o.id === optionId)) return err(ack, 'Unknown option');
      room.vote.votes[u.id] = optionId; // one vote per user; re-voting replaces
      const { counts, totalVotes } = tallyVotes(room.vote.options, room.vote.votes);
      emitRoom(room, 'room.variation.voteUpdate', { variationId, counts, totalVotes });
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('room.variation.apply', ({ variationId, optionId } = {}, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      const vp = engine.variationPoint(c.room.title, variationId);
      if (!vp || !vp.options.some((o) => o.id === optionId)) return err(ack, 'Unknown variation or option');
      applyVariation(c.room, vp, optionId, { direct: true });
      if (typeof ack === 'function') ack({ ok: true });
    });

    function closeVote(room) {
      if (!room.vote) return;
      const { vp, options, votes, variationId } = room.vote;
      clearTimeout(room.vote.timer);
      const result = tallyVotes(options, votes);
      room.vote = null;
      applyVariation(room, vp, result.winningOptionId, { counts: result.counts, totalVotes: result.totalVotes });
    }
    function applyVariation(room, vp, optionId, extra = {}) {
      room.applied[vp.variationId] = optionId;
      const opt = vp.options.find((o) => o.id === optionId);
      emitRoom(room, 'room.variation.applied', { variationId: vp.variationId, winningOptionId: optionId, text: opt.text || opt.label, applyAtTs: vp.ts, endTs: vp.endTs, ...extra });
      logEvent(room, 'variation_applied', null, { variationId: vp.variationId, optionId });
    }

    // ---- moderation
    socket.on('room.mod.mute', ({ userId, muted = true } = {}, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      if (!c.room.participants.has(userId) || userId === c.room.hostId) return err(ack, 'Cannot mute that user');
      if (muted) c.room.muted.add(userId); else c.room.muted.delete(userId);
      emitRoom(c.room, 'room.mod.muted', { userId, muted: Boolean(muted), participants: presenceList(c.room) });
      if (typeof ack === 'function') ack({ ok: true });
    });
    socket.on('room.mod.remove', ({ userId } = {}, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      const target = c.room.participants.get(userId);
      if (!target || userId === c.room.hostId) return err(ack, 'Cannot remove that user');
      c.room.banned.add(userId);
      repos.watchSpaces.update(c.room.id, { bannedUserIds: [...c.room.banned] }).catch(() => {});
      emitUser(c.room, userId, 'room.removed', { reason: 'removed_by_host' });
      target.sockets.forEach((sid) => { const s = io.sockets.sockets.get(sid); if (s) { s.leave(c.room.id); s.data.watchSpaceId = null; } });
      target.sockets.clear();
      removeParticipant(c.room, userId, 'removed');
      if (typeof ack === 'function') ack({ ok: true });
    });
    socket.on('room.mod.lock', ({ locked = true } = {}, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      c.room.locked = Boolean(locked);
      emitRoom(c.room, 'room.mod.locked', { locked: c.room.locked });
      if (typeof ack === 'function') ack({ ok: true });
    });
    socket.on('room.mod.transferHost', ({ userId } = {}, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      if (userId === c.room.hostId || !promoteHost(c.room, userId, 'transferred')) return err(ack, 'Cannot transfer to that user');
      if (typeof ack === 'function') ack({ ok: true });
    });
    socket.on('room.end', async (_d, ack) => {
      const c = hostCtx(socket, ack); if (!c) return;
      const summary = await endRoom(c.room, 'ended_by_host');
      if (typeof ack === 'function') ack({ ok: true, stats: summary });
    });

    socket.on('room.leave', () => leave(socket, 'left'));
    socket.on('disconnect', () => { stats.sockets -= 1; leave(socket, 'disconnected'); });
  });

  function leave(socket, reason) {
    const room = rooms.get(socket.data.watchSpaceId);
    if (!room) return;
    const userId = socket.data.user.id;
    const p = room.participants.get(userId);
    if (!p) return;
    p.sockets.delete(socket.id);
    socket.leave(room.id);
    socket.data.watchSpaceId = null;
    if (p.sockets.size > 0) return; // still connected in another tab
    if (isHost(room, userId)) onHostGone(room);
    // Presence leave is delayed so a quick reconnect resumes silently (no duplicate join/leave events).
    clearTimeout(p.leaveTimer);
    p.leaveTimer = setTimeout(() => { if (p.sockets.size === 0) removeParticipant(room, userId, reason); }, cfg.reconnectGraceMs);
    if (p.leaveTimer.unref) p.leaveTimer.unref();
  }

  async function shutdown() {
    for (const room of [...rooms.values()]) { clearInterval(room.ticker); clearTimeout(room.hostTimer); await flush(room); }
    await new Promise((r) => io.close(r));
  }

  const percentile = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

  return {
    io, rooms, ask, endRoom, shutdown, getRoom,
    health: () => ({ status: 'ok', rooms: rooms.size, sockets: stats.sockets, uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) }),
    metrics: () => ({
      ...stats,
      rooms: [...rooms.values()].map((r) => ({
        id: r.id, participants: r.participants.size, status: r.state.status,
        drift: { samples: r.metrics.driftSamples.length, p50: percentile(r.metrics.driftSamples, 0.5), p95: percentile(r.metrics.driftSamples, 0.95), max: r.metrics.maxDrift, corrections: r.metrics.corrections },
      })),
    }),
    isLive: (id) => rooms.has(id),
    liveRoomIds: () => [...rooms.keys()],
  };
}

module.exports = { createGateway };
