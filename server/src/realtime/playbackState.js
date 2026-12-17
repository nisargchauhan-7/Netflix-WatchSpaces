// Authoritative playback state machine (pure, clock-injected, unit tested).
// state: { status: 'paused'|'playing'|'seeking'|'buffering', position, updatedAt, resume }
// `position` is the position at `updatedAt` (server ms); it only advances while status === 'playing'.

const STATUSES = ['paused', 'playing', 'seeking', 'buffering'];

const TRANSITIONS = {
  paused:    { play: 'playing', pause: 'paused', seek: 'seeking' },
  playing:   { play: 'playing', pause: 'paused', seek: 'seeking', bufferStart: 'buffering' },
  seeking:   { seekDone: 'resume', seek: 'seeking', pause: 'paused', play: 'playing' },
  buffering: { bufferEnd: 'resume', pause: 'paused', seek: 'seeking' },
};

function createState(now = Date.now()) {
  return { status: 'paused', position: 0, updatedAt: now, resume: 'paused' };
}

function currentPosition(state, now = Date.now(), durationSeconds = Infinity) {
  const p = state.status === 'playing' ? state.position + (now - state.updatedAt) / 1000 : state.position;
  return Math.max(0, Math.min(p, durationSeconds));
}

// Returns { ok:true, state } or { ok:false, reason }. Never mutates the input.
function transition(state, action, { position, now = Date.now(), durationSeconds = Infinity } = {}) {
  const row = TRANSITIONS[state.status];
  const target = row && row[action];
  if (!target) return { ok: false, reason: `Cannot ${action} while ${state.status}` };
  if (position !== undefined && (typeof position !== 'number' || !Number.isFinite(position) || position < 0)) {
    return { ok: false, reason: 'position must be a non-negative number' };
  }
  const here = currentPosition(state, now, durationSeconds);
  const pos = position !== undefined ? Math.min(position, durationSeconds) : here;
  const next = { status: target, position: pos, updatedAt: now, resume: state.resume };

  if (action === 'seek') {
    // Remember what to go back to once the seek settles.
    next.resume = state.status === 'playing' || (state.status === 'seeking' && state.resume === 'playing')
      || (state.status === 'buffering' && state.resume === 'playing') ? 'playing' : 'paused';
  }
  if (action === 'bufferStart') { next.resume = 'playing'; next.position = here; }
  if (target === 'resume') next.status = state.resume;
  if (action === 'play' || action === 'pause') next.resume = next.status;
  if (action === 'seekDone' || action === 'bufferEnd') { next.position = position !== undefined ? pos : here; }
  return { ok: true, state: next };
}

// ---- Drift correction -------------------------------------------------------------------------
// drift = clientPosition - expectedPosition (seconds). Positive: client is ahead.
const DRIFT = { inSync: 0.1, micro: 1.5, rate: 0.05 };

function computeCorrection({ drift, status }) {
  const a = Math.abs(drift);
  if (status !== 'playing') {
    // Paused clients must show exactly the room's frame; no rate games.
    return a > 0.25 ? { action: 'seek' } : { action: 'none' };
  }
  if (a <= DRIFT.inSync) return { action: 'none' };
  if (a <= DRIFT.micro) {
    // Gentle: speed up / slow down by 5% for just long enough to absorb the drift.
    return { action: 'rate', rate: drift > 0 ? 1 - DRIFT.rate : 1 + DRIFT.rate, durationMs: Math.round((a / DRIFT.rate) * 1000) };
  }
  return { action: 'seek' };
}

function driftOf({ reportedPosition, reportedAt, state, now, oneWayLatencyMs = 0, durationSeconds }) {
  // The report describes the client's frame at (now - latency); compare to the room at that same moment.
  const at = (reportedAt !== undefined ? reportedAt : now) - oneWayLatencyMs;
  return reportedPosition - currentPosition(state, Math.min(at, now), durationSeconds);
}

module.exports = { STATUSES, TRANSITIONS, DRIFT, createState, currentPosition, transition, computeCorrection, driftOf };
