import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, getSession, saveSession } from '../lib/api.js';
import { useAuth } from '../auth.jsx';

export const GENRES = ['Animation', 'Fantasy', 'Sci-Fi', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Action', 'Romance', 'Family'];
export const LOCALES = [['en', 'English'], ['hi', 'हिन्दी'], ['gu', 'ગુજરાતી'], ['es', 'Español']];

// Saves preferences and keeps the signed-in user in sync, so the app shows the new values straight away.
export async function savePreferences(patch) {
  const r = await api('/auth/me/preferences', { method: 'PATCH', body: patch });
  const s = getSession();
  if (s) saveSession({ ...s, user: r.user });
  return r.user;
}

export default function Onboarding() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [genres, setGenres] = useState(user.preferences.genreAffinity || []);
  const [locale, setLocale] = useState(user.preferences.subtitleLocale || 'en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { document.title = 'Welcome · WatchSpaces'; }, []);

  const toggle = (g) => setGenres((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : cur.length < 10 ? [...cur, g] : cur));

  async function finish(to) {
    setBusy(true); setError('');
    try { await savePreferences({ genreAffinity: genres, subtitleLocale: locale, onboardingDone: true }); nav(to); } catch (e) { setError(e.message); setBusy(false); }
  }

  return (
    <main className="page narrow" style={{ paddingTop: '4rem' }}>
      <div className="progress" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      {step === 0 && (
        <section>
          <h1 style={{ fontSize: '2.2rem' }}>What do you like to watch?</h1>
          <p className="muted">Pick a few genres. Your dashboard uses them to suggest titles from day one.</p>
          <div className="chips-pick" role="group" aria-label="Genres">
            {GENRES.map((g) => <button key={g} type="button" aria-pressed={genres.includes(g)} onClick={() => toggle(g)}>{g}</button>)}
          </div>
          <div className="row between" style={{ marginTop: '2rem' }}>
            <button className="btn ghost" onClick={() => setStep(1)}>Skip</button>
            <button className="btn primary" onClick={() => setStep(1)}>Continue</button>
          </div>
        </section>
      )}
      {step === 1 && (
        <section>
          <h1 style={{ fontSize: '2.2rem' }}>Which caption language do you prefer?</h1>
          <p className="muted">When a film has an alternate wording for a line in your language, you will see it.</p>
          <label>Caption language
            <select value={locale} onChange={(e) => setLocale(e.target.value)}>{LOCALES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
          </label>
          <div className="row between" style={{ marginTop: '2rem' }}>
            <button className="btn ghost" onClick={() => setStep(0)}>Back</button>
            <button className="btn primary" onClick={() => setStep(2)}>Continue</button>
          </div>
        </section>
      )}
      {step === 2 && (
        <section>
          <h1 style={{ fontSize: '2.2rem' }}>You are set, {user.displayName.split(' ')[0]}.</h1>
          <p className="muted">Open a room for friends, or join one with a code.</p>
          {error && <div className="alert error">{error}</div>}
          <div className="stack" style={{ marginTop: '1.4rem' }}>
            <button className="btn primary large" disabled={busy} onClick={() => finish('/browse')}>Pick a film and open a room</button>
            <button className="btn large" disabled={busy} onClick={() => finish('/join')}>Join with an invite code</button>
            <button className="btn ghost" disabled={busy} onClick={() => finish('/dashboard')}>Go to my dashboard</button>
          </div>
          <p className="small muted" style={{ marginTop: '1.2rem' }}>You can change all of this later in <Link to="/settings" style={{ color: 'var(--accent)' }}>Settings</Link>.</p>
        </section>
      )}
    </main>
  );
}
