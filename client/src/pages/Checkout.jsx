import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import { applyUser, PLAN_NAME, ROOM_LIMIT } from '../lib/billing.js';

const PRICE = { pro: 9, studio: 29 };

export default function Checkout() {
  const { plan } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false); // stops the "already on this plan" redirect from jumping ahead of the success page
  useEffect(() => { api('/billing/plans', { auth: false }).then(setInfo).catch((e) => setError(e.message)); }, []);
  if (!PRICE[plan]) return <Navigate to="/pricing" replace />;
  if (!paid && user.plan === plan) return <Navigate to="/settings" replace />;

  async function pay() {
    setBusy(true); setError('');
    try {
      const r = await api('/billing/checkout', { method: 'POST', body: { plan } });
      if (r.url) { window.location.assign(r.url); return; } // Stripe's own page takes the card details
      const done = await api('/billing/demo-activate', { method: 'POST', body: { plan } });
      setPaid(true); applyUser(done.user);
      nav('/billing/success?demo=1', { replace: true });
    } catch (e) { setError(e.message); setBusy(false); }
  }

  const mode = info && info.mode;
  return (
    <main className="page checkout">
      <div className="page-head"><h1>Checkout</h1></div>
      <div className="checkout-grid">
        <section className="card order">
          <h2>{PLAN_NAME[plan]} plan</h2>
          <p className="muted">Billed monthly. Cancel any time from Settings.</p>
          <dl>
            <div><dt>Plan</dt><dd>{PLAN_NAME[plan]}</dd></div>
            <div><dt>Room size</dt><dd>Up to {ROOM_LIMIT[plan]} people</dd></div>
            <div><dt>Now</dt><dd>{PLAN_NAME[user.plan || 'free']} (up to {ROOM_LIMIT[user.plan || 'free']})</dd></div>
          </dl>
          <div className="total"><span>Total today</span><strong>${PRICE[plan]}.00 <small>/ month</small></strong></div>
        </section>
        <section className="card pay">
          {mode === 'stripe' && info.test && <div className="alert info"><strong>Test mode.</strong> On the next page use card 4242 4242 4242 4242, any future date, any CVC. No real money moves.</div>}
          {mode === 'stripe' && !info.test && <p className="muted small">You will pay on Stripe's secure page. WatchSpaces never sees your card number.</p>}
          {mode === 'demo' && <div className="alert info"><strong>Demo checkout.</strong> No card is needed and no money is taken. This only switches your plan so you can try it.</div>}
          {mode === 'off' && <div className="alert error">Payments are not set up on this server yet.</div>}
          {error && <div className="alert error" role="alert">{error}</div>}
          <button className="btn primary large" onClick={pay} disabled={busy || !mode || mode === 'off'}>
            {busy ? 'One moment…' : mode === 'demo' ? `Start ${PLAN_NAME[plan]} (demo)` : `Pay $${PRICE[plan]} with Stripe`}
          </button>
          <Link to="/pricing" className="btn ghost">Back to plans</Link>
        </section>
      </div>
    </main>
  );
}

export function BillingSuccess() {
  const { user } = useAuth();
  const [state, setState] = useState(() => (new URLSearchParams(window.location.search).get('demo') ? 'done' : 'checking'));
  const [error, setError] = useState('');
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('session_id');
    if (!id) return;
    api('/billing/confirm', { method: 'POST', body: { sessionId: id } })
      .then((r) => { applyUser(r.user); setState('done'); })
      .catch((e) => { setError(e.message); setState('failed'); });
  }, []);
  return (
    <main className="page">
      {state === 'checking' && <p className="muted" role="status">Confirming your payment…</p>}
      {state === 'done' && (
        <div className="card order" role="status">
          <h1>You are on {PLAN_NAME[user.plan || 'free']}</h1>
          <p className="muted">You can now host rooms of up to {ROOM_LIMIT[user.plan || 'free']} people.</p>
          <div className="row gap wrap"><Link to="/browse" className="btn primary">Pick a title</Link><Link to="/settings" className="btn ghost">View plan</Link></div>
        </div>
      )}
      {state === 'failed' && (
        <div className="card order">
          <h1>We could not confirm the payment</h1>
          <div className="alert error" role="alert">{error}</div>
          <p className="muted">If you were charged, your plan is added as soon as Stripe confirms it. Refresh Settings in a minute.</p>
          <Link to="/settings" className="btn">Go to Settings</Link>
        </div>
      )}
    </main>
  );
}
