const { validateConfig } = require('../src/config/validate');
const { start } = require('./helpers/harness');

const good = () => ({
  env: 'production', store: 'mongo', seedOnBoot: false, trustProxy: 1,
  clientOrigin: ['https://app.example.com'],
  llm: { apiKey: '' },
  jwt: { secretFromEnv: true, refreshSecretFromEnv: true, secret: 'a'.repeat(40), refreshSecret: 'b'.repeat(40), accessTtlSeconds: 900 },
});
const env = { MONGO_URI: 'mongodb://mongo:27017/ws' };

describe('production configuration checks', () => {
  test('a correct production config passes', () => expect(validateConfig(good(), env).errors).toEqual([]));
  test('missing JWT secrets are refused', () => {
    const c = good(); c.jwt.secretFromEnv = false; c.jwt.refreshSecretFromEnv = false;
    expect(validateConfig(c, env).errors.length).toBeGreaterThanOrEqual(2);
  });
  test('short or identical secrets are refused', () => {
    const c = good(); c.jwt.secret = 'short';
    expect(validateConfig(c, env).errors.join(' ')).toMatch(/at least 32/);
    const d = good(); d.jwt.refreshSecret = d.jwt.secret;
    expect(validateConfig(d, env).errors.join(' ')).toMatch(/different/);
  });
  test('memory store, seed-on-boot, wildcard CORS and missing MONGO_URI are refused', () => {
    const c = good(); c.store = 'memory'; c.seedOnBoot = true; c.clientOrigin = ['*'];
    const e = validateConfig(c, {}).errors.join(' ');
    expect(e).toMatch(/STORE=memory/); expect(e).toMatch(/SEED_ON_BOOT/); expect(e).toMatch(/not "\*"/); expect(e).toMatch(/MONGO_URI/);
  });
  test('localhost-only origin and missing TRUST_PROXY only warn', () => {
    const c = good(); c.clientOrigin = ['http://localhost:5173']; c.trustProxy = 0;
    const r = validateConfig(c, env);
    expect(r.errors).toEqual([]); expect(r.warnings.length).toBeGreaterThanOrEqual(2);
  });
  test('development is not blocked by production rules', () => {
    const c = good(); c.env = 'development'; c.store = 'memory'; c.jwt.secretFromEnv = false;
    expect(validateConfig(c, {}).errors).toEqual([]);
  });
  test('access token lifetime above one hour is always refused', () => {
    const c = good(); c.env = 'development'; c.jwt.accessTtlSeconds = 7200;
    expect(validateConfig(c, {}).errors.join(' ')).toMatch(/3600/);
  });
});

describe('operational endpoints', () => {
  let h;
  beforeAll(async () => { h = await start(); });
  afterAll(() => h.close());

  test('/health/ready reports ready when the database answers', async () => {
    const r = await fetch(`${h.url}/health/ready`);
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ status: 'ready', database: 'up' });
  });
  test('/health/ready reports 503 when the database is down', async () => {
    const original = h.repos.ping; h.repos.ping = async () => { throw new Error('down'); };
    const r = await fetch(`${h.url}/health/ready`);
    h.repos.ping = original;
    expect(r.status).toBe(503); expect((await r.json()).database).toBe('down');
  });
  test('every response carries a request id; a valid incoming one is reused', async () => {
    const a = await fetch(`${h.url}/health`);
    expect(a.headers.get('x-request-id')).toMatch(/^[\w-]{8,64}$/);
    const b = await fetch(`${h.url}/health`, { headers: { 'X-Request-Id': 'trace-12345678' } });
    expect(b.headers.get('x-request-id')).toBe('trace-12345678');
    const c = await fetch(`${h.url}/health`, { headers: { 'X-Request-Id': 'bad id with spaces <script>' } });
    expect(c.headers.get('x-request-id')).not.toMatch(/script/);
  });
  test('unknown routes return a JSON 404, not a stack trace', async () => {
    const r = await fetch(`${h.url}/api/v1/nope`);
    expect(r.status).toBe(404); expect(await r.json()).toHaveProperty('error');
  });
  test('security headers are set and the framework is not advertised', async () => {
    const r = await fetch(`${h.url}/health`);
    expect(r.headers.get('x-powered-by')).toBeNull();
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('strict-transport-security')).toBeTruthy();
  });
});
