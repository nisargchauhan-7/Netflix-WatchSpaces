const { createState, transition, currentPosition, computeCorrection, driftOf } = require('../src/realtime/playbackState');

const T0 = 1_000_000;
const run = (state, action, opts) => { const r = transition(state, action, { now: T0, ...opts }); if (!r.ok) throw new Error(r.reason); return r.state; };

describe('playback state machine', () => {
  test('position only advances while playing', () => {
    let s = createState(T0);
    expect(currentPosition(s, T0 + 5000)).toBe(0);
    s = run(s, 'play', { position: 10 });
    expect(currentPosition(s, T0 + 5000)).toBeCloseTo(15, 3);
    s = transition(s, 'pause', { now: T0 + 5000 }).state;
    expect(s.position).toBeCloseTo(15, 3);
    expect(currentPosition(s, T0 + 60000)).toBeCloseTo(15, 3);
  });

  test('seek while playing resumes playing after seekDone, at the seek target', () => {
    let s = run(createState(T0), 'play', { position: 0 });
    s = run(s, 'seek', { position: 120 });
    expect(s.status).toBe('seeking');
    expect(currentPosition(s, T0 + 3000)).toBe(120); // frozen while seeking
    const r = transition(s, 'seekDone', { now: T0 + 500 });
    expect(r.state.status).toBe('playing');
    expect(r.state.position).toBe(120);
  });

  test('seek while paused stays paused after seekDone', () => {
    let s = run(createState(T0), 'seek', { position: 50 });
    s = transition(s, 'seekDone', { now: T0 + 10 }).state;
    expect(s.status).toBe('paused');
    expect(s.position).toBe(50);
  });

  test('buffering holds the clock and resumes playing', () => {
    let s = run(createState(T0), 'play', { position: 30 });
    s = transition(s, 'bufferStart', { now: T0 + 2000 }).state;
    expect(s.status).toBe('buffering');
    expect(s.position).toBeCloseTo(32, 3);
    s = transition(s, 'bufferEnd', { now: T0 + 9000 }).state;
    expect(s.status).toBe('playing');
    expect(s.position).toBeCloseTo(32, 3);
  });

  test.each([
    ['paused', 'bufferStart'], ['paused', 'seekDone'], ['paused', 'bufferEnd'],
    ['playing', 'seekDone'], ['playing', 'bufferEnd'],
  ])('rejects invalid transition %s -> %s', (from, action) => {
    const s = from === 'playing' ? run(createState(T0), 'play', { position: 0 }) : createState(T0);
    expect(transition(s, action, { now: T0 }).ok).toBe(false);
  });

  test('rejects negative or non-numeric positions and clamps to duration', () => {
    expect(transition(createState(T0), 'seek', { position: -1, now: T0 }).ok).toBe(false);
    expect(transition(createState(T0), 'seek', { position: 'abc', now: T0 }).ok).toBe(false);
    const s = transition(createState(T0), 'seek', { position: 9999, now: T0, durationSeconds: 596 }).state;
    expect(s.position).toBe(596);
  });

  test('does not mutate its input', () => {
    const s = createState(T0); const copy = JSON.stringify(s);
    transition(s, 'play', { position: 5, now: T0 });
    expect(JSON.stringify(s)).toBe(copy);
  });
});

describe('drift correction', () => {
  test('within 100ms: no action', () => expect(computeCorrection({ drift: 0.05, status: 'playing' }).action).toBe('none'));
  test('small drift while playing: gentle playback-rate nudge, not a seek', () => {
    const behind = computeCorrection({ drift: -0.4, status: 'playing' });
    expect(behind.action).toBe('rate'); expect(behind.rate).toBeGreaterThan(1);
    const ahead = computeCorrection({ drift: 0.4, status: 'playing' });
    expect(ahead.rate).toBeLessThan(1);
    expect(behind.durationMs).toBe(8000);
  });
  test('large drift: hard seek', () => expect(computeCorrection({ drift: 3, status: 'playing' }).action).toBe('seek'));
  test('paused clients are seeked, not rate-adjusted', () => {
    expect(computeCorrection({ drift: 0.6, status: 'paused' }).action).toBe('seek');
    expect(computeCorrection({ drift: 0.1, status: 'paused' }).action).toBe('none');
  });
  test('driftOf compensates for latency', () => {
    const state = { status: 'playing', position: 100, updatedAt: T0, resume: 'playing' };
    // At T0+2000 the room is at 102. A client report arriving now, sent ~100ms ago from position 101.9, is in sync.
    expect(driftOf({ reportedPosition: 101.9, state, now: T0 + 2000, oneWayLatencyMs: 100 })).toBeCloseTo(0, 2);
    expect(driftOf({ reportedPosition: 101.9, state, now: T0 + 2000, oneWayLatencyMs: 0 })).toBeCloseTo(-0.1, 2);
  });
});
