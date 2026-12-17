import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

// Used for both /login and /signup.
export default function Login({ mode = 'login' }) {
  const { login, register } = useAuth();
  const nav = useNavigate();
  const back = (useLocation().state || {}).from; // where the visitor was heading before sign-in
  const signup = mode === 'signup';
  const [form, setForm] = useState({ email: '', password: '', displayName: '', role: 'viewer' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      if (signup) { await register(form); nav('/welcome'); } else { await login(form.email, form.password); nav(typeof back === 'string' && back.startsWith('/') ? back : '/dashboard'); }
    } catch (err) { setError(err.message); setBusy(false); }
  }
  const demo = (email) => setForm({ ...form, email, password: 'Password123!' });

  return (
    <div className="auth">
      <aside className="auth-side">
        <Link to="/"><Logo /></Link>
        <div>
          <h2>{signup ? 'Open your first room in two minutes.' : 'Welcome back. Your room is waiting.'}</h2>
          <p style={{ marginTop: '1rem' }}>Synced playback, a co-pilot that knows the scene, and group votes that apply for everyone at once.</p>
        </div>
        <span className="small" style={{ opacity: .7 }}>WatchSpaces</span>
      </aside>
      <main className="auth-main">
        <div className="auth-form">
          <div className="row between" style={{ marginBottom: '1.6rem' }}>
            <h1 style={{ fontSize: '2rem', margin: 0 }}>{signup ? 'Create your account' : 'Sign in'}</h1>
            <ThemeToggle />
          </div>
          <form onSubmit={submit} className="stack">
            {signup && <label>Display name<input value={form.displayName} onChange={set('displayName')} required minLength={2} maxLength={40} autoComplete="name" /></label>}
            <label>Email<input type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></label>
            <label>Password<input type="password" value={form.password} onChange={set('password')} required minLength={8} autoComplete={signup ? 'new-password' : 'current-password'} /></label>
            {error && <div className="alert error" role="alert">{error}</div>}
            <button className="btn primary large" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
          </form>
          <p className="muted" style={{ marginTop: '1.2rem' }}>
            {signup ? <>Already have an account? <Link to="/login" style={{ color: 'var(--accent)' }}>Sign in</Link></> : <>New here? <Link to="/signup" style={{ color: 'var(--accent)' }}>Create an account</Link></>}
          </p>
          {!signup && (
            <div className="demo">
              <span className="muted small">Demo accounts, if your database was seeded (password Password123!):</span>
              <div className="row wrap gap">
                {['host@watchspaces.dev', 'viewer@watchspaces.dev', 'viewer2@watchspaces.dev', 'admin@watchspaces.dev'].map((e) => (
                  <button key={e} type="button" className="btn ghost small" onClick={() => demo(e)}>{e.split('@')[0]}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
