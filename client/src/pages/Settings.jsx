import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, getSession, saveSession } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import { useTheme } from '../theme.jsx';
import { GENRES, LOCALES, savePreferences } from './Onboarding.jsx';
import { applyUser, PLAN_NAME, roomLimit } from '../lib/billing.js';
import { Link } from 'react-router-dom';

function useSaver() {
  const [state, setState] = useState({ busy: false, ok: '', error: '' });
  const run = async (fn, okText) => {
    setState({ busy: true, ok: '', error: '' });
    try { await fn(); setState({ busy: false, ok: okText, error: '' }); } catch (e) { setState({ busy: false, ok: '', error: e.message }); }
  };
  return [state, run];
}
const Notice = ({ s }) => (s.error ? <div className="alert error" role="alert">{s.error}</div> : s.ok ? <div className="alert ok" role="status">{s.ok}</div> : null);

export default function Settings() {
  const { user, logout } = useAuth();
  const { preference, setPreference } = useTheme();
  const nav = useNavigate();
  const [name, setName] = useState(user.displayName);
  const [genres, setGenres] = useState(user.preferences.genreAffinity || []);
  const [locale, setLocale] = useState(user.preferences.subtitleLocale || 'en');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [profile, runProfile] = useSaver();
  const [prefs, runPrefs] = useSaver();
  const [security, runSecurity] = useSaver();
  const [billing, runBilling] = useSaver();
  const [sure, setSure] = useState(false);
  const plan = user.plan || 'free';

  const saveProfile = (e) => { e.preventDefault(); return runProfile(async () => {
    const r = await api('/auth/me/profile', { method: 'PATCH', body: { displayName: name } });
    const s = getSession(); if (s) saveSession({ ...s, user: r.user });
  }, 'Name saved.'); };
  const savePrefs = (e) => { e.preventDefault(); return runPrefs(() => savePreferences({ subtitleLocale: locale, genreAffinity: genres }), 'Preferences saved. Your recommendations will use them.'); };
  const changePassword = (e) => { e.preventDefault(); return runSecurity(async () => {
    const s = await api('/auth/change-password', { method: 'POST', body: pw });
    saveSession(s); setPw({ currentPassword: '', newPassword: '' });
  }, 'Password changed. Other devices have been signed out.'); };
  const toggle = (g) => setGenres((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : cur.length < 10 ? [...cur, g] : cur));

  return (
    <main className="page">
      <div className="page-head"><h1>Settings</h1></div>

      <section className="settings-grid">
        <div><h3>Profile</h3><p>How you appear to people in a room.</p></div>
        <form className="stack" onSubmit={saveProfile}>
          <label>Display name<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={40} /></label>
          <label>Email<input value={user.email} disabled /></label>
          <label>Role<input value={user.role} disabled /></label>
          <Notice s={profile} />
          <div><button className="btn primary" disabled={profile.busy || name.trim() === user.displayName}>Save name</button></div>
        </form>
      </section>

      <section className="settings-grid" id="plan">
        <div><h3>Plan and billing</h3><p>The plan sets how many people can join a room you host.</p></div>
        <div className="stack">
          <div className="plan-now"><span className="pill">{PLAN_NAME[plan]}</span><span>Rooms of up to <strong>{roomLimit(user)}</strong> people{user.role === 'admin' ? ' (admin)' : ''}</span></div>
          <Notice s={billing} />
          <div className="row gap wrap">
            <Link to="/pricing" className="btn primary">{plan === 'free' ? 'See plans' : 'Change plan'}</Link>
            {plan !== 'free' && !sure && <button type="button" className="btn ghost" onClick={() => setSure(true)}>Cancel plan</button>}
            {plan !== 'free' && sure && (
              <>
                <button type="button" className="btn ghost" disabled={billing.busy} onClick={() => runBilling(async () => { const r = await api('/billing/cancel', { method: 'POST' }); applyUser(r.user); setSure(false); }, 'Plan cancelled. You are on Free now.')}>Yes, cancel and go to Free</button>
                <button type="button" className="btn ghost" onClick={() => setSure(false)}>Keep my plan</button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="settings-grid">
        <div><h3>Viewing</h3><p>Caption language and the genres that shape your recommendations.</p></div>
        <form className="stack" onSubmit={savePrefs}>
          <label>Caption language
            <select value={locale} onChange={(e) => setLocale(e.target.value)}>{LOCALES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
          </label>
          <div className="stack" style={{ gap: '.4rem' }}>
            <span className="muted small" id="genre-label">Favourite genres</span>
            <div className="chips-pick" role="group" aria-labelledby="genre-label">
              {GENRES.map((g) => <button key={g} type="button" aria-pressed={genres.includes(g)} onClick={() => toggle(g)}>{g}</button>)}
            </div>
          </div>
          <Notice s={prefs} />
          <div><button className="btn primary" disabled={prefs.busy}>Save preferences</button></div>
        </form>
      </section>

      <section className="settings-grid">
        <div><h3>Appearance</h3><p>Dark or light, remembered on this device.</p></div>
        <div className="chips-pick" role="group" aria-label="Theme">
          {[['system', 'Match my device'], ['dark', 'Dark'], ['light', 'Light']].map(([v, n]) => <button key={v} type="button" aria-pressed={preference === v} onClick={() => setPreference(v)}>{n}</button>)}
        </div>
      </section>

      <section className="settings-grid">
        <div><h3>Security</h3><p>Changing your password signs out every other device.</p></div>
        <form className="stack" onSubmit={changePassword}>
          <label>Current password<input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required autoComplete="current-password" /></label>
          <label>New password (at least 8 characters)<input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required minLength={8} autoComplete="new-password" /></label>
          <Notice s={security} />
          <div className="row gap wrap">
            <button className="btn primary" disabled={security.busy}>Change password</button>
            <button type="button" className="btn ghost" onClick={async () => { await logout(); nav('/login'); }}>Sign out</button>
          </div>
        </form>
      </section>
    </main>
  );
}
