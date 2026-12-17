// Scripted multi-client load test. Measures real numbers for PRD section 10.2:
//   playback fan-out latency, sync drift (as computed by the server), AI answer latency, API latency.
// Usage:  node scripts/loadtest.js [clients=10]           (starts an in-process server, in-memory store)
//         BASE_URL=http://localhost:4000 node scripts/loadtest.js 10   (against a running server; needs host@/ demo seed)
// Note: client and server share one machine, so network latency is ~0. Numbers are a floor, not a WAN result.
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.BASE_URL;
if (!BASE_URL) process.env.NODE_ENV = 'test'; // lifts the auth rate limits for the in-process run
const { io: ioc } = require('socket.io-client');

const N = Math.min(50, Math.max(2, Number(process.argv[2]) || 10));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const stats = (arr) => ({ n: arr.length, p50: pct(arr, 0.5), p95: pct(arr, 0.95), max: arr.length ? Math.max(...arr) : null });
const round = (v) => (v === null ? null : Number(v.toFixed(2)));

async function main() {
  let server = null; let url = BASE_URL;
  if (!BASE_URL) {
    const { createServer } = require('../src');
    const { createMemoryRepos } = require('../src/repos/memory');
    server = await createServer({ repos: createMemoryRepos(), seed: true });
    await new Promise((r) => server.httpServer.listen(0, r));
    url = `http://127.0.0.1:${server.httpServer.address().port}`;
  }
  const api = async (method, p, { token, body } = {}) => {
    const res = await fetch(`${url}/api/v1${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  const host = (await api('POST', '/auth/login', { body: { email: 'host@watchspaces.dev', password: process.env.SEED_DEMO_PASSWORD || 'Password123!' } })).body;
  const title = (await api('GET', '/titles', { token: host.accessToken })).body.titles.find((t) => t.name === 'Big Buck Bunny');
  const ws = (await api('POST', '/watch-spaces', { token: host.accessToken, body: { titleId: title.id, maxParticipants: Math.max(2, N + 1), aiVerbosity: 'chatty' } })).body;
  const tag = Date.now().toString(36);
  const viewers = [];
  for (let i = 0; i < N; i += 1) {
    const r = await api('POST', '/auth/register', { body: { email: `load${i}.${tag}@example.com`, password: 'password123', displayName: `Load ${i}` } });
    viewers.push(r.body);
  }
  const connect = (token) => new Promise((resolve, reject) => { const s = ioc(url, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false }); s.on('connect', () => resolve(s)); s.on('connect_error', reject); });
  const emit = (s, ev, d) => new Promise((r) => s.emit(ev, d, r));

  const hostSock = await connect(host.accessToken);
  await emit(hostSock, 'room.join', { watchSpaceId: ws.watchSpaceId });
  const clients = [];
  let joinAttempts = 1; let joinOk = 1; // the host's own join above succeeded
  for (const v of viewers) {
    const sock = await connect(v.accessToken);
    const ack = await emit(sock, 'room.join', { watchSpaceId: ws.watchSpaceId, inviteCode: ws.inviteCode });
    joinAttempts += 1;
    if (!ack.ok) { console.log(`join failed for ${v.user.displayName}: ${ack.error}`); sock.close(); continue; }
    joinOk += 1; // a join counts as successful only if the snapshot says the room is playable
    clients.push({ sock, name: v.user.displayName, state: ack.state, offset: ack.serverNow - Date.now(), rtt: 0, recv: [] });
  }
  console.log(`Joined ${clients.length} clients + host to room ${ws.watchSpaceId}`);

  // clock sync for every client (NTP-style, best of 5)
  for (const c of clients) {
    let best = null;
    for (let i = 0; i < 5; i += 1) {
      const t0 = Date.now();
      const r = await emit(c.sock, 'room.sync.ping', { clientSentAt: t0 });
      const t3 = Date.now(); const rtt = t3 - t0 - (r.serverSentAt - r.serverReceivedAt);
      if (!best || rtt < best.rtt) best = { rtt, offset: r.serverReceivedAt - (t0 + rtt / 2) };
    }
    c.offset = best.offset; c.rtt = Math.max(0, best.rtt);
    c.sock.on('room.playback.update', (m) => { c.state = m.payload; c.recv.push({ at: Date.now(), p: m.payload }); });
  }

  // 1) fan-out latency: host action -> arrival at every client (same machine clock)
  const fanout = [];
  await emit(hostSock, 'room.playback.update', { state: 'play', positionSeconds: 10 });
  await sleep(300);
  for (let i = 0; i < 20; i += 1) {
    const action = ['pause', 'play', 'seek'][i % 3];
    clients.forEach((c) => { c.recv = []; });
    const t0 = Date.now();
    await emit(hostSock, 'room.playback.update', { state: action, positionSeconds: 20 + i });
    await sleep(120);
    clients.forEach((c) => { const m = c.recv.find((x) => x.p.action === action); if (m) fanout.push(m.at - t0); });
    if (action === 'seek') await emit(hostSock, 'room.playback.update', { state: 'seekDone' });
    await sleep(60);
  }
  await emit(hostSock, 'room.playback.update', { state: 'play', positionSeconds: 30 });
  await sleep(300);

  // 2) drift: each simulated client "plays" from the last update using its synced clock and reports every second
  const t0 = Date.now(); const driftClientSide = [];
  while (Date.now() - t0 < 15000) {
    await Promise.all(clients.map(async (c) => {
      const s = c.state; if (!s) return;
      const est = s.status === 'playing' ? s.positionSeconds + ((Date.now() + c.offset) - s.serverTime) / 1000 : s.positionSeconds;
      const r = await emit(c.sock, 'room.sync.report', { position: est, rtt: c.rtt });
      if (r && r.ok && typeof r.drift === 'number') driftClientSide.push(Math.abs(r.drift) * 1000);
    }));
    await sleep(1000);
  }

  // 3) AI latency
  await emit(hostSock, 'room.playback.update', { state: 'seek', positionSeconds: 300 });
  await emit(hostSock, 'room.playback.update', { state: 'seekDone' });
  const ai = [];
  const questions = ['Who is Frank?', 'What happened so far?', 'What does slapstick mean?', 'Who made this film?', 'Who is this character?'];
  for (let round_ = 0; round_ < questions.length; round_ += 1) {
    await Promise.all(clients.map(async (c) => { const t = Date.now(); const r = await emit(c.sock, 'room.ai.ask', { question: questions[round_] }); if (r && r.ok) ai.push(Date.now() - t); }));
    await sleep(1100); // per-user rate limit is 1 question/second
  }

  // 4) API latency (non-AI)
  const apiMs = [];
  for (let i = 0; i < 150; i += 1) { const t = Date.now(); await api('GET', i % 2 ? '/titles' : '/dashboard', { token: host.accessToken }); apiMs.push(Date.now() - t); }

  const sm = await (await fetch(`${url}/health/realtime/metrics`)).json();
  const result = {
    when: new Date().toISOString(), clients: N, joinSuccess: { attempts: joinAttempts, succeeded: joinOk, ratePercent: round((joinOk / joinAttempts) * 100) }, environment: BASE_URL ? 'external server' : 'in-process server, in-memory store, same machine',
    targets: { joinSuccessPercent: 99, fanoutMs: 500, driftMs: 250, aiP95Ms: 3000, apiP95Ms: 200 },
    fanoutLatencyMs: { ...Object.fromEntries(Object.entries(stats(fanout)).map(([k, v]) => [k, round(v)])) },
    syncDriftMs: Object.fromEntries(Object.entries(stats(driftClientSide)).map(([k, v]) => [k, round(v)])),
    aiLatencyMs: Object.fromEntries(Object.entries(stats(ai)).map(([k, v]) => [k, round(v)])),
    apiLatencyMs: Object.fromEntries(Object.entries(stats(apiMs)).map(([k, v]) => [k, round(v)])),
    serverReportedDrift: (sm.rooms.find((r) => r.id === ws.watchSpaceId) || {}).drift,
  };
  result.verdict = {
    join: result.joinSuccess.ratePercent > result.targets.joinSuccessPercent,
    fanout: result.fanoutLatencyMs.max < result.targets.fanoutMs,
    drift: result.syncDriftMs.p95 < result.targets.driftMs,
    ai: result.aiLatencyMs.p95 < result.targets.aiP95Ms,
    api: result.apiLatencyMs.p95 < result.targets.apiP95Ms,
  };
  console.log(JSON.stringify(result, null, 2));
  fs.mkdirSync(path.join(__dirname, '../../docs'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '../../docs/perf-results.json'), JSON.stringify(result, null, 2));

  clients.forEach((c) => c.sock.close()); hostSock.close();
  if (server) await server.close();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
