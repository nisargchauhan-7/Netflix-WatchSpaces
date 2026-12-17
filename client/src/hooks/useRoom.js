import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSession, refreshSession, API_ORIGIN } from '../lib/api.js';

// Everything the room page needs from the real-time gateway lives in this hook:
// connection + join (re)handshake, clock sync, and one piece of state per server event.
export function useRoom(watchSpaceId) {
  const [socket, setSocket] = useState(null);
  const [status, setStatus] = useState('connecting'); // connecting | joined | reconnecting | error | removed | ended
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [hostId, setHostId] = useState(null);
  const [locked, setLocked] = useState(false);
  const [hostDisconnected, setHostDisconnected] = useState(false);
  const [myMuted, setMyMuted] = useState(false);
  const [messages, setMessages] = useState([]);
  const [aiFeed, setAiFeed] = useState([]);
  const [typing, setTyping] = useState({});
  const [reactions, setReactions] = useState([]);
  const [vote, setVote] = useState(null);
  const [offer, setOffer] = useState(null);
  const [applied, setApplied] = useState({});
  const [ended, setEnded] = useState(null);
  const [quality, setQuality] = useState({ rtt: null });

  const offsetRef = useRef(0); // serverTime ≈ Date.now() + offset
  const rttRef = useRef(null);
  const sockRef = useRef(null);
  const myId = getSession() && getSession().user.id;

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  const send = useCallback((event, data) => new Promise((resolve) => {
    const s = sockRef.current;
    if (!s || !s.connected) { resolve({ ok: false, error: 'Not connected' }); return; }
    s.emit(event, data || {}, (ack) => resolve(ack || { ok: true }));
  }), []);

  useEffect(() => {
    const invite = (() => { try { return sessionStorage.getItem(`invite:${watchSpaceId}`) || undefined; } catch (e) { return undefined; } })();
    // auth is a function so every (re)connect uses the freshest access token
    const sock = io(API_ORIGIN || undefined, { transports: ['websocket'], auth: (cb) => cb({ token: getSession() && getSession().accessToken }) });
    sockRef.current = sock;
    setSocket(sock);
    let alive = true;
    const timers = new Set();
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

    // --- clock sync (NTP-style, keeps the lowest-RTT sample) ---
    let best = null;
    const ping = () => {
      if (!sock.connected) return;
      const t0 = Date.now();
      sock.emit('room.sync.ping', { clientSentAt: t0 }, (r) => {
        const t3 = Date.now();
        const rtt = t3 - t0 - (r.serverSentAt - r.serverReceivedAt);
        const offset = r.serverReceivedAt - (t0 + rtt / 2);
        if (!best || rtt <= best.rtt * 1.5 || t3 - best.at > 30000) best = { rtt, offset, at: t3 };
        offsetRef.current = best.offset; rttRef.current = Math.max(0, rtt);
        setQuality({ rtt: Math.round(Math.max(0, rtt)) });
      });
    };

    const join = () => {
      ping();
      sock.emit('room.join', { watchSpaceId, inviteCode: invite }, (ack) => {
        if (!alive) return;
        if (!ack || !ack.ok) { setStatus('error'); setError((ack && ack.error) || 'Could not join'); return; }
        offsetRef.current = ack.serverNow - Date.now(); // coarse clock estimate until the ping samples arrive
        setSnapshot(ack); setStatus('joined'); setError('');
        setParticipants(ack.participants); setHostId(ack.room.hostId); setLocked(ack.room.locked);
        setHostDisconnected(ack.room.hostDisconnected); setApplied(ack.applied || {}); setMyMuted(ack.you.muted);
        setMessages(ack.messages.filter((m) => m.type !== 'ai_answer'));
        setAiFeed([
          ...ack.pinned.map((p, i) => ({ id: `pin${i}`, kind: 'pinned', ...p })),
          ...ack.messages.filter((m) => m.type === 'ai_answer').map((m) => ({ id: `a${m.seq}`, kind: 'answer', question: m.meta && m.meta.question, answer: m.body, sourceEvents: (m.meta && m.meta.sourceEvents) || [], grounded: (m.meta && m.meta.sourceEvents || []).length > 0 })),
        ]);
        setVote(ack.vote ? { ...ack.vote, counts: {}, myVote: null } : null);
      });
    };

    const on = (event, fn) => sock.on(event, (m) => alive && fn(m.payload, m));
    sock.on('connect', join);
    sock.on('disconnect', () => alive && setStatus((s) => (s === 'joined' ? 'reconnecting' : s)));
    sock.on('connect_error', async (e) => {
      if (e.message === 'token_expired') { try { await refreshSession(); later(() => sock.connect(), 200); } catch (err) { setStatus('error'); setError('Session expired, please sign in again'); } }
      else { setStatus('error'); setError('Could not connect to the room'); }
    });
    sock.on('auth.expired', async () => { try { const s = await refreshSession(); sock.emit('auth.refresh', { token: s.accessToken }); } catch (e) { /* signed out */ } });
    const onSession = () => { const s = getSession(); if (s && sock.connected) sock.emit('auth.refresh', { token: s.accessToken }); };
    window.addEventListener('session-changed', onSession);

    on('room.presence.update', (p) => setParticipants(p.participants));
    on('room.chat.message', (m) => setMessages((prev) => (prev.some((x) => x.seq === m.seq) ? prev : [...prev, m].slice(-200))));
    on('room.ai.trivia', (c) => setAiFeed((prev) => [...prev, { id: `t${c.eventId}${Date.now()}`, kind: 'trivia', ...c }].slice(-100)));
    on('room.ai.pinned', (c) => setAiFeed((prev) => [...prev, { id: `p${c.eventId}${Date.now()}`, kind: 'pinned', ...c }]));
    on('room.ai.answer', (a) => setAiFeed((prev) => [...prev, { id: `a${a.questionId}`, kind: 'answer', question: a.question, askedBy: a.displayName, answer: a.answer, sourceEvents: a.sourceEvents, sources: a.sources, grounded: a.grounded }].slice(-100)));
    on('room.chat.typing', (p) => {
      setTyping((t) => ({ ...t, [p.userId]: { name: p.displayName, until: Date.now() + 3000 } }));
      later(() => setTyping((t) => { const n = { ...t }; Object.keys(n).forEach((k) => { if (n[k].until <= Date.now()) delete n[k]; }); return n; }), 3100);
    });
    on('room.reaction', (r) => {
      const id = `${Date.now()}${Math.random()}`;
      setReactions((prev) => [...prev, { id, emoji: r.emoji, name: r.displayName }].slice(-12));
      later(() => setReactions((prev) => prev.filter((x) => x.id !== id)), 3200);
    });
    on('room.variation.voteOpen', (v) => setVote({ variationId: v.variationId, options: v.options, closesAt: v.closesAt, counts: {}, myVote: null }));
    on('room.variation.voteUpdate', (v) => setVote((cur) => (cur && cur.variationId === v.variationId ? { ...cur, counts: v.counts } : cur)));
    on('room.variation.applied', (v) => { setApplied((a) => ({ ...a, [v.variationId]: v.winningOptionId })); setVote(null); setOffer((o) => (o && o.variationId === v.variationId ? null : o)); });
    on('room.variation.offer', (o) => setOffer(o));
    on('room.host.disconnected', (p) => { setHostDisconnected(true); setParticipants(p.participants); });
    on('room.host.reconnected', () => setHostDisconnected(false));
    on('room.host.changed', (p) => { setHostId(p.hostId); setHostDisconnected(false); setParticipants(p.participants); });
    on('room.mod.locked', (p) => setLocked(p.locked));
    on('room.mod.muted', (p) => { setParticipants(p.participants); if (p.userId === myId) setMyMuted(p.muted); });
    on('room.removed', () => { setStatus('removed'); sock.disconnect(); });
    on('room.ended', (p) => { setEnded(p.stats); setStatus('ended'); });

    const pingTimer = setInterval(ping, 5000);
    return () => {
      alive = false; clearInterval(pingTimer); timers.forEach(clearTimeout);
      window.removeEventListener('session-changed', onSession);
      sock.emit('room.leave'); sock.disconnect();
    };
  }, [watchSpaceId, myId]);

  return {
    socket, status, error, snapshot, participants, hostId, locked, hostDisconnected, myMuted, messages, aiFeed, typing, reactions,
    vote, setVote, offer, setOffer, applied, ended, quality, send, serverNow, rttRef,
    isHost: Boolean(myId) && hostId === myId, myId,
  };
}
