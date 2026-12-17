import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import { SiteNav, SiteFooter } from '../components/SiteChrome.jsx';

const PLANS = [
  { id: 'free', name: 'Free', price: '$0', note: 'For trying a room with friends', room: 8 },
  { id: 'pro', name: 'Pro', price: '$9', note: 'For regular movie nights', room: 25, featured: true },
  { id: 'studio', name: 'Studio', price: '$29', note: 'For big groups and screenings', room: 50 },
];
const EVERY = ['Synced playback with drift correction', 'Live chat and presence', 'AI co-pilot with sourced answers', 'Group voting and host controls', 'Recommendations and watch history', 'Watch alone with the full player'];

function ModeNote({ mode, test }) {
  if (!mode) return null;
  if (mode === 'off') return <div className="alert info">Payments are not set up on this server yet. Plans cannot be bought here.</div>;
  if (mode === 'demo') return <div className="alert info"><strong>Demo checkout.</strong> Choosing a plan switches it instantly. No card is needed and no money is taken.</div>;
  return test ? <div className="alert info"><strong>Test mode.</strong> Pay with the test card 4242 4242 4242 4242, any future date and any CVC. No real money moves.</div> : null;
}

export default function Pricing() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [info, setInfo] = useState(null);
  useEffect(() => { api('/billing/plans', { auth: false }).then(setInfo).catch(() => setInfo({ mode: 'off' })); }, []);
  const current = user ? user.plan || 'free' : null;
  const rank = { free: 0, pro: 1, studio: 2 };
  const off = info && info.mode === 'off';

  const cta = (p) => {
    if (p.id === 'free') return user ? <button className="btn" disabled>{current === 'free' ? 'Your plan' : 'Included'}</button> : <Link to="/signup" className="btn primary">Start free</Link>;
    if (current === p.id) return <button className="btn" disabled>Your plan</button>;
    if (user && rank[current] > rank[p.id]) return <Link to="/settings" className="btn">Manage plan</Link>;
    if (off) return <button className="btn" disabled>Not available</button>;
    if (user) return <Link to={`/checkout/${p.id}`} className="btn primary">{current === 'free' ? `Get ${p.name}` : `Switch to ${p.name}`}</Link>;
    return <Link to="/login" state={{ from: `/checkout/${p.id}` }} className="btn primary">Sign in to get {p.name}</Link>;
  };

  return (
    <>
      <SiteNav />
      <main className="section">
        <h2>Pricing</h2>
        <p className="sub">Every plan has every feature. The plans differ in how many people can join one room.</p>
        {params.get('canceled') && <div className="alert info" role="status" style={{ marginBottom: '1rem' }}>Checkout was cancelled. Nothing was charged.</div>}
        <div style={{ marginBottom: '1.4rem' }}><ModeNote mode={info && info.mode} test={info && info.test} /></div>
        <div className="plans">
          {PLANS.map((p) => (
            <div key={p.id} className={p.featured ? 'plan featured' : 'plan'}>
              <h3>{p.name}</h3>
              <div className="price">{p.price}<small> / month</small></div>
              <p className="muted">{p.note}</p>
              <ul><li><strong>Rooms of up to {p.room} people</strong></li>{p.id !== 'free' && <li>Everything in {p.id === 'pro' ? 'Free' : 'Pro'}</li>}</ul>
              {cta(p)}
            </div>
          ))}
        </div>
        <h3 style={{ marginTop: '2.4rem' }}>Included in every plan</h3>
        <ul className="every">{EVERY.map((i) => <li key={i}>{i}</li>)}</ul>
        {!user && <p className="muted small" style={{ marginTop: '1.4rem' }}>New here? <Link to="/signup" style={{ color: 'var(--accent)' }}>Create an account</Link>, then pick a plan any time from Settings.</p>}
      </main>
      <SiteFooter />
    </>
  );
}
