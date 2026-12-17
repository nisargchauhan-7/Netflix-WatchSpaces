const { io: ioc } = require('socket.io-client');
const { createServer } = require('../../src');
const { createMemoryRepos } = require('../../src/repos/memory');

async function start(realtime = {}) {
  const repos = createMemoryRepos();
  const s = await createServer({ repos, seed: true, realtime: { reconnectGraceMs: 150, hostGraceMs: 250, seekSettleMs: 150, voteDurationMs: 400, chatFlushMs: 50, tickMs: 50, ...realtime } });
  await new Promise((r) => s.httpServer.listen(0, r));
  const url = `http://127.0.0.1:${s.httpServer.address().port}`;
  return { ...s, url };
}

async function api(h, method, path, { token, body } = {}) {
  const res = await fetch(`${h.url}/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = text; }
  return { status: res.status, body: json };
}
const login = async (h, email, password = 'Password123!') => (await api(h, 'POST', '/auth/login', { body: { email, password } })).body;

function connect(h, token) {
  return new Promise((resolve, reject) => {
    const s = ioc(h.url, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
const emit = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
const once = (s, ev, ms = 2000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), ms);
  s.once(ev, (m) => { clearTimeout(t); resolve(m); });
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Create a room as the demo host and return handles.
async function makeRoom(h, opts = {}) {
  const host = await login(h, 'host@watchspaces.dev');
  const titles = (await api(h, 'GET', '/titles', { token: host.accessToken })).body.titles;
  const title = titles.find((t) => t.name === 'Big Buck Bunny');
  const created = await api(h, 'POST', '/watch-spaces', { token: host.accessToken, body: { titleId: title.id, aiVerbosity: 'normal', votingEnabled: true, ...opts } });
  return { host, title, ws: created.body, created };
}

module.exports = { start, api, login, connect, emit, once, sleep, makeRoom };
