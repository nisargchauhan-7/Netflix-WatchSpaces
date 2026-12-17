const crypto = require('crypto');
const config = require('../src/config');
const { start, api, login } = require('./helpers/harness');

let h; let vic; let sam;
const roomBody = (titleId, n) => ({ titleId, maxParticipants: n });
const titleId = async (token) => (await api(h, 'GET', '/titles', { token })).body.titles.find((t) => t.hasTimeline).id;
const saved = { ...config.billing };
afterEach(() => { Object.assign(config.billing, saved); jest.restoreAllMocks(); });
beforeAll(async () => {
  h = await start();
  [vic, sam] = await Promise.all([login(h, 'viewer@watchspaces.dev'), login(h, 'viewer2@watchspaces.dev')]);
});
afterAll(() => h.close());

describe('plans and room size', () => {
  test('plans are public and describe the three tiers', async () => {
    const r = await api(h, 'GET', '/billing/plans');
    expect(r.status).toBe(200);
    expect(r.body.plans.map((p) => [p.id, p.priceUsd, p.maxRoom])).toEqual([['free', 0, 8], ['pro', 9, 25], ['studio', 29, 50]]);
    expect(r.body.mode).toBe('demo');
  });
  test('a free account can host up to 8 people and gets a clear 402 above that', async () => {
    const id = await titleId(vic.accessToken);
    expect((await api(h, 'POST', '/watch-spaces', { token: vic.accessToken, body: roomBody(id, 8) })).status).toBe(201);
    const over = await api(h, 'POST', '/watch-spaces', { token: vic.accessToken, body: roomBody(id, 9) });
    expect(over.status).toBe(402);
    expect(over.body.error).toMatch(/Free plan allows rooms of up to 8/);
    expect(over.body.details.limit).toBe(8);
  });
  test('the default room size never exceeds the plan', async () => {
    const id = await titleId(vic.accessToken);
    const r = await api(h, 'POST', '/watch-spaces', { token: vic.accessToken, body: { titleId: id } });
    expect(r.status).toBe(201);
    const room = await api(h, 'GET', `/watch-spaces/${r.body.watchSpaceId}`, { token: vic.accessToken });
    expect(room.body.watchSpace.settings.maxParticipants).toBe(8);
  });
  test('a size outside 2 to 50 is still a 400, not a plan error', async () => {
    const id = await titleId(vic.accessToken);
    expect((await api(h, 'POST', '/watch-spaces', { token: vic.accessToken, body: roomBody(id, 500) })).status).toBe(400);
  });
  test('a paid plan raises the limit and the new plan shows on the account', async () => {
    const id = await titleId(sam.accessToken);
    expect((await api(h, 'POST', '/billing/demo-activate', { token: sam.accessToken, body: { plan: 'pro' } })).body.user.plan).toBe('pro');
    expect((await api(h, 'POST', '/watch-spaces', { token: sam.accessToken, body: roomBody(id, 25) })).status).toBe(201);
    expect((await api(h, 'POST', '/watch-spaces', { token: sam.accessToken, body: roomBody(id, 26) })).status).toBe(402);
    expect((await api(h, 'GET', '/auth/me', { token: sam.accessToken })).body.user.plan).toBe('pro');
  });
});

describe('demo checkout', () => {
  test('requires sign-in and a valid paid plan', async () => {
    expect((await api(h, 'POST', '/billing/checkout', { body: { plan: 'pro' } })).status).toBe(401);
    expect((await api(h, 'POST', '/billing/checkout', { token: vic.accessToken, body: { plan: 'free' } })).status).toBe(400);
    expect((await api(h, 'POST', '/billing/checkout', { token: vic.accessToken, body: { plan: 'gold' } })).status).toBe(400);
  });
  test('says demo, and refuses to buy the plan you already have', async () => {
    expect((await api(h, 'POST', '/billing/checkout', { token: vic.accessToken, body: { plan: 'pro' } })).body).toEqual({ demo: true, plan: 'pro' });
    expect((await api(h, 'POST', '/billing/checkout', { token: sam.accessToken, body: { plan: 'pro' } })).status).toBe(400);
  });
  test('cancel returns the account to Free; cancelling Free is an error', async () => {
    const r = await api(h, 'POST', '/billing/cancel', { token: sam.accessToken });
    expect(r.status).toBe(200); expect(r.body.user.plan).toBe('free');
    expect((await api(h, 'POST', '/billing/cancel', { token: sam.accessToken })).status).toBe(400);
  });
  test('when demo mode is off and no Stripe key is set, nobody can upgrade for free', async () => {
    config.billing.demo = false; config.billing.stripeKey = '';
    expect((await api(h, 'POST', '/billing/checkout', { token: vic.accessToken, body: { plan: 'pro' } })).status).toBe(503);
    expect((await api(h, 'POST', '/billing/demo-activate', { token: vic.accessToken, body: { plan: 'pro' } })).status).toBe(403);
    expect((await api(h, 'GET', '/auth/me', { token: vic.accessToken })).body.user.plan).toBe('free');
  });
});

describe('Stripe mode (Stripe calls are mocked)', () => {
  const session = (over = {}) => ({ id: 'cs_test_abc1234567890', url: 'https://checkout.stripe.com/c/pay/cs_test_abc1234567890', status: 'complete', payment_status: 'paid', customer: 'cus_1', subscription: 'sub_1', ...over });

  test('checkout creates a hosted Stripe session with the right amount and returns its address', async () => {
    config.billing.stripeKey = 'sk_test_123'; config.billing.demo = false;
    let sent;
    const real = global.fetch;
    jest.spyOn(global, 'fetch').mockImplementation(async (url, opts = {}) => {
      if (String(url).startsWith('https://api.stripe.com')) { sent = { url: String(url), opts }; return { ok: true, status: 200, json: async () => session() }; }
      return real(url, opts);
    });
    const r = await api(h, 'POST', '/billing/checkout', { token: vic.accessToken, body: { plan: 'studio' } });
    expect(r.body.url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    const form = new URLSearchParams(sent.opts.body);
    expect(sent.url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(sent.opts.headers.authorization).toBe('Bearer sk_test_123');
    expect(form.get('mode')).toBe('subscription');
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('2900');
    expect(form.get('metadata[plan]')).toBe('studio');
    expect(form.get('client_reference_id')).toBe(vic.user.id);
    expect(form.get('success_url')).toContain('{CHECKOUT_SESSION_ID}');
    expect(JSON.stringify([...form.keys()])).not.toMatch(/card|number|cvc/i); // we never handle card details
  });

  test('confirm upgrades only for a paid session that belongs to the same account', async () => {
    config.billing.stripeKey = 'sk_test_123'; config.billing.demo = false;
    const real = global.fetch;
    let body = session({ client_reference_id: vic.user.id, metadata: { userId: vic.user.id, plan: 'pro' } });
    jest.spyOn(global, 'fetch').mockImplementation(async (url, opts) => (String(url).startsWith('https://api.stripe.com') ? { ok: true, status: 200, json: async () => body } : real(url, opts)));
    expect((await api(h, 'POST', '/billing/confirm', { token: sam.accessToken, body: { sessionId: 'cs_test_abc1234567890' } })).status).toBe(403); // someone else's payment
    body = session({ payment_status: 'unpaid', client_reference_id: vic.user.id, metadata: { userId: vic.user.id, plan: 'pro' } });
    expect((await api(h, 'POST', '/billing/confirm', { token: vic.accessToken, body: { sessionId: 'cs_test_abc1234567890' } })).status).toBe(400); // not paid
    expect((await api(h, 'POST', '/billing/confirm', { token: vic.accessToken, body: { sessionId: '../etc' } })).status).toBe(400);
    body = session({ client_reference_id: vic.user.id, metadata: { userId: vic.user.id, plan: 'pro' } });
    const ok = await api(h, 'POST', '/billing/confirm', { token: vic.accessToken, body: { sessionId: 'cs_test_abc1234567890' } });
    expect(ok.status).toBe(200); expect(ok.body.user.plan).toBe('pro');
  });

  test('webhook accepts only correctly signed events', async () => {
    config.billing.webhookSecret = 'whsec_test';
    const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: { payment_status: 'paid', customer: 'cus_9', subscription: 'sub_9', metadata: { userId: sam.user.id, plan: 'studio' } } } });
    const sign = (t, secret = 'whsec_test') => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
    const post = (sig) => fetch(`${h.url}/api/v1/billing/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...(sig ? { 'stripe-signature': sig } : {}) }, body: raw });
    const now = Math.floor(Date.now() / 1000);
    expect((await post()).status).toBe(400);
    expect((await post(sign(now, 'wrong'))).status).toBe(400);
    expect((await post(sign(now - 4000))).status).toBe(400); // replayed old event
    expect((await api(h, 'GET', '/auth/me', { token: sam.accessToken })).body.user.plan).toBe('free');
    expect((await post(sign(now))).status).toBe(200);
    expect((await api(h, 'GET', '/auth/me', { token: sam.accessToken })).body.user.plan).toBe('studio');
    const gone = JSON.stringify({ type: 'customer.subscription.deleted', data: { object: { metadata: { userId: sam.user.id, plan: 'studio' } } } });
    const t = Math.floor(Date.now() / 1000);
    const res = await fetch(`${h.url}/api/v1/billing/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', 'whsec_test').update(`${t}.${gone}`).digest('hex')}` }, body: gone });
    expect(res.status).toBe(200);
    expect((await api(h, 'GET', '/auth/me', { token: sam.accessToken })).body.user.plan).toBe('free');
  });
});
