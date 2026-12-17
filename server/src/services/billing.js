// Plans, checkout and billing.
//   stripe mode: Stripe Checkout (a page hosted by Stripe). We never see card numbers. Needs STRIPE_SECRET_KEY (use a sk_test_ key).
//   demo mode:   no card, no money. Clearly labelled in the UI. Only when BILLING_DEMO allows it (default: not in production).
//   off:         neither is set up; checkout answers 503.
const crypto = require('crypto');
const config = require('../config');
const { bad, forbidden, HttpError } = require('../utils/errors');

const PLANS = {
  free: { id: 'free', name: 'Free', priceUsd: 0, maxRoom: 8 },
  pro: { id: 'pro', name: 'Pro', priceUsd: 9, maxRoom: 25 },
  studio: { id: 'studio', name: 'Studio', priceUsd: 29, maxRoom: 50 },
};
const PAID = ['pro', 'studio'];
const STRIPE = 'https://api.stripe.com/v1';

const mode = () => (config.billing.stripeKey ? 'stripe' : config.billing.demo ? 'demo' : 'off');
const isTestKey = () => /^(sk|rk)_test_/.test(config.billing.stripeKey);
const planOf = (user) => (user && PLANS[user.plan] ? user.plan : 'free');
// Admins are not limited by plan.
const maxRoomFor = (user) => (user && user.role === 'admin' ? 50 : PLANS[planOf(user)].maxRoom);

// Stripe takes form-encoded bodies with bracketed keys: { a: { b: 1 } } becomes a[b]=1.
function flatten(obj, prefix = '', out = new URLSearchParams()) {
  Object.entries(obj).forEach(([k, v]) => {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v && typeof v === 'object') flatten(v, key, out); else if (v !== undefined && v !== null) out.append(key, String(v));
  });
  return out;
}
async function stripe(method, path, params) {
  const res = await fetch(`${STRIPE}${path}`, {
    method,
    headers: { authorization: `Bearer ${config.billing.stripeKey}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: params ? flatten(params).toString() : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `Payment provider error: ${(body.error && body.error.message) || res.status}`);
  return body;
}

function createBillingService(repos) {
  async function activate(userId, plan, ids = {}) {
    if (!PAID.includes(plan)) throw bad('Unknown plan');
    return repos.users.update(userId, { plan, planUpdatedAt: new Date(), stripeCustomerId: ids.customer || '', stripeSubscriptionId: ids.subscription || '' });
  }
  const toFree = (userId) => repos.users.update(userId, { plan: 'free', planUpdatedAt: new Date(), stripeSubscriptionId: '' });

  return {
    PLANS, mode, isTestKey, maxRoomFor, planOf, activate,

    publicPlans() {
      return { mode: mode(), test: mode() !== 'stripe' || isTestKey(), plans: Object.values(PLANS) };
    },

    async startCheckout(user, plan) {
      if (!PAID.includes(plan)) throw bad('Choose the Pro or Studio plan');
      if (planOf(user) === plan) throw bad(`You are already on the ${PLANS[plan].name} plan`);
      const m = mode();
      if (m === 'off') throw new HttpError(503, 'Payments are not set up on this server yet');
      if (m === 'demo') return { demo: true, plan };
      const p = PLANS[plan];
      const session = await stripe('POST', '/checkout/sessions', {
        mode: 'subscription',
        success_url: `${config.billing.publicUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${config.billing.publicUrl}/pricing?canceled=1`,
        client_reference_id: user.id,
        ...(user.stripeCustomerId ? { customer: user.stripeCustomerId } : { customer_email: user.email }),
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: p.priceUsd * 100, recurring: { interval: 'month' }, product_data: { name: `WatchSpaces ${p.name}` } } }],
        metadata: { userId: user.id, plan },
        subscription_data: { metadata: { userId: user.id, plan } },
      });
      return { url: session.url };
    },

    // Demo checkout: switch plan with no payment. Refused unless demo mode is on.
    async demoActivate(user, plan) {
      if (mode() !== 'demo') throw forbidden('Demo checkout is turned off on this server');
      if (!PAID.includes(plan)) throw bad('Choose the Pro or Studio plan');
      return activate(user.id, plan);
    },

    // Called when Stripe sends the person back. We ask Stripe directly, so a made-up session id upgrades nobody.
    async confirm(user, sessionId) {
      if (mode() !== 'stripe') throw bad('Card payments are not set up');
      if (typeof sessionId !== 'string' || !/^cs_[A-Za-z0-9_]{10,200}$/.test(sessionId)) throw bad('Invalid session id');
      const s = await stripe('GET', `/checkout/sessions/${sessionId}`);
      const paid = s.status === 'complete' && ['paid', 'no_payment_required'].includes(s.payment_status);
      if (!paid) throw bad('That payment is not complete yet');
      if (s.client_reference_id !== user.id || !s.metadata || s.metadata.userId !== user.id) throw forbidden('That payment belongs to another account');
      return activate(user.id, s.metadata.plan, { customer: s.customer, subscription: s.subscription });
    },

    // Stripe calls this itself, so a closed browser tab never loses a paid upgrade.
    verifyWebhook(rawBody, header) {
      const secret = config.billing.webhookSecret;
      if (!secret) throw new HttpError(503, 'Webhook secret is not set');
      const parts = Object.fromEntries(String(header || '').split(',').map((x) => x.trim().split('=')).filter((x) => x.length === 2));
      const sigs = String(header || '').split(',').map((x) => x.trim()).filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
      if (!parts.t || !sigs.length) throw bad('Missing signature');
      if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) throw bad('Signature too old');
      const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex');
      const ok = sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
      if (!ok) throw bad('Bad signature');
      return JSON.parse(rawBody);
    },
    async handleEvent(event) {
      const obj = (event.data && event.data.object) || {};
      if (event.type === 'checkout.session.completed' && obj.metadata && obj.metadata.userId && ['paid', 'no_payment_required'].includes(obj.payment_status)) {
        await activate(obj.metadata.userId, obj.metadata.plan, { customer: obj.customer, subscription: obj.subscription });
      } else if (event.type === 'customer.subscription.deleted' && obj.metadata && obj.metadata.userId) {
        await toFree(obj.metadata.userId);
      }
    },

    async cancel(user) {
      if (planOf(user) === 'free') throw bad('You are already on the Free plan');
      if (mode() === 'stripe' && user.stripeSubscriptionId) await stripe('DELETE', `/subscriptions/${user.stripeSubscriptionId}`);
      return toFree(user.id);
    },
  };
}

module.exports = { createBillingService, PLANS };
