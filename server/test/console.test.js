const { start, api, login } = require('./helpers/harness');

let h; let admin; let host; let viewer;
beforeAll(async () => {
  h = await start();
  [admin, host, viewer] = await Promise.all([login(h, 'admin@watchspaces.dev'), login(h, 'host@watchspaces.dev'), login(h, 'viewer@watchspaces.dev')]);
});
afterAll(() => h.close());

describe('admin console is admin-only on the server', () => {
  test.each(['/admin/users', '/admin/overview'])('%s rejects anonymous, viewer and host', async (path) => {
    expect((await api(h, 'GET', path)).status).toBe(401);
    expect((await api(h, 'GET', path, { token: viewer.accessToken })).status).toBe(403);
    expect((await api(h, 'GET', path, { token: host.accessToken })).status).toBe(403);
  });
  test('role changes are admin-only', async () => {
    const r = await api(h, 'PATCH', `/admin/users/${viewer.user.id}/role`, { token: host.accessToken, body: { role: 'admin' } });
    expect(r.status).toBe(403);
    const me = await api(h, 'PATCH', `/admin/users/${viewer.user.id}/role`, { token: viewer.accessToken, body: { role: 'admin' } });
    expect(me.status).toBe(403);
  });
  test('users list never exposes password or token hashes', async () => {
    const r = await api(h, 'GET', '/admin/users', { token: admin.accessToken });
    expect(r.status).toBe(200); expect(r.body.users.length).toBeGreaterThan(80);
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|refreshTokenHash/);
  });
  test('overview reports totals', async () => {
    const r = await api(h, 'GET', '/admin/overview', { token: admin.accessToken });
    expect(r.status).toBe(200);
    expect(r.body.users.total).toBeGreaterThan(80); expect(r.body.users.byRole.admin).toBeGreaterThanOrEqual(1);
    expect(r.body.titles.withTimeline).toBe(3); expect(r.body.usage.sessionsPerDay).toHaveLength(14);
  });
});

describe('role changes', () => {
  let user;
  beforeAll(async () => {
    const reg = await api(h, 'POST', '/auth/register', { body: { email: 'promote@example.com', password: 'Passw0rd!x', displayName: 'Promote Me' } });
    user = reg.body;
  });
  test('admin can promote a user and the old refresh token stops working', async () => {
    const r = await api(h, 'PATCH', `/admin/users/${user.user.id}/role`, { token: admin.accessToken, body: { role: 'host' } });
    expect(r.status).toBe(200); expect(r.body.user.role).toBe('host');
    const refresh = await api(h, 'POST', '/auth/refresh', { body: { refreshToken: user.refreshToken } });
    expect(refresh.status).toBe(401); // must sign in again to get the new role
    const again = await login(h, 'promote@example.com', 'Passw0rd!x');
    expect(again.user.role).toBe('host');
  });
  test('rejects invalid roles, unknown users and changing your own role', async () => {
    expect((await api(h, 'PATCH', `/admin/users/${user.user.id}/role`, { token: admin.accessToken, body: { role: 'superuser' } })).status).toBe(400);
    expect((await api(h, 'PATCH', '/admin/users/does-not-exist/role', { token: admin.accessToken, body: { role: 'host' } })).status).toBe(404);
    expect((await api(h, 'PATCH', `/admin/users/${admin.user.id}/role`, { token: admin.accessToken, body: { role: 'viewer' } })).status).toBe(400);
  });
});

describe('profile, onboarding and password', () => {
  test('display name is validated and sanitised', async () => {
    const ok = await api(h, 'PATCH', '/auth/me/profile', { token: viewer.accessToken, body: { displayName: '<b>Vic</b> Two' } });
    expect(ok.status).toBe(200); expect(ok.body.user.displayName).not.toMatch(/</);
    expect((await api(h, 'PATCH', '/auth/me/profile', { token: viewer.accessToken, body: { displayName: 'x' } })).status).toBe(400);
  });
  test('onboarding flag must be a boolean and is saved', async () => {
    expect((await api(h, 'PATCH', '/auth/me/preferences', { token: viewer.accessToken, body: { onboardingDone: 'yes' } })).status).toBe(400);
    const ok = await api(h, 'PATCH', '/auth/me/preferences', { token: viewer.accessToken, body: { onboardingDone: true, genreAffinity: ['Comedy'] } });
    expect(ok.body.user.preferences.onboardingDone).toBe(true); expect(ok.body.user.preferences.genreAffinity).toEqual(['Comedy']);
  });
  test('changing password checks the current one and revokes other sessions', async () => {
    const reg = await api(h, 'POST', '/auth/register', { body: { email: 'pw@example.com', password: 'OldPassw0rd', displayName: 'Pat W' } });
    const t = reg.body.accessToken;
    expect((await api(h, 'POST', '/auth/change-password', { token: t, body: { currentPassword: 'wrong-one', newPassword: 'NewPassw0rd1' } })).status).toBe(401);
    expect((await api(h, 'POST', '/auth/change-password', { token: t, body: { currentPassword: 'OldPassw0rd', newPassword: 'short' } })).status).toBe(400);
    const ok = await api(h, 'POST', '/auth/change-password', { token: t, body: { currentPassword: 'OldPassw0rd', newPassword: 'NewPassw0rd1' } });
    expect(ok.status).toBe(200); expect(ok.body.accessToken).toBeTruthy();
    expect((await api(h, 'POST', '/auth/refresh', { body: { refreshToken: reg.body.refreshToken } })).status).toBe(401);
    expect((await api(h, 'POST', '/auth/login', { body: { email: 'pw@example.com', password: 'OldPassw0rd' } })).status).toBe(401);
    expect((await api(h, 'POST', '/auth/login', { body: { email: 'pw@example.com', password: 'NewPassw0rd1' } })).status).toBe(200);
  });
});
