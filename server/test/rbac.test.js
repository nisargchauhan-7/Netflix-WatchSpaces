const jwt = require('jsonwebtoken');
const config = require('../src/config');
const { start, api, login, makeRoom } = require('./helpers/harness');

let h; let viewer; let host; let admin;
beforeAll(async () => {
  h = await start();
  [viewer, host, admin] = await Promise.all([login(h, 'viewer@watchspaces.dev'), login(h, 'host@watchspaces.dev'), login(h, 'admin@watchspaces.dev')]);
});
afterAll(() => h.close());

describe('authentication', () => {
  test('protected routes reject missing, malformed and tampered tokens', async () => {
    expect((await api(h, 'GET', '/titles')).status).toBe(401);
    expect((await api(h, 'GET', '/titles', { token: 'garbage' })).status).toBe(401);
    const forged = jwt.sign({ sub: viewer.user.id, role: 'admin', name: 'x' }, 'wrong-secret');
    expect((await api(h, 'GET', '/admin/timeline-schema', { token: forged })).status).toBe(401);
  });
  test('expired access tokens are rejected', async () => {
    const expired = jwt.sign({ sub: viewer.user.id, role: 'viewer', name: 'v' }, config.jwt.secret, { expiresIn: -10 });
    const r = await api(h, 'GET', '/titles', { token: expired });
    expect(r.status).toBe(401); expect(r.body.error).toMatch(/expired/i);
  });
  test('access tokens live <= 1 hour', () => expect(config.jwt.accessTtlSeconds).toBeLessThanOrEqual(3600));
  test('refresh rotates tokens and invalidates the old refresh token', async () => {
    const first = await login(h, 'viewer2@watchspaces.dev');
    const second = await api(h, 'POST', '/auth/refresh', { body: { refreshToken: first.refreshToken } });
    expect(second.status).toBe(200);
    expect((await api(h, 'POST', '/auth/refresh', { body: { refreshToken: first.refreshToken } })).status).toBe(401);
    expect((await api(h, 'POST', '/auth/refresh', { body: { refreshToken: second.body.refreshToken } })).status).toBe(200);
  });
  test('wrong password and unknown user return the same message', async () => {
    const a = await api(h, 'POST', '/auth/login', { body: { email: 'viewer@watchspaces.dev', password: 'nope-nope' } });
    const b = await api(h, 'POST', '/auth/login', { body: { email: 'ghost@example.com', password: 'nope-nope' } });
    expect(a.status).toBe(401); expect(b.status).toBe(401); expect(a.body.error).toBe(b.body.error);
  });
  test('register validates input and cannot self-assign admin', async () => {
    expect((await api(h, 'POST', '/auth/register', { body: { email: 'bad', password: 'password123', displayName: 'Bob' } })).status).toBe(400);
    expect((await api(h, 'POST', '/auth/register', { body: { email: 'a@b.co', password: 'short', displayName: 'Bob' } })).status).toBe(400);
    expect((await api(h, 'POST', '/auth/register', { body: { email: 'evil@b.co', password: 'password123', displayName: 'Evil', role: 'admin' } })).status).toBe(400);
    const ok = await api(h, 'POST', '/auth/register', { body: { email: 'new@b.co', password: 'password123', displayName: '<b>Bob</b>' } });
    expect(ok.status).toBe(201); expect(ok.body.user.role).toBe('viewer'); expect(ok.body.user.displayName).toBe('Bob');
    expect(ok.body.user.passwordHash).toBeUndefined();
    expect((await api(h, 'POST', '/auth/register', { body: { email: 'new@b.co', password: 'password123', displayName: 'Bob' } })).status).toBe(409);
  });
  test('NoSQL operator injection in login is neutralised', async () => {
    const r = await api(h, 'POST', '/auth/login', { body: { email: { $gt: '' }, password: { $gt: '' } } });
    expect(r.status).toBe(400);
  });
});

describe('server-side RBAC', () => {
  test('every member can create a watch space (viewer and host are one tier)', async () => {
    const titles = (await api(h, 'GET', '/titles', { token: viewer.accessToken })).body.titles;
    const playable = titles.find((t) => t.hasTimeline && t.videoAssetUrl);
    const r = await api(h, 'POST', '/watch-spaces', { token: viewer.accessToken, body: { titleId: playable.id } });
    expect(r.status).toBe(201);
    // ...but being a member does not let you read someone else's room
    expect((await api(h, 'GET', `/watch-spaces/${r.body.watchSpaceId}`, { token: host.accessToken })).status).toBe(403);
    expect((await api(h, 'GET', `/watch-spaces/${r.body.watchSpaceId}`, { token: viewer.accessToken })).status).toBe(200);
  });
  test('viewer and host cannot use admin endpoints; admin can', async () => {
    const body = { content: JSON.stringify({ events: [{ ts: 1, type: 'trivia', text: 'x' }] }), format: 'json' };
    expect((await api(h, 'POST', '/admin/timeline/validate', { token: viewer.accessToken, body })).status).toBe(403);
    expect((await api(h, 'POST', '/admin/timeline/validate', { token: host.accessToken, body })).status).toBe(403);
    expect((await api(h, 'POST', '/admin/timeline/validate', { token: admin.accessToken, body })).status).toBe(200);
    expect((await api(h, 'POST', '/admin/recommendations/retrain', { token: viewer.accessToken })).status).toBe(403);
  });
  test('host can create a room; response matches the PRD contract', async () => {
    const { created } = await makeRoom(h, { maxParticipants: 25 });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: 'scheduled' });
    expect(created.body.inviteCode).toMatch(/^NX-[A-Z0-9]{4}$/);
    expect(created.body.watchSpaceId).toBeTruthy();
  });
  test('room creation validates input', async () => {
    const titles = (await api(h, 'GET', '/titles', { token: host.accessToken })).body.titles;
    const t = titles.find((x) => x.hasTimeline);
    expect((await api(h, 'POST', '/watch-spaces', { token: host.accessToken, body: { titleId: t.id, maxParticipants: 500 } })).status).toBe(400);
    expect((await api(h, 'POST', '/watch-spaces', { token: host.accessToken, body: { titleId: t.id, aiVerbosity: 'shouty' } })).status).toBe(400);
    expect((await api(h, 'POST', '/watch-spaces', { token: host.accessToken, body: { titleId: 'nope' } })).status).toBe(400);
    const noVideo = titles.find((x) => !x.hasTimeline);
    expect((await api(h, 'POST', '/watch-spaces', { token: host.accessToken, body: { titleId: noVideo.id } })).status).toBe(400);
  });
  test('only members can read a room, its messages, analytics or ask the co-pilot', async () => {
    const { ws } = await makeRoom(h);
    for (const [m, p, body] of [['GET', `/watch-spaces/${ws.watchSpaceId}`], ['GET', `/watch-spaces/${ws.watchSpaceId}/messages`], ['GET', `/watch-spaces/${ws.watchSpaceId}/analytics`], ['POST', `/watch-spaces/${ws.watchSpaceId}/ai/ask`, { question: 'hi', currentTs: 1 }]]) {
      expect((await api(h, m, p, { token: viewer.accessToken, body })).status).toBe(403);
    }
    expect((await api(h, 'GET', `/watch-spaces/${ws.watchSpaceId}`, { token: host.accessToken })).status).toBe(200);
    expect((await api(h, 'GET', `/watch-spaces/${ws.watchSpaceId}`, { token: admin.accessToken })).status).toBe(200);
  });
  test('invite code is only revealed to the host', async () => {
    const { ws } = await makeRoom(h);
    const asHost = await api(h, 'GET', `/watch-spaces/${ws.watchSpaceId}`, { token: host.accessToken });
    const asAdmin = await api(h, 'GET', `/watch-spaces/${ws.watchSpaceId}`, { token: admin.accessToken });
    expect(asHost.body.watchSpace.inviteCode).toBe(ws.inviteCode);
    expect(asAdmin.body.watchSpace.inviteCode).toBeUndefined();
  });
});

describe('admin timeline upload', () => {
  const title = async () => (await api(h, 'GET', '/titles', { token: admin.accessToken })).body.titles.find((t) => t.hasTimeline);
  test('malformed uploads are rejected with a clear error and nothing is saved', async () => {
    const t = await title();
    const before = (await api(h, 'GET', `/titles/${t.id}/timeline`, { token: admin.accessToken })).body.events.length;
    const bad = await api(h, 'PUT', `/admin/titles/${t.id}/timeline`, { token: admin.accessToken, body: { format: 'json', content: JSON.stringify({ events: [{ ts: 1, type: 'character' }] }) } });
    expect(bad.status).toBe(422); expect(bad.body.errors.length).toBeGreaterThan(0); expect(bad.body.errors[0].path).toMatch(/events/);
    const notJson = await api(h, 'PUT', `/admin/titles/${t.id}/timeline`, { token: admin.accessToken, body: { format: 'json', content: '{oops' } });
    expect(notJson.status).toBe(422);
    const after = (await api(h, 'GET', `/titles/${t.id}/timeline`, { token: admin.accessToken })).body.events.length;
    expect(after).toBe(before);
  });
  test('valid YAML upload replaces the timeline and bumps the version', async () => {
    const t = await title();
    const yaml = 'events:\n  - ts: 5\n    type: trivia\n    text: Replaced timeline entry\n';
    const r = await api(h, 'PUT', `/admin/titles/${t.id}/timeline`, { token: admin.accessToken, body: { format: 'yaml', content: yaml } });
    expect(r.status).toBe(200); expect(r.body.eventCount).toBe(1);
    const events = (await api(h, 'GET', `/titles/${t.id}/timeline?from=0&to=100`, { token: viewer.accessToken })).body.events;
    expect(events).toHaveLength(1); expect(events[0].text).toBe('Replaced timeline entry');
  });
  test('GET timeline validates the range', async () => {
    const t = await title();
    expect((await api(h, 'GET', `/titles/${t.id}/timeline?from=10&to=2`, { token: viewer.accessToken })).status).toBe(400);
  });
});

describe('recommendations & interactions', () => {
  test('new ratings change the rail without a redeploy', async () => {
    const u = await api(h, 'POST', '/auth/register', { body: { email: 'recs@b.co', password: 'password123', displayName: 'Rec User' } });
    const tok = u.body.accessToken;
    const before = (await api(h, 'GET', '/recommendations', { token: tok })).body.recommendations;
    const titles = (await api(h, 'GET', '/titles', { token: tok })).body.titles;
    const horror = titles.filter((t) => t.genres.includes('Thriller')).slice(0, 4);
    for (const t of horror) await api(h, 'POST', '/interactions', { token: tok, body: { titleId: t.id, rating: 5, completed: true, watchedSeconds: t.durationSeconds } });
    const after = (await api(h, 'GET', '/recommendations', { token: tok })).body;
    expect(JSON.stringify(after.recommendations)).not.toBe(JSON.stringify(before));
    expect(after.recommendations.length).toBeGreaterThan(0);
    expect(after.recommendations.every((r) => !horror.some((t) => t.id === r.title.id))).toBe(true); // never re-recommends seen titles
    expect((await api(h, 'POST', '/interactions', { token: tok, body: { titleId: titles[0].id, rating: 9 } })).status).toBe(400);
  });
});
