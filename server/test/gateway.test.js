const { start, api, login, connect, emit, once, sleep, makeRoom } = require('./helpers/harness');

let h;
beforeAll(async () => { h = await start(); });
afterAll(() => h.close());

async function setup(opts) {
  const room = await makeRoom(h, opts);
  const viewer = await login(h, 'viewer@watchspaces.dev');
  const viewer2 = await login(h, 'viewer2@watchspaces.dev');
  const hostSock = await connect(h, room.host.accessToken);
  const vSock = await connect(h, viewer.accessToken);
  const hj = await emit(hostSock, 'room.join', { watchSpaceId: room.ws.watchSpaceId });
  const vj = await emit(vSock, 'room.join', { watchSpaceId: room.ws.watchSpaceId, inviteCode: room.ws.inviteCode });
  return { ...room, viewer, viewer2, hostSock, vSock, hj, vj, sockets: [hostSock, vSock] };
}
const close = (ctx) => ctx.sockets.forEach((s) => s.close());

test('rejects unauthenticated sockets', async () => {
  await expect(connect(h, 'bad-token')).rejects.toThrow();
});

test('join returns a state snapshot; invite code is required for invite-only rooms', async () => {
  const c = await setup();
  expect(c.hj.ok).toBe(true); expect(c.hj.you.isHost).toBe(true); expect(c.hj.room.inviteCode).toBeTruthy();
  expect(c.vj.ok).toBe(true); expect(c.vj.you.isHost).toBe(false); expect(c.vj.room.inviteCode).toBeUndefined();
  const v2 = await connect(h, c.viewer2.accessToken);
  expect((await emit(v2, 'room.join', { watchSpaceId: c.ws.watchSpaceId })).code).toBe('invite_required');
  v2.close(); close(c);
});

test('only the host can drive playback; participants receive it and a late joiner syncs', async () => {
  const c = await setup();
  const denied = await emit(c.vSock, 'room.playback.update', { state: 'play', positionSeconds: 5 });
  expect(denied).toMatchObject({ ok: false, code: 'forbidden' });
  const got = once(c.vSock, 'room.playback.update');
  const t0 = Date.now();
  await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 100 });
  const msg = await got;
  expect(Date.now() - t0).toBeLessThan(1000);
  expect(msg.payload).toMatchObject({ action: 'play', status: 'playing', issuedBy: c.host.user.id });
  await sleep(500);
  const late = await connect(h, c.viewer2.accessToken);
  const j = await emit(late, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode });
  expect(j.state.status).toBe('playing');
  expect(Math.abs(j.state.positionSeconds - 100.5)).toBeLessThan(0.25); // within the 250ms acceptance window
  late.close(); close(c);
});

test('invalid transitions are rejected', async () => {
  const c = await setup();
  expect((await emit(c.hostSock, 'room.playback.update', { state: 'bufferEnd' })).code).toBe('invalid_transition');
  expect((await emit(c.hostSock, 'room.playback.update', { state: 'seek', positionSeconds: -4 })).ok).toBe(false);
  close(c);
});

test('drift report: in-sync client gets no correction, lagging client gets a gentle rate nudge, far-off gets a seek', async () => {
  const c = await setup();
  await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 50 });
  await sleep(200);
  const pos = 50.2;
  expect((await emit(c.vSock, 'room.sync.report', { position: pos, rtt: 0 })).action).toBe('none');
  const lag = await emit(c.vSock, 'room.sync.report', { position: pos - 0.5, rtt: 0 });
  expect(lag.action).toBe('rate'); expect(lag.rate).toBeGreaterThan(1);
  expect((await emit(c.vSock, 'room.sync.report', { position: pos - 10, rtt: 0 })).action).toBe('seek');
  close(c);
});

test('chat is ordered, sanitized, persisted and replayed to a reconnecting client', async () => {
  const c = await setup();
  const received = []; c.vSock.on('room.chat.message', (m) => received.push(m.payload));
  for (let i = 1; i <= 5; i += 1) { await emit(c.hostSock, 'room.chat.message', { body: i === 3 ? '<img src=x onerror=alert(1)>hello' : `msg ${i}` }); await sleep(110); }
  await sleep(100);
  expect(received.map((m) => m.seq)).toEqual([...received.map((m) => m.seq)].sort((a, b) => a - b));
  expect(received).toHaveLength(5);
  expect(received[2].body).toBe('hello'); // markup stripped server-side
  expect((await emit(c.hostSock, 'room.chat.message', { body: '   ' })).ok).toBe(false);
  await sleep(120); // flush window
  const re = await connect(h, c.viewer2.accessToken);
  const j = await emit(re, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode });
  expect(j.messages.map((m) => m.body)).toEqual(['msg 1', 'msg 2', 'hello', 'msg 4', 'msg 5']);
  const rest = await api(h, 'GET', `/watch-spaces/${c.ws.watchSpaceId}/messages`, { token: c.host.accessToken });
  expect(rest.body.messages).toHaveLength(5);
  re.close(); close(c);
});

test('trivia card fires within 1s of its authored timestamp, once', async () => {
  const c = await setup();
  const cards = []; c.vSock.on('room.ai.trivia', (m) => cards.push({ ...m.payload, at: Date.now() }));
  const start = Date.now();
  await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 18.5 }); // trivia bbb_t1 is at ts=20
  await sleep(2200);
  expect(cards.map((x) => x.eventId)).toEqual(['bbb_t1']);
  expect(cards[0].at - start - 1500).toBeLessThan(1000);
  close(c);
});

test('grounded Q&A over the socket cites sources and is broadcast to the room', async () => {
  const c = await setup();
  await emit(c.hostSock, 'room.playback.update', { state: 'seek', positionSeconds: 200 });
  await sleep(250);
  const seen = once(c.hostSock, 'room.ai.answer');
  const ack = await emit(c.vSock, 'room.ai.ask', { question: 'Who is Frank?' });
  expect(ack.ok).toBe(true); expect(ack.sourceEvents).toContain('bbb_c2');
  const b = await seen;
  expect(b.payload.answer).toMatch(/Frank/);
  const rest = await api(h, 'POST', `/watch-spaces/${c.ws.watchSpaceId}/ai/ask`, { token: c.viewer.accessToken, body: { question: 'quantum chromodynamics', currentTs: 10 } });
  expect(rest.status).toBe(200); expect(rest.body.grounded).toBe(false); expect(rest.body.sourceEvents).toEqual([]);
  close(c);
});

test('variation vote: tallied once, applied identically to every client', async () => {
  const c = await setup({ votingEnabled: true });
  const a1 = once(c.hostSock, 'room.variation.applied'); const a2 = once(c.vSock, 'room.variation.applied');
  expect((await emit(c.vSock, 'room.variation.start', { variationId: 'bbb_v1' })).code).toBe('forbidden');
  expect((await emit(c.hostSock, 'room.variation.start', { variationId: 'bbb_v1', durationMs: 1000 })).ok).toBe(true);
  expect((await emit(c.hostSock, 'room.variation.start', { variationId: 'bbb_v1' })).ok).toBe(false); // one vote at a time
  await emit(c.vSock, 'room.variation.vote', { variationId: 'bbb_v1', optionId: 'b' });
  await emit(c.hostSock, 'room.variation.vote', { variationId: 'bbb_v1', optionId: 'b' });
  const [r1, r2] = await Promise.all([a1, a2]);
  expect(r1.payload).toEqual(r2.payload);
  expect(r1.payload.winningOptionId).toBe('b'); expect(r1.payload.applyAtTs).toBe(200);
  const late = await connect(h, c.viewer2.accessToken);
  expect((await emit(late, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode })).applied).toEqual({ bbb_v1: 'b' });
  late.close(); close(c);
});

test('moderation: mute, lock, remove (banned), transfer host', async () => {
  const c = await setup();
  await emit(c.hostSock, 'room.mod.mute', { userId: c.viewer.user.id, muted: true });
  expect((await emit(c.vSock, 'room.chat.message', { body: 'hi' })).code).toBe('muted');
  expect((await emit(c.vSock, 'room.mod.lock', { locked: true })).code).toBe('forbidden');
  await emit(c.hostSock, 'room.mod.lock', { locked: true });
  const v2 = await connect(h, c.viewer2.accessToken);
  expect((await emit(v2, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode })).code).toBe('locked');
  await emit(c.hostSock, 'room.mod.lock', { locked: false });
  expect((await emit(v2, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode })).ok).toBe(true);
  const removed = once(v2, 'room.removed');
  await emit(c.hostSock, 'room.mod.remove', { userId: c.viewer2.user.id });
  await removed;
  expect((await emit(v2, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode })).code).toBe('banned');
  const changed = once(c.vSock, 'room.host.changed');
  expect((await emit(c.hostSock, 'room.mod.transferHost', { userId: c.viewer.user.id })).ok).toBe(true);
  expect((await changed).payload.hostId).toBe(c.viewer.user.id);
  expect((await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 1 })).code).toBe('forbidden');
  expect((await emit(c.vSock, 'room.playback.update', { state: 'play', positionSeconds: 1 })).ok).toBe(true);
  v2.close(); close(c);
});

test('host disconnect is deterministic: pause for all, then promote the earliest joiner after the grace window', async () => {
  const c = await setup();
  await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 10 });
  await sleep(100); // let the 'play' broadcast land before we listen for the pause
  const flagged = once(c.vSock, 'room.host.disconnected'); const paused = once(c.vSock, 'room.playback.update');
  c.hostSock.close();
  await flagged; expect((await paused).payload.status).toBe('paused');
  const promoted = await once(c.vSock, 'room.host.changed', 1500);
  expect(promoted.payload).toMatchObject({ hostId: c.viewer.user.id, reason: 'host_timeout' });
  close(c);
});

test('host reconnecting inside the grace window keeps the host role', async () => {
  const c = await setup();
  const flagged = once(c.vSock, 'room.host.disconnected'); c.hostSock.close(); await flagged;
  const back = once(c.vSock, 'room.host.reconnected');
  const again = await connect(h, c.host.accessToken);
  const j = await emit(again, 'room.join', { watchSpaceId: c.ws.watchSpaceId });
  expect(j.you.isHost).toBe(true); await back;
  await sleep(400); // longer than the grace window: nobody gets promoted
  expect((await emit(again, 'room.playback.update', { state: 'play', positionSeconds: 3 })).ok).toBe(true);
  again.close(); close(c);
});

test('a quick reconnect resumes silently (no duplicate join/leave presence events)', async () => {
  const c = await setup();
  const events = []; c.hostSock.on('room.presence.update', (m) => events.push(m.payload.action));
  c.vSock.close(); await sleep(40);
  const again = await connect(h, c.viewer.accessToken);
  await emit(again, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode });
  await sleep(300);
  expect(events.filter((a) => a === 'joined' || a === 'left')).toEqual([]);
  again.close(); close(c);
});

test('expired sockets are refused on room-sensitive actions until refreshed', async () => {
  const c = await setup();
  c.hostSock.emit('auth.refresh', { token: 'bogus' }, () => {});
  const sess = [...h.gateway.io.sockets.sockets.values()].find((s) => s.data.user.id === c.host.user.id);
  const old = sess.data.exp; sess.data.exp = Math.floor(Date.now() / 1000) - 1;
  expect((await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 1 })).code).toBe('token_expired');
  const fresh = await login(h, 'host@watchspaces.dev');
  expect((await emit(c.hostSock, 'auth.refresh', { token: fresh.accessToken })).ok).toBe(true);
  expect((await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 1 })).ok).toBe(true);
  sess.data.exp = old; close(c);
});

test('ending a session persists stats that reconcile with the event log and feeds the recommender', async () => {
  const c = await setup();
  await emit(c.hostSock, 'room.playback.update', { state: 'play', positionSeconds: 18.5 });
  await emit(c.hostSock, 'room.chat.message', { body: 'one' }); await sleep(120);
  await emit(c.vSock, 'room.chat.message', { body: 'two' });
  await emit(c.vSock, 'room.ai.ask', { question: 'Who is Big Buck Bunny?' });
  await sleep(1800); // lets the trivia at ts=20 fire
  const end = await emit(c.hostSock, 'room.end', {});
  expect(end.ok).toBe(true);
  expect(end.stats).toMatchObject({ peakConcurrent: 2, uniqueParticipants: 2, chatMessages: 2, aiQuestions: 1 });
  expect(end.stats.triviaCards).toBeGreaterThanOrEqual(1);
  const an = await api(h, 'GET', `/watch-spaces/${c.ws.watchSpaceId}/analytics`, { token: c.host.accessToken });
  expect(an.body.reconciled).toBe(true);
  expect(an.body.stats).toEqual(end.stats);
  const ints = await h.repos.interactions.byUser(c.viewer.user.id);
  expect(ints.find((i) => i.titleId === c.title.id)).toBeTruthy();
  const hostInt = (await h.repos.interactions.byUser(c.host.user.id)).find((i) => i.titleId === c.title.id);
  expect(hostInt.watchedSeconds).toBeGreaterThanOrEqual(19); // host progress is tracked from the room clock
  expect((await emit(await connect(h, c.viewer.accessToken), 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode })).code).toBe('not_found');
  close(c);
});

test('capacity limit is enforced', async () => {
  const c = await setup({ maxParticipants: 2 });
  const v2 = await connect(h, c.viewer2.accessToken);
  expect((await emit(v2, 'room.join', { watchSpaceId: c.ws.watchSpaceId, inviteCode: c.ws.inviteCode })).code).toBe('full');
  v2.close(); close(c);
});

test('health endpoints', async () => {
  const a = await (await fetch(`${h.url}/health`)).json(); const b = await (await fetch(`${h.url}/health/realtime`)).json();
  expect(a.status).toBe('ok'); expect(b.status).toBe('ok');
});
