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
    next.resume = state.status === 'playing' || (state.status === 'seeking' && state.resume === 'playing')
      || (state.status === 'buffering' && state.resume === 'playing') ? 'playing' : 'paused';
  }
  if (action === 'bufferStart') { next.resume = 'playing'; next.position = here; }
  if (target === 'resume') next.status = state.resume;
  if (action === 'play' || action === 'pause') next.resume = next.status;
  if (action === 'seekDone' || action === 'bufferEnd') { next.position = position !== undefined ? pos : here; }
  return { ok: true, state: next };
}

const DRIFT = { inSync: 0.1, micro: 1.5, rate: 0.05 };

function computeCorrection({ drift, status }) {
  const a = Math.abs(drift);
  if (status !== 'playing') {
    return a > 0.25 ? { action: 'seek' } : { action: 'none' };
  }
  if (a <= DRIFT.inSync) return { action: 'none' };
  if (a <= DRIFT.micro) {
    return { action: 'rate', rate: drift > 0 ? 1 - DRIFT.rate : 1 + DRIFT.rate, durationMs: Math.round((a / DRIFT.rate) * 1000) };
  }
  return { action: 'seek' };
}

function driftOf({ reportedPosition, reportedAt, state, now, oneWayLatencyMs = 0, durationSeconds }) {
  const at = (reportedAt !== undefined ? reportedAt : now) - oneWayLatencyMs;
  return reportedPosition - currentPosition(state, Math.min(at, now), durationSeconds);
}

module.exports = { STATUSES, TRANSITIONS, DRIFT, createState, currentPosition, transition, computeCorrection, driftOf };