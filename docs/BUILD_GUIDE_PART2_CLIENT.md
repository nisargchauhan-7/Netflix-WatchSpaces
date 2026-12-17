# Watch Spaces — Build Guide, Part 2: React client

Follow the steps in order. The files import each other, so **don't run the app until Step 10**.
Prerequisite: Part 1 is running (`npm run dev` in `server/`, with the seed done).

## Step 0 — Create the client project

From the project root (next to `server/`):

```bash
mkdir -p client/src/{pages,components,hooks,lib} client/public
cd client
npm init -y
npm i react react-dom react-router-dom socket.io-client
npm i -D vite @vitejs/plugin-react
```

Replace the generated `client/package.json` with this one (note `"type": "module"`):

```json
{
  "name": "watch-spaces-client",
  "version": "1.0.0",
  "description": "",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "keywords": [],
  "author": "",
  "license": "ISC",
  "dependencies": {
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-router-dom": "^7.18.7",
    "socket.io-client": "^4.8.4"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^6.3.1",
    "vite": "^8.4.2"
  },
  "private": true,
  "type": "module"
}
```



---

## Step 1 — Vite config and HTML

The dev server forwards `/api` and `/socket.io` to the backend on port 4000, so the browser only talks to one address.

#### 📄 `client/vite.config.js`

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server proxies API and WebSocket traffic to the backend, so the browser only talks to one origin.
const API = process.env.VITE_API_TARGET || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': API,
      '/health': API,
      '/socket.io': { target: API, ws: true },
    },
  },
});
```

#### 📄 `client/index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Watch Spaces</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```


---

## Step 2 — API helper, auth context and app shell

`api.js` stores the session, adds the token to requests and refreshes it once if it expires. `auth.jsx` provides the signed-in user and refreshes the token before it expires.

#### 📄 `client/src/lib/api.js`

```js
// Tiny fetch wrapper. Keeps the session in localStorage and refreshes the access token when needed.
const BASE = '/api/v1';
const KEY = 'watchspaces.session';

export function getSession() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; }
}
export function saveSession(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode: ignore */ }
  window.dispatchEvent(new Event('session-changed'));
}
export function clearSession() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event('session-changed'));
}

let refreshing = null;
export async function refreshSession() {
  const s = getSession();
  if (!s || !s.refreshToken) throw new Error('Not signed in');
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: s.refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) { clearSession(); throw new Error('Session expired, please sign in again'); }
        const next = await res.json();
        saveSession(next);
        return next;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const run = async (token) => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    return { res, data };
  };

  let session = getSession();
  let { res, data } = await run(session && session.accessToken);
  if (res.status === 401 && auth && session && session.refreshToken) {
    session = await refreshSession(); // one retry with a fresh token
    ({ res, data } = await run(session.accessToken));
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data;
}
```

#### 📄 `client/src/lib/format.js`

```js
export function formatTime(seconds) {
  const t = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(seconds) {
  const m = Math.round((seconds || 0) / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export const GENRE_COLORS = {
  Animation: '#ff8a5b', Fantasy: '#b583ff', 'Sci-Fi': '#4cc9f0', Comedy: '#ffd166', Drama: '#ef476f',
  Thriller: '#8d99ae', Documentary: '#06d6a0', Action: '#f94144', Romance: '#ff6fb5', Family: '#90be6d',
};

// Posters are generated from the title's first genre, so no image files are needed.
export function posterGradient(title) {
  const c1 = GENRE_COLORS[(title.genres || [])[0]] || '#e5484d';
  const c2 = GENRE_COLORS[(title.genres || [])[1]] || '#1b1b26';
  return `linear-gradient(140deg, ${c1} 0%, ${c2} 100%)`;
}
```

#### 📄 `client/src/auth.jsx`

```jsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearSession, getSession, refreshSession, saveSession } from './lib/api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(getSession());

  useEffect(() => {
    const sync = () => setSession(getSession());
    window.addEventListener('session-changed', sync);
    return () => window.removeEventListener('session-changed', sync);
  }, []);

  // Refresh the access token a minute before it expires so sockets and requests never see an expired token.
  useEffect(() => {
    if (!session) return undefined;
    const ttl = Math.max(30, (session.expiresIn || 900) - 60) * 1000;
    const id = setInterval(() => { refreshSession().catch(() => {}); }, ttl);
    return () => clearInterval(id);
  }, [session && session.refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (email, password) => {
    const s = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    saveSession(s);
  }, []);
  const register = useCallback(async (form) => {
    const s = await api('/auth/register', { method: 'POST', body: form, auth: false });
    saveSession(s);
  }, []);
  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch (e) { /* already signed out */ }
    clearSession();
  }, []);

  const value = useMemo(() => ({ user: session && session.user, session, login, register, logout }), [session, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const canHost = (user) => user && (user.role === 'host' || user.role === 'admin');
```

#### 📄 `client/src/main.jsx`

```jsx
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { AuthProvider } from './auth.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ErrorBoundary>
    </BrowserRouter>
  </React.StrictMode>,
);
```

#### 📄 `client/src/App.jsx`

```jsx
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Navbar from './components/Navbar.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Catalog from './pages/Catalog.jsx';
import JoinPage from './pages/JoinPage.jsx';
import Room from './pages/Room.jsx';
import Admin from './pages/Admin.jsx';

function Protected({ children, role }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (role === 'admin' && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  return (
    <>
      {user && <Navbar />}
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/" element={<Protected><Dashboard /></Protected>} />
        <Route path="/browse" element={<Protected><Catalog /></Protected>} />
        <Route path="/join" element={<Protected><JoinPage /></Protected>} />
        <Route path="/join/:code" element={<Protected><JoinPage /></Protected>} />
        <Route path="/room/:id" element={<Protected><Room /></Protected>} />
        <Route path="/admin" element={<Protected role="admin"><Admin /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
```

#### 📄 `client/src/components/Navbar.jsx`

```jsx
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (
    <header className="navbar">
      <NavLink to="/" className="brand">Watch<span>Spaces</span></NavLink>
      <nav>
        <NavLink to="/" end>Dashboard</NavLink>
        <NavLink to="/browse">Browse</NavLink>
        <NavLink to="/join">Join a room</NavLink>
        {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
      </nav>
      <div className="nav-user">
        <span className="pill">{user.role}</span>
        <span>{user.displayName}</span>
        <button className="btn ghost small" onClick={async () => { await logout(); nav('/login'); }}>Sign out</button>
      </div>
    </header>
  );
}
```


---

## Step 3 — Login and register page



#### 📄 `client/src/pages/Login.jsx`

```jsx
import { useState } from 'react';
import { useAuth } from '../auth.jsx';

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ email: '', password: '', displayName: '', role: 'viewer' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register(form);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const demo = (email) => setForm({ ...form, email, password: 'Password123!' });

  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1 className="brand big">Watch<span>Spaces</span></h1>
        <p className="muted">Watch together, perfectly in sync, with an AI co-pilot that knows the scene.</p>
        <div className="tabs">
          <button className={mode === 'login' ? 'tab active' : 'tab'} onClick={() => setMode('login')}>Sign in</button>
          <button className={mode === 'register' ? 'tab active' : 'tab'} onClick={() => setMode('register')}>Create account</button>
        </div>
        <form onSubmit={submit} className="stack">
          {mode === 'register' && (
            <label>Display name<input value={form.displayName} onChange={set('displayName')} required minLength={2} maxLength={40} /></label>
          )}
          <label>Email<input type="email" value={form.email} onChange={set('email')} required /></label>
          <label>Password<input type="password" value={form.password} onChange={set('password')} required minLength={8} /></label>
          {mode === 'register' && (
            <label>I want to
              <select value={form.role} onChange={set('role')}>
                <option value="viewer">Join rooms as a viewer</option>
                <option value="host">Host rooms (and join)</option>
              </select>
            </label>
          )}
          {error && <div className="alert error" role="alert">{error}</div>}
          <button className="btn primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </form>
        {mode === 'login' && (
          <div className="demo">
            <span className="muted small">Demo accounts (password Password123!):</span>
            <div className="row wrap">
              {['host@watchspaces.dev', 'viewer@watchspaces.dev', 'viewer2@watchspaces.dev', 'admin@watchspaces.dev'].map((e) => (
                <button key={e} type="button" className="btn ghost small" onClick={() => demo(e)}>{e.split('@')[0]}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
```


---

## Step 4 — Dashboard

Quick rejoin, recommendation rail (rate a title and it updates), history, past-session analytics.

#### 📄 `client/src/components/TitleCard.jsx`

```jsx
import { formatDuration, posterGradient } from '../lib/format.js';

export default function TitleCard({ title, subtitle, children }) {
  return (
    <article className="title-card">
      <div className="poster" style={{ background: posterGradient(title) }}>
        <span className="poster-name">{title.name}</span>
        {title.hasTimeline && <span className="badge">AI + Watch Space</span>}
      </div>
      <div className="title-meta">
        <strong>{title.name}</strong>
        <span className="muted small">{(title.genres || []).join(' · ')}{title.year ? ` · ${title.year}` : ''} · {formatDuration(title.durationSeconds)}</span>
        {subtitle && <span className="why small">{subtitle}</span>}
        {children}
      </div>
    </article>
  );
}
```

#### 📄 `client/src/components/Stars.jsx`

```jsx
export default function Stars({ value = 0, onRate }) {
  return (
    <span className="stars" aria-label={`Rating ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={n <= value ? 'star on' : 'star'} onClick={() => onRate && onRate(n)} aria-label={`Rate ${n}`}>★</button>
      ))}
    </span>
  );
}
```

#### 📄 `client/src/pages/Dashboard.jsx`

```jsx
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatTime } from '../lib/format.js';
import TitleCard from '../components/TitleCard.jsx';
import Stars from '../components/Stars.jsx';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/dashboard').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function rate(titleId, rating) {
    await api('/interactions', { method: 'POST', body: { titleId, rating } });
    load(); // the recommendation rail refreshes from the new interaction data
  }

  if (error) return <main className="page"><div className="alert error">{error}</div></main>;
  if (!data) return <main className="page"><p className="muted">Loading your dashboard…</p></main>;

  const watchable = data.quickRejoin.length > 0;
  return (
    <main className="page">
      {watchable && (
        <section>
          <h2>Quick rejoin</h2>
          <div className="row wrap gap">
            {data.quickRejoin.map((w) => (
              <Link key={w.id} to={`/room/${w.id}`} className="card rejoin">
                <strong>{w.name}</strong>
                <span className="muted small">{w.titleName} · {w.live ? 'live now' : 'waiting'}{w.isHost ? ' · you host' : ''}</span>
                {w.inviteCode && <span className="code">{w.inviteCode}</span>}
                <span className="btn primary small">Rejoin</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {data.upcoming.length > 0 && (
        <section>
          <h2>Your rooms (not started)</h2>
          <div className="row wrap gap">
            {data.upcoming.map((w) => (
              <Link key={w.id} to={`/room/${w.id}`} className="card rejoin">
                <strong>{w.name}</strong>
                <span className="muted small">{w.titleName}</span>
                {w.inviteCode && <span className="code">{w.inviteCode}</span>}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2>Recommended for you</h2>
        {data.recommendations.length === 0 && <p className="muted">Rate a few titles to get recommendations.</p>}
        <div className="rail">
          {data.recommendations.map((r) => (
            <TitleCard key={r.title.id} title={r.title} subtitle={r.why}>
              <Stars onRate={(n) => rate(r.title.id, n)} />
            </TitleCard>
          ))}
        </div>
      </section>

      <section>
        <h2>Recently watched</h2>
        {data.recentlyWatched.length === 0 && <p className="muted">Nothing yet. Join a watch space to get started.</p>}
        <div className="rail">
          {data.recentlyWatched.map((r) => (r.title ? (
            <TitleCard key={r.title.id} title={r.title} subtitle={r.completed ? 'Completed' : `Watched ${formatTime(r.watchedSeconds)}`}>
              <Stars value={r.rating || 0} onRate={(n) => rate(r.title.id, n)} />
            </TitleCard>
          ) : null))}
        </div>
      </section>

      <section>
        <h2>Past watch spaces</h2>
        {data.pastSessions.length === 0 && <p className="muted">Finished sessions and their analytics will appear here.</p>}
        <div className="table-wrap">
          {data.pastSessions.length > 0 && (
            <table>
              <thead><tr><th>Room</th><th>Title</th><th>Duration</th><th>Peak people</th><th>AI questions</th><th>Trivia cards</th><th>Chat messages</th></tr></thead>
              <tbody>
                {data.pastSessions.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td><td>{s.titleName}</td>
                    <td>{s.stats ? formatTime(s.stats.durationSeconds) : '–'}</td>
                    <td>{s.stats ? s.stats.peakConcurrent : '–'}</td>
                    <td>{s.stats ? s.stats.aiQuestions : '–'}</td>
                    <td>{s.stats ? s.stats.triviaCards : '–'}</td>
                    <td>{s.stats ? s.stats.chatMessages : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </main>
  );
}
```


---

## Step 5 — Browse, create room, join by code



#### 📄 `client/src/pages/Catalog.jsx`

```jsx
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { canHost, useAuth } from '../auth.jsx';
import TitleCard from '../components/TitleCard.jsx';

function CreateRoomModal({ title, onClose }) {
  const nav = useNavigate();
  const [form, setForm] = useState({ name: `${title.name} watch party`, privacy: 'invite', maxParticipants: 25, aiVerbosity: 'normal', votingEnabled: true, triviaEnabled: true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm({ ...form, [k]: v });

  async function create(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const ws = await api('/watch-spaces', { method: 'POST', body: { ...form, titleId: title.id, maxParticipants: Number(form.maxParticipants) } });
      try { sessionStorage.setItem(`invite:${ws.watchSpaceId}`, ws.inviteCode); } catch (err) { /* ignore */ }
      nav(`/room/${ws.watchSpaceId}`);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal stack" onClick={(e) => e.stopPropagation()} onSubmit={create}>
        <h3>Create a Watch Space</h3>
        <p className="muted small">{title.name}</p>
        <label>Room name<input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={80} /></label>
        <label>Privacy
          <select value={form.privacy} onChange={(e) => set('privacy', e.target.value)}>
            <option value="invite">Invite only (code required)</option>
            <option value="public">Public link (any signed-in user)</option>
          </select>
        </label>
        <label>Max participants (2–50)<input type="number" min={2} max={50} value={form.maxParticipants} onChange={(e) => set('maxParticipants', e.target.value)} /></label>
        <label>AI co-pilot verbosity
          <select value={form.aiVerbosity} onChange={(e) => set('aiVerbosity', e.target.value)}>
            <option value="minimal">Minimal (only important cards)</option>
            <option value="normal">Normal</option>
            <option value="chatty">Chatty (scenes and glossary too)</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={form.votingEnabled} onChange={(e) => set('votingEnabled', e.target.checked)} /> Allow group voting on variations</label>
        <label className="check"><input type="checkbox" checked={form.triviaEnabled} onChange={(e) => set('triviaEnabled', e.target.checked)} /> Show trivia cards automatically</label>
        {error && <div className="alert error">{error}</div>}
        <div className="row gap">
          <button className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create room'}</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

export default function Catalog() {
  const { user } = useAuth();
  const [titles, setTitles] = useState([]);
  const [genre, setGenre] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(null);

  useEffect(() => {
    api(`/titles${genre ? `?genre=${encodeURIComponent(genre)}` : ''}`).then((r) => setTitles(r.titles)).catch((e) => setError(e.message));
  }, [genre]);

  const genres = ['Animation', 'Fantasy', 'Sci-Fi', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Action', 'Romance', 'Family'];
  const playable = titles.filter((t) => t.hasTimeline);
  const catalogue = titles.filter((t) => !t.hasTimeline);

  return (
    <main className="page">
      <div className="row between wrap">
        <h2>Watch together</h2>
        <select value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filter by genre">
          <option value="">All genres</option>
          {genres.map((g) => <option key={g}>{g}</option>)}
        </select>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="rail wrap">
        {playable.map((t) => (
          <TitleCard key={t.id} title={t}>
            {canHost(user)
              ? <button className="btn primary small" onClick={() => setCreating(t)}>Create Watch Space</button>
              : <span className="muted small">Ask a host for an invite code</span>}
          </TitleCard>
        ))}
        {playable.length === 0 && !error && <p className="muted">No playable titles for this filter.</p>}
      </div>
      <h2>More in the catalogue</h2>
      <p className="muted small">These entries power the recommendations; they have no video attached.</p>
      <div className="rail wrap">{catalogue.map((t) => <TitleCard key={t.id} title={t} />)}</div>
      {creating && <CreateRoomModal title={creating} onClose={() => setCreating(null)} />}
    </main>
  );
}
```

#### 📄 `client/src/pages/JoinPage.jsx`

```jsx
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';

export default function JoinPage() {
  const { code: codeParam } = useParams();
  const nav = useNavigate();
  const [code, setCode] = useState(codeParam || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function join(value) {
    setBusy(true); setError('');
    try {
      const r = await api('/watch-spaces/join', { method: 'POST', body: { inviteCode: value } });
      try { sessionStorage.setItem(`invite:${r.watchSpaceId}`, r.inviteCode); } catch (e) { /* ignore */ }
      nav(`/room/${r.watchSpaceId}`);
    } catch (e) { setError(e.message); setBusy(false); }
  }

  useEffect(() => { if (codeParam) join(codeParam); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="page narrow">
      <h2>Join a Watch Space</h2>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); join(code.trim()); }}>
        <label>Invite code<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="NX-4Q7K" maxLength={10} autoFocus /></label>
        {error && <div className="alert error">{error}</div>}
        <button className="btn primary" disabled={busy || !code.trim()}>{busy ? 'Joining…' : 'Join room'}</button>
      </form>
    </main>
  );
}
```


---

## Step 6 — The room hook

One hook owns the socket: joining, clock sync, and state for every server event. Read the comments; this is the heart of the client.

#### 📄 `client/src/hooks/useRoom.js`

```js
import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSession, refreshSession } from '../lib/api.js';

// Everything the room page needs from the real-time gateway lives in this hook:
// connection + join (re)handshake, clock sync, and one piece of state per server event.
export function useRoom(watchSpaceId) {
  const [socket, setSocket] = useState(null);
  const [status, setStatus] = useState('connecting'); // connecting | joined | reconnecting | error | removed | ended
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [hostId, setHostId] = useState(null);
  const [locked, setLocked] = useState(false);
  const [hostDisconnected, setHostDisconnected] = useState(false);
  const [myMuted, setMyMuted] = useState(false);
  const [messages, setMessages] = useState([]);
  const [aiFeed, setAiFeed] = useState([]);
  const [typing, setTyping] = useState({});
  const [reactions, setReactions] = useState([]);
  const [vote, setVote] = useState(null);
  const [offer, setOffer] = useState(null);
  const [applied, setApplied] = useState({});
  const [ended, setEnded] = useState(null);
  const [quality, setQuality] = useState({ rtt: null });

  const offsetRef = useRef(0); // serverTime ≈ Date.now() + offset
  const rttRef = useRef(null);
  const sockRef = useRef(null);
  const myId = getSession() && getSession().user.id;

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  const send = useCallback((event, data) => new Promise((resolve) => {
    const s = sockRef.current;
    if (!s || !s.connected) { resolve({ ok: false, error: 'Not connected' }); return; }
    s.emit(event, data || {}, (ack) => resolve(ack || { ok: true }));
  }), []);

  useEffect(() => {
    const invite = (() => { try { return sessionStorage.getItem(`invite:${watchSpaceId}`) || undefined; } catch (e) { return undefined; } })();
    // auth is a function so every (re)connect uses the freshest access token
    const sock = io({ transports: ['websocket'], auth: (cb) => cb({ token: getSession() && getSession().accessToken }) });
    sockRef.current = sock;
    setSocket(sock);
    let alive = true;
    const timers = new Set();
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

    // --- clock sync (NTP-style, keeps the lowest-RTT sample) ---
    let best = null;
    const ping = () => {
      if (!sock.connected) return;
      const t0 = Date.now();
      sock.emit('room.sync.ping', { clientSentAt: t0 }, (r) => {
        const t3 = Date.now();
        const rtt = t3 - t0 - (r.serverSentAt - r.serverReceivedAt);
        const offset = r.serverReceivedAt - (t0 + rtt / 2);
        if (!best || rtt <= best.rtt * 1.5 || t3 - best.at > 30000) best = { rtt, offset, at: t3 };
        offsetRef.current = best.offset; rttRef.current = Math.max(0, rtt);
        setQuality({ rtt: Math.round(Math.max(0, rtt)) });
      });
    };

    const join = () => {
      ping();
      sock.emit('room.join', { watchSpaceId, inviteCode: invite }, (ack) => {
        if (!alive) return;
        if (!ack || !ack.ok) { setStatus('error'); setError((ack && ack.error) || 'Could not join'); return; }
        offsetRef.current = ack.serverNow - Date.now(); // coarse clock estimate until the ping samples arrive
        setSnapshot(ack); setStatus('joined'); setError('');
        setParticipants(ack.participants); setHostId(ack.room.hostId); setLocked(ack.room.locked);
        setHostDisconnected(ack.room.hostDisconnected); setApplied(ack.applied || {}); setMyMuted(ack.you.muted);
        setMessages(ack.messages.filter((m) => m.type !== 'ai_answer'));
        setAiFeed([
          ...ack.pinned.map((p, i) => ({ id: `pin${i}`, kind: 'pinned', ...p })),
          ...ack.messages.filter((m) => m.type === 'ai_answer').map((m) => ({ id: `a${m.seq}`, kind: 'answer', question: m.meta && m.meta.question, answer: m.body, sourceEvents: (m.meta && m.meta.sourceEvents) || [], grounded: (m.meta && m.meta.sourceEvents || []).length > 0 })),
        ]);
        setVote(ack.vote ? { ...ack.vote, counts: {}, myVote: null } : null);
      });
    };

    const on = (event, fn) => sock.on(event, (m) => alive && fn(m.payload, m));
    sock.on('connect', join);
    sock.on('disconnect', () => alive && setStatus((s) => (s === 'joined' ? 'reconnecting' : s)));
    sock.on('connect_error', async (e) => {
      if (e.message === 'token_expired') { try { await refreshSession(); later(() => sock.connect(), 200); } catch (err) { setStatus('error'); setError('Session expired, please sign in again'); } }
      else { setStatus('error'); setError('Could not connect to the room'); }
    });
    sock.on('auth.expired', async () => { try { const s = await refreshSession(); sock.emit('auth.refresh', { token: s.accessToken }); } catch (e) { /* signed out */ } });
    const onSession = () => { const s = getSession(); if (s && sock.connected) sock.emit('auth.refresh', { token: s.accessToken }); };
    window.addEventListener('session-changed', onSession);

    on('room.presence.update', (p) => setParticipants(p.participants));
    on('room.chat.message', (m) => setMessages((prev) => (prev.some((x) => x.seq === m.seq) ? prev : [...prev, m].slice(-200))));
    on('room.ai.trivia', (c) => setAiFeed((prev) => [...prev, { id: `t${c.eventId}${Date.now()}`, kind: 'trivia', ...c }].slice(-100)));
    on('room.ai.pinned', (c) => setAiFeed((prev) => [...prev, { id: `p${c.eventId}${Date.now()}`, kind: 'pinned', ...c }]));
    on('room.ai.answer', (a) => setAiFeed((prev) => [...prev, { id: `a${a.questionId}`, kind: 'answer', question: a.question, askedBy: a.displayName, answer: a.answer, sourceEvents: a.sourceEvents, sources: a.sources, grounded: a.grounded }].slice(-100)));
    on('room.chat.typing', (p) => {
      setTyping((t) => ({ ...t, [p.userId]: { name: p.displayName, until: Date.now() + 3000 } }));
      later(() => setTyping((t) => { const n = { ...t }; Object.keys(n).forEach((k) => { if (n[k].until <= Date.now()) delete n[k]; }); return n; }), 3100);
    });
    on('room.reaction', (r) => {
      const id = `${Date.now()}${Math.random()}`;
      setReactions((prev) => [...prev, { id, emoji: r.emoji, name: r.displayName }].slice(-12));
      later(() => setReactions((prev) => prev.filter((x) => x.id !== id)), 3200);
    });
    on('room.variation.voteOpen', (v) => setVote({ variationId: v.variationId, options: v.options, closesAt: v.closesAt, counts: {}, myVote: null }));
    on('room.variation.voteUpdate', (v) => setVote((cur) => (cur && cur.variationId === v.variationId ? { ...cur, counts: v.counts } : cur)));
    on('room.variation.applied', (v) => { setApplied((a) => ({ ...a, [v.variationId]: v.winningOptionId })); setVote(null); setOffer((o) => (o && o.variationId === v.variationId ? null : o)); });
    on('room.variation.offer', (o) => setOffer(o));
    on('room.host.disconnected', (p) => { setHostDisconnected(true); setParticipants(p.participants); });
    on('room.host.reconnected', () => setHostDisconnected(false));
    on('room.host.changed', (p) => { setHostId(p.hostId); setHostDisconnected(false); setParticipants(p.participants); });
    on('room.mod.locked', (p) => setLocked(p.locked));
    on('room.mod.muted', (p) => { setParticipants(p.participants); if (p.userId === myId) setMyMuted(p.muted); });
    on('room.removed', () => { setStatus('removed'); sock.disconnect(); });
    on('room.ended', (p) => { setEnded(p.stats); setStatus('ended'); });

    const pingTimer = setInterval(ping, 5000);
    return () => {
      alive = false; clearInterval(pingTimer); timers.forEach(clearTimeout);
      window.removeEventListener('session-changed', onSession);
      sock.emit('room.leave'); sock.disconnect();
    };
  }, [watchSpaceId, myId]);

  return {
    socket, status, error, snapshot, participants, hostId, locked, hostDisconnected, myMuted, messages, aiFeed, typing, reactions,
    vote, setVote, offer, setOffer, applied, ended, quality, send, serverNow, rttRef,
    isHost: Boolean(myId) && hostId === myId, myId,
  };
}
```


---

## Step 7 — The synchronized player

The host's play/pause/seek go to the server; everyone else mirrors the server state and reports their position every 2 seconds so the server can nudge them back. Also draws the captions (locale alternates and applied votes).

#### 📄 `client/src/components/SyncPlayer.jsx`

```jsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';

// Video player kept in sync with the room.
//  - Host: normal controls; play/pause/seek are sent to the server (the source of truth).
//  - Everyone else: no controls; mirrors the server state and reports its position every 2s so the
//    server can nudge it back (gentle playback-rate change for small drift, a seek for big drift).
export default function SyncPlayer({ room, title, timeline, locale }) {
  const { socket, isHost, snapshot, send, serverNow, rttRef, hostDisconnected, applied, reactions, myId } = room;
  const videoRef = useRef(null);
  const suppressUntil = useRef(0); // ignore the video events caused by our own programmatic changes
  const lastState = useRef(null);
  const seekPending = useRef(false);
  const bufferPending = useRef(false);
  const rateTimer = useRef(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [muted, setMuted] = useState(true);
  const [caption, setCaption] = useState('');
  const [sync, setSync] = useState({ drift: 0, action: 'none' });
  const [clock, setClock] = useState(0);

  const apply = useCallback((s) => {
    const v = videoRef.current;
    lastState.current = s;
    if (!v || v.readyState < 1) return; // re-applied on loadedmetadata
    const elapsed = s.status === 'playing' ? (serverNow() - s.serverTime) / 1000 : 0;
    const target = s.positionSeconds + elapsed;
    suppressUntil.current = Date.now() + 900;
    if (Math.abs(v.currentTime - target) > 0.3) v.currentTime = target;
    if (s.status === 'playing') v.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
    else v.pause();
  }, [serverNow]);

  // initial state on join / reconnect
  useEffect(() => { if (snapshot) apply(snapshot.state); }, [snapshot, apply]);

  // live playback updates from the host
  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = (m) => {
      const p = m.payload;
      if (isHost && p.issuedBy === myId) return; // our own action echoed back
      apply({ status: p.status, positionSeconds: p.positionSeconds, serverTime: p.serverTime });
    };
    socket.on('room.playback.update', onUpdate);
    return () => socket.off('room.playback.update', onUpdate);
  }, [socket, apply, isHost, myId]);

  // drift reports (participants only)
  useEffect(() => {
    if (isHost) return undefined;
    const report = async () => {
      const v = videoRef.current;
      if (!v || v.readyState < 2 || hostDisconnected) return;
      const c = await send('room.sync.report', { position: v.currentTime, rtt: rttRef.current });
      if (!c || !c.ok) return;
      setSync({ drift: c.drift || 0, action: c.action });
      if (c.action === 'rate') {
        v.playbackRate = c.rate;
        clearTimeout(rateTimer.current);
        rateTimer.current = setTimeout(() => { v.playbackRate = 1; }, c.durationMs);
      } else if (c.action === 'seek') {
        suppressUntil.current = Date.now() + 900;
        v.currentTime = c.targetPosition;
      }
    };
    const first = setTimeout(report, 800);
    const id = setInterval(report, 2000);
    return () => { clearTimeout(first); clearInterval(id); clearTimeout(rateTimer.current); };
  }, [isHost, send, rttRef, hostDisconnected]);

  // captions: authored subtitle lines (per-locale alternates) and the winner of any applied variation
  useEffect(() => {
    const id = setInterval(() => {
      const v = videoRef.current; if (!v) return;
      const t = v.currentTime; setClock(t);
      const vp = timeline.find((e) => e.type === 'variationPoint' && applied[e.variationId] && t >= e.ts && t <= e.endTs);
      if (vp) { const o = vp.options.find((x) => x.id === applied[vp.variationId]); setCaption(o ? (o.text || o.label) : ''); return; }
      const sub = timeline.find((e) => e.type === 'subtitle' && t >= e.ts && t <= e.endTs);
      setCaption(sub ? ((sub.alternates && sub.alternates[locale]) || sub.text) : '');
    }, 250);
    return () => clearInterval(id);
  }, [timeline, applied, locale]);

  useEffect(() => { if (videoRef.current) videoRef.current.muted = muted; }, [muted]);

  // host -> server
  const hostEmit = (state) => {
    const v = videoRef.current;
    if (!isHost || !v || Date.now() < suppressUntil.current || hostDisconnected) return;
    send('room.playback.update', { state, positionSeconds: v.currentTime });
  };

  return (
    <div className="player">
      <div className="video-wrap">
        <video
          ref={videoRef}
          src={title.videoAssetUrl}
          controls={isHost}
          muted
          playsInline
          preload="auto"
          data-testid="video"
          onLoadedMetadata={() => lastState.current && apply(lastState.current)}
          onPlay={() => hostEmit('play')}
          onPause={() => { const v = videoRef.current; if (v && !v.ended && !v.seeking) hostEmit('pause'); }}
          onSeeking={() => { if (isHost && Date.now() >= suppressUntil.current) { seekPending.current = true; hostEmit('seek'); } }}
          onSeeked={() => { if (seekPending.current) { seekPending.current = false; send('room.playback.update', { state: 'seekDone', positionSeconds: videoRef.current.currentTime }); } }}
          onWaiting={() => { if (isHost) { bufferPending.current = true; hostEmit('bufferStart'); } }}
          onPlaying={() => { if (isHost && bufferPending.current) { bufferPending.current = false; send('room.playback.update', { state: 'bufferEnd', positionSeconds: videoRef.current.currentTime }); } }}
        />
        {caption && <div className="caption" data-testid="caption">{caption}</div>}
        {hostDisconnected && <div className="overlay">Host disconnected. Playback is paused until they return or a new host is chosen.</div>}
        {needsTap && !hostDisconnected && (
          <button className="overlay tap" onClick={() => { setNeedsTap(false); if (lastState.current) apply(lastState.current); }}>Tap to start synced playback</button>
        )}
        <div className="reactions-float" aria-hidden="true">{reactions.map((r) => <span key={r.id} className="float-emoji">{r.emoji}</span>)}</div>
      </div>
      <div className="player-bar">
        <span className="pill">{isHost ? 'You control playback' : 'Host controls playback'}</span>
        <span className="muted small mono">{formatTime(clock)} / {formatTime(title.durationSeconds)}</span>
        {!isHost && <span className="muted small mono" data-testid="drift">drift {Math.round(sync.drift * 1000)} ms{sync.action !== 'none' ? ` · ${sync.action}` : ''}</span>}
        <button className="btn ghost small" onClick={() => setMuted((m) => !m)}>{muted ? '🔇 Unmute' : '🔊 Mute'}</button>
      </div>
    </div>
  );
}
```


---

## Step 8 — Chat, AI co-pilot, people, voting, and the room page



#### 📄 `client/src/components/ChatPanel.jsx`

```jsx
import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';

const EMOJIS = ['👍', '❤️', '😂', '😮', '👏', '🔥', '😢'];

export default function ChatPanel({ room }) {
  const { messages, typing, send, socket, myId, myMuted } = room;
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const lastTyping = useRef(0);

  useEffect(() => { endRef.current && endRef.current.scrollIntoView({ block: 'end' }); }, [messages.length]);

  async function submit(e) {
    e.preventDefault();
    const body = text.trim(); if (!body) return;
    setText(''); setError('');
    const ack = await send('room.chat.message', { body });
    if (!ack.ok) setError(ack.error);
  }
  const onChange = (e) => {
    setText(e.target.value);
    if (socket && Date.now() - lastTyping.current > 1500) { lastTyping.current = Date.now(); socket.emit('room.chat.typing'); }
  };
  const typers = Object.entries(typing).filter(([id]) => id !== myId).map(([, v]) => v.name);

  return (
    <div className="panel-body">
      <div className="messages" data-testid="chat-messages">
        {messages.length === 0 && <p className="muted small">No messages yet. Say hello!</p>}
        {messages.map((m) => (
          <div key={m.seq} className={m.userId === myId ? 'msg mine' : 'msg'}>
            <div className="msg-head"><strong>{m.displayName}</strong><span className="muted small mono">{formatTime(m.tsSeconds)}</span></div>
            <div className="msg-body">{m.body}</div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div className="typing small muted">{typers.length ? `${typers.join(', ')} ${typers.length > 1 ? 'are' : 'is'} typing…` : ' '}</div>
      <div className="emoji-bar">{EMOJIS.map((e) => <button key={e} className="emoji" onClick={() => send('room.reaction', { emoji: e })} aria-label={`React ${e}`}>{e}</button>)}</div>
      {error && <div className="alert error small">{error}</div>}
      <form className="row gap" onSubmit={submit}>
        <input value={text} onChange={onChange} maxLength={500} placeholder={myMuted ? 'You are muted by the host' : 'Message the room…'} disabled={myMuted} aria-label="Chat message" />
        <button className="btn primary" disabled={myMuted || !text.trim()}>Send</button>
      </form>
    </div>
  );
}
```

#### 📄 `client/src/components/AiPanel.jsx`

```jsx
import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';

const SUGGESTIONS = ['Who is this character?', 'What happened so far?', 'Tell me a fun fact'];

export default function AiPanel({ room, eventMap }) {
  const { aiFeed, send, isHost } = room;
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);
  useEffect(() => { endRef.current && endRef.current.scrollIntoView({ block: 'end' }); }, [aiFeed.length]);

  async function ask(question) {
    if (!question.trim()) return;
    setBusy(true); setError(''); setQ('');
    const ack = await send('room.ai.ask', { question });
    if (!ack.ok) setError(ack.error);
    setBusy(false);
  }
  const label = (id) => { const e = eventMap[id]; return e ? `${e.name || e.term || e.type} · ${formatTime(e.ts)}` : id; };

  return (
    <div className="panel-body">
      <div className="messages" data-testid="ai-feed">
        {aiFeed.length === 0 && <p className="muted small">The co-pilot answers questions about what you have watched so far, and drops trivia cards as the story unfolds.</p>}
        {aiFeed.map((it) => (
          <div key={it.id} className={`ai-item ${it.kind}`}>
            {it.kind === 'answer' ? (
              <>
                <div className="muted small">{it.askedBy ? `${it.askedBy} asked` : 'Asked'}: “{it.question}”</div>
                <div className="ai-answer">{it.answer}</div>
                <div className="sources">
                  {(it.sourceEvents || []).length === 0 && <span className="chip warn">Not in this title's notes</span>}
                  {(it.sourceEvents || []).map((id) => <span key={id} className="chip" title={id}>{label(id)}</span>)}
                </div>
              </>
            ) : (
              <>
                <div className="muted small">{it.kind === 'pinned' ? '📌 Pinned by host' : '💡 Did you know'}{it.title ? ` · ${it.title}` : ''}{it.tsSeconds !== undefined ? ` · ${formatTime(it.tsSeconds)}` : ''}</div>
                <div>{it.text}</div>
                {isHost && it.kind === 'trivia' && <button className="btn ghost small" onClick={() => send('room.ai.pin', { eventId: it.eventId })}>Pin for everyone</button>}
              </>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {error && <div className="alert error small">{error}</div>}
      <div className="row wrap gap">{SUGGESTIONS.map((s) => <button key={s} className="chip btn-chip" onClick={() => ask(s)} disabled={busy}>{s}</button>)}</div>
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the AI co-pilot…" maxLength={300} aria-label="Ask the AI co-pilot" />
        <button className="btn primary" disabled={busy || !q.trim()}>{busy ? '…' : 'Ask'}</button>
      </form>
      {isHost && <button className="btn ghost small" onClick={() => send('room.ai.triviaRound')}>Trigger a trivia card</button>}
    </div>
  );
}
```

#### 📄 `client/src/components/PeoplePanel.jsx`

```jsx
export default function PeoplePanel({ room }) {
  const { participants, isHost, myId, send } = room;
  const dot = { good: '#3ddc97', fair: '#ffd166', poor: '#ef476f', unknown: '#7a7a8c' };
  return (
    <div className="panel-body">
      <ul className="people" data-testid="people">
        {participants.map((p) => (
          <li key={p.userId}>
            <span className="dot" style={{ background: p.connected ? dot[p.quality] : '#444' }} title={p.connected ? `Connection: ${p.quality}` : 'Reconnecting'} />
            <span className="grow">{p.displayName}{p.userId === myId ? ' (you)' : ''}</span>
            {p.isHost && <span className="pill">host</span>}
            {p.muted && <span className="pill warn">muted</span>}
            {isHost && !p.isHost && (
              <span className="row gap">
                <button className="btn ghost small" onClick={() => send('room.mod.mute', { userId: p.userId, muted: !p.muted })}>{p.muted ? 'Unmute' : 'Mute'}</button>
                <button className="btn ghost small" onClick={() => send('room.mod.transferHost', { userId: p.userId })}>Make host</button>
                <button className="btn danger small" onClick={() => window.confirm(`Remove ${p.displayName}?`) && send('room.mod.remove', { userId: p.userId })}>Remove</button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

#### 📄 `client/src/components/VotePanel.jsx`

```jsx
import { useEffect, useState } from 'react';
import { formatTime } from '../lib/format.js';

// Shows an open group vote to everyone, and the host's "a variation point is coming up" offer.
export default function VotePanel({ room }) {
  const { vote, setVote, offer, setOffer, isHost, send, snapshot } = room;
  const [left, setLeft] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!vote) return undefined;
    const tick = () => setLeft(Math.max(0, Math.ceil((vote.closesAt - room.serverNow()) / 1000)));
    tick(); const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [vote, room]);

  async function cast(optionId) {
    setError('');
    const ack = await send('room.variation.vote', { variationId: vote.variationId, optionId });
    if (!ack.ok) setError(ack.error); else setVote({ ...vote, myVote: optionId });
  }
  const votingEnabled = snapshot && snapshot.room.settings.votingEnabled;

  if (vote) {
    const total = Object.values(vote.counts || {}).reduce((a, b) => a + b, 0) || 0;
    return (
      <section className="vote card" data-testid="vote">
        <div className="row between"><strong>Group vote</strong><span className="pill">{left}s left</span></div>
        <p className="muted small">Pick how this moment is captioned. The winner is applied for everyone at the same point in the video.</p>
        <div className="stack">
          {vote.options.map((o) => {
            const n = (vote.counts || {})[o.id] || 0;
            return (
              <button key={o.id} className={`vote-opt ${vote.myVote === o.id ? 'picked' : ''}`} onClick={() => cast(o.id)}>
                <span className="vote-bar" style={{ width: total ? `${(n / total) * 100}%` : '0%' }} />
                <span className="vote-label"><strong>{o.label}</strong>{o.text ? ` · “${o.text}”` : ''}</span>
                <span className="vote-n">{n}</span>
              </button>
            );
          })}
        </div>
        {error && <div className="alert error small">{error}</div>}
      </section>
    );
  }
  if (offer && isHost) {
    return (
      <section className="vote card" data-testid="offer">
        <div className="row between"><strong>Variation coming up at {formatTime(offer.tsSeconds)}</strong><button className="btn ghost small" onClick={() => setOffer(null)}>Dismiss</button></div>
        <p className="muted small">The co-pilot found an approved variation point. Choose how to handle it.</p>
        <div className="row wrap gap">
          {offer.votingEnabled && <button className="btn primary small" onClick={() => send('room.variation.start', { variationId: offer.variationId, durationMs: 15000 }).then((a) => { if (a.ok) setOffer(null); })}>Start 15s group vote</button>}
          {offer.options.map((o) => <button key={o.id} className="btn ghost small" onClick={() => send('room.variation.apply', { variationId: offer.variationId, optionId: o.id })}>Apply “{o.label}”</button>)}
        </div>
        {!votingEnabled && <p className="muted small">Voting is disabled for this room; you can apply an option directly.</p>}
      </section>
    );
  }
  return null;
}
```

#### 📄 `client/src/pages/Room.jsx`

```jsx
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatTime } from '../lib/format.js';
import { useAuth } from '../auth.jsx';
import { useRoom } from '../hooks/useRoom.js';
import SyncPlayer from '../components/SyncPlayer.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import AiPanel from '../components/AiPanel.jsx';
import PeoplePanel from '../components/PeoplePanel.jsx';
import VotePanel from '../components/VotePanel.jsx';

const LOCALES = [['en', 'English'], ['hi', 'हिन्दी'], ['gu', 'ગુજરાતી'], ['es', 'Español']];

export default function Room() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const room = useRoom(id);
  const [tab, setTab] = useState('chat');
  const [timeline, setTimeline] = useState([]);
  const [locale, setLocale] = useState((user.preferences && user.preferences.subtitleLocale) || 'en');
  const [copied, setCopied] = useState('');

  const titleId = room.snapshot && room.snapshot.title.id;
  useEffect(() => {
    if (!titleId) return;
    api(`/titles/${titleId}/timeline?from=0&to=100000`).then((r) => setTimeline(r.events)).catch(() => {});
  }, [titleId]);
  const eventMap = useMemo(() => Object.fromEntries(timeline.map((e) => [e.id, e])), [timeline]);

  async function changeLocale(l) {
    setLocale(l);
    api('/auth/me/preferences', { method: 'PATCH', body: { subtitleLocale: l } }).catch(() => {});
  }
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1500); } catch (e) { setCopied('Copy failed'); } };

  if (room.status === 'connecting') return <main className="page"><p className="muted">Joining the room…</p></main>;
  if (room.status === 'error') return <main className="page narrow"><div className="alert error">{room.error}</div><Link to="/" className="btn ghost">Back to dashboard</Link></main>;
  if (room.status === 'removed') return <main className="page narrow"><div className="alert error">You were removed from this room by the host.</div><Link to="/" className="btn ghost">Back to dashboard</Link></main>;
  if (room.status === 'ended') {
    const s = room.ended || {};
    return (
      <main className="page narrow">
        <h2>Session ended</h2>
        <div className="card stack">
          <div className="stats-grid">
            <div><strong>{formatTime(s.durationSeconds)}</strong><span className="muted small">Duration</span></div>
            <div><strong>{s.peakConcurrent}</strong><span className="muted small">Peak people</span></div>
            <div><strong>{s.aiQuestions}</strong><span className="muted small">AI questions</span></div>
            <div><strong>{s.triviaCards}</strong><span className="muted small">Trivia cards</span></div>
            <div><strong>{s.chatMessages}</strong><span className="muted small">Chat messages</span></div>
          </div>
        </div>
        <Link to="/" className="btn primary">Back to dashboard</Link>
      </main>
    );
  }

  const { snapshot, isHost } = room;
  const inviteCode = snapshot.room.inviteCode;
  const hostName = (room.participants.find((p) => p.userId === room.hostId) || {}).displayName || 'Host';

  return (
    <main className="room">
      {room.status === 'reconnecting' && <div className="banner warn">Connection lost. Reconnecting…</div>}
      <div className="room-main">
        <div className="row between wrap">
          <div>
            <h2 className="tight">{snapshot.room.name}</h2>
            <span className="muted small">{snapshot.title.name} · host {hostName} · {room.participants.length} watching{room.locked ? ' · 🔒 locked' : ''}</span>
          </div>
          <div className="row gap wrap">
            <label className="inline small">Captions
              <select value={locale} onChange={(e) => changeLocale(e.target.value)}>{LOCALES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
            </label>
            {isHost && inviteCode && (
              <>
                <button className="btn ghost small" onClick={() => copy(inviteCode, 'code')}>{copied === 'code' ? 'Copied!' : `Code ${inviteCode}`}</button>
                <button className="btn ghost small" onClick={() => copy(`${window.location.origin}/join/${inviteCode}`, 'link')}>{copied === 'link' ? 'Copied!' : 'Copy invite link'}</button>
                <button className="btn ghost small" onClick={() => room.send('room.mod.lock', { locked: !room.locked })}>{room.locked ? 'Unlock room' : 'Lock room'}</button>
                <button className="btn danger small" onClick={async () => { if (window.confirm('End the session for everyone?')) await room.send('room.end'); }}>End session</button>
              </>
            )}
            {!isHost && <button className="btn ghost small" onClick={() => nav('/')}>Leave</button>}
          </div>
        </div>
        <SyncPlayer room={room} title={snapshot.title} timeline={timeline} locale={locale} />
        <VotePanel room={room} />
      </div>
      <aside className="side card">
        <div className="tabs">
          {[['chat', 'Chat'], ['ai', 'AI co-pilot'], ['people', `People (${room.participants.length})`]].map(([k, n]) => (
            <button key={k} className={tab === k ? 'tab active' : 'tab'} onClick={() => setTab(k)}>{n}</button>
          ))}
        </div>
        {tab === 'chat' && <ChatPanel room={room} />}
        {tab === 'ai' && <AiPanel room={room} eventMap={eventMap} />}
        {tab === 'people' && <PeoplePanel room={room} />}
      </aside>
    </main>
  );
}
```


---

## Step 9 — Admin timeline manager

Upload JSON or YAML; invalid files show a clear list of errors and nothing is saved.

#### 📄 `client/src/pages/Admin.jsx`

```jsx
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const EXAMPLE = `{
  "events": [
    { "ts": 20, "type": "trivia", "text": "An interesting fact shown at 0:20." },
    { "ts": 40, "endTs": 120, "type": "character", "characterId": "hero", "name": "Hero", "text": "Who they are." },
    { "ts": 200, "endTs": 215, "type": "variationPoint", "variationId": "v1", "options": [
      { "id": "a", "label": "Original", "text": "Original caption" },
      { "id": "b", "label": "Alternate", "text": "Alternate caption" }
    ] }
  ]
}`;

export default function Admin() {
  const [titles, setTitles] = useState([]);
  const [titleId, setTitleId] = useState('');
  const [format, setFormat] = useState('json');
  const [content, setContent] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/titles').then((r) => { setTitles(r.titles); if (r.titles[0]) setTitleId((r.titles.find((t) => t.hasTimeline) || r.titles[0]).id); }); }, []);
  const title = titles.find((t) => t.id === titleId);

  async function loadFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    setFormat(/\.ya?ml$/i.test(f.name) ? 'yaml' : 'json');
    setContent(await f.text());
  }
  async function run(kind) {
    setBusy(true); setResult(null);
    try {
      const r = kind === 'validate'
        ? await api('/admin/timeline/validate', { method: 'POST', body: { content, format, durationSeconds: title && title.durationSeconds } })
        : await api(`/admin/titles/${titleId}/timeline`, { method: 'PUT', body: { content, format } });
      setResult({ ok: true, message: kind === 'validate' ? `Valid. ${r.eventCount} events.` : `Uploaded ${r.eventCount} events (version ${r.subtitleVersion}).` });
    } catch (e) {
      setResult({ ok: false, message: e.status === 422 ? 'Rejected: this timeline is not valid. Nothing was saved. Fix these problems and try again:' : e.message, errors: (e.details && e.details.errors) || [] });
    } finally { setBusy(false); }
  }

  return (
    <main className="page">
      <h2>Timeline manager</h2>
      <p className="muted">Upload a title's metadata timeline (JSON or YAML). Uploads are validated against the schema; malformed files are rejected and nothing is saved.</p>
      <div className="grid-2">
        <div className="stack">
          <label>Title
            <select value={titleId} onChange={(e) => setTitleId(e.target.value)}>
              {titles.map((t) => <option key={t.id} value={t.id}>{t.name}{t.hasTimeline ? '' : ' (no video)'}</option>)}
            </select>
          </label>
          <label>Format
            <select value={format} onChange={(e) => setFormat(e.target.value)}><option value="json">JSON</option><option value="yaml">YAML</option></select>
          </label>
          <label>Load from file<input type="file" accept=".json,.yaml,.yml" onChange={loadFile} /></label>
          <label>Timeline<textarea rows={16} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste a timeline here…" spellCheck={false} /></label>
          <div className="row gap">
            <button className="btn ghost" disabled={busy || !content} onClick={() => run('validate')}>Validate only</button>
            <button className="btn primary" disabled={busy || !content || !titleId} onClick={() => run('upload')}>Validate and upload</button>
            <button className="btn ghost" onClick={() => { setFormat('json'); setContent(EXAMPLE); }}>Insert example</button>
          </div>
          {result && (
            <div className={`alert ${result.ok ? 'ok' : 'error'}`} role="status">
              <strong>{result.message}</strong>
              {result.errors && result.errors.length > 0 && (
                <ul>{result.errors.map((er, i) => <li key={i}><code>{er.path}</code> {er.message}</li>)}</ul>
              )}
            </div>
          )}
        </div>
        <div className="card">
          <h3>Event types</h3>
          <ul className="small">
            <li><code>trivia</code>: needs <code>text</code></li>
            <li><code>scene</code>: needs <code>name</code>, <code>text</code></li>
            <li><code>character</code>: needs <code>characterId</code>, <code>name</code>, <code>text</code>; add <code>endTs</code> for the window it is on screen</li>
            <li><code>glossary</code>: needs <code>term</code>, <code>definition</code></li>
            <li><code>subtitle</code>: needs <code>text</code>, <code>endTs</code>; optional <code>alternates</code> like <code>{'{"hi": "…"}'}</code></li>
            <li><code>variationPoint</code>: needs <code>variationId</code>, <code>endTs</code>, and 2+ <code>options</code></li>
          </ul>
          <p className="small muted">Every event needs <code>ts</code> (seconds). Optional <code>priority</code>: high, normal, low (controls which cards appear at each AI verbosity).</p>
          <pre className="code-block">{EXAMPLE}</pre>
        </div>
      </div>
    </main>
  );
}
```


---

## Step 10 — Styles, then run it



#### 📄 `client/src/styles.css`

```css
:root {
  --bg: #0d0d14; --surface: #16161f; --surface-2: #1e1e2b; --border: #2b2b3b;
  --text: #f1f1f6; --muted: #9a9ab0; --accent: #e5484d; --accent-2: #ff7a59;
  --ok: #3ddc97; --warn: #ffd166; --danger: #ef476f;
  --radius: 12px; font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}
* { box-sizing: border-box; }
body { margin: 0; background: radial-gradient(1200px 600px at 80% -10%, #2a1320 0%, transparent 60%), var(--bg); color: var(--text); min-height: 100vh; }
a { color: inherit; text-decoration: none; }
h1, h2, h3 { margin: 0 0 .6rem; letter-spacing: -.01em; }
h2 { font-size: 1.35rem; margin-top: 1.6rem; } h2.tight { margin: 0; }
code, .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
code { background: var(--surface-2); padding: 1px 5px; border-radius: 4px; font-size: .85em; }
.muted { color: var(--muted); } .small { font-size: .82rem; } .grow { flex: 1; }
.row { display: flex; align-items: center; } .row.wrap, .wrap { flex-wrap: wrap; } .gap { gap: .6rem; } .between { justify-content: space-between; }
.stack { display: flex; flex-direction: column; gap: .8rem; }
.grid-2 { display: grid; grid-template-columns: 1.2fr 1fr; gap: 1.4rem; }
.page { max-width: 1180px; margin: 0 auto; padding: 1rem 16px 4rem; } .page.narrow { max-width: 520px; }

.navbar { display: flex; align-items: center; gap: 1.4rem; padding: .7rem 16px; border-bottom: 1px solid var(--border); background: rgba(13,13,20,.8); backdrop-filter: blur(8px); position: sticky; top: 0; z-index: 10; flex-wrap: wrap; }
.navbar nav { display: flex; gap: 1rem; flex: 1; } .navbar nav a { color: var(--muted); padding: .3rem .1rem; border-bottom: 2px solid transparent; }
.navbar nav a.active { color: var(--text); border-color: var(--accent); }
.nav-user { display: flex; align-items: center; gap: .6rem; }
.brand { font-weight: 800; font-size: 1.2rem; } .brand span { color: var(--accent); } .brand.big { font-size: 2rem; }

.btn { border: 1px solid var(--border); background: var(--surface-2); color: var(--text); padding: .55rem 1rem; border-radius: 10px; font: inherit; cursor: pointer; transition: transform .05s, background .15s; display: inline-flex; align-items: center; justify-content: center; gap: .4rem; }
.btn:hover:not(:disabled) { background: #2a2a3b; } .btn:active:not(:disabled) { transform: translateY(1px); } .btn:disabled { opacity: .5; cursor: not-allowed; }
.btn.primary { background: var(--accent); border-color: var(--accent); font-weight: 600; } .btn.primary:hover:not(:disabled) { background: #f2585d; }
.btn.ghost { background: transparent; } .btn.danger { background: transparent; border-color: var(--danger); color: var(--danger); }
.btn.small { padding: .3rem .65rem; font-size: .82rem; border-radius: 8px; }
.btn:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, .tab:focus-visible { outline: 2px solid var(--accent-2); outline-offset: 2px; }
input, select, textarea { background: var(--surface-2); color: var(--text); border: 1px solid var(--border); border-radius: 10px; padding: .6rem .75rem; font: inherit; width: 100%; }
textarea { font-family: ui-monospace, Menlo, monospace; font-size: .85rem; resize: vertical; }
label { display: flex; flex-direction: column; gap: .3rem; font-size: .85rem; color: var(--muted); } label.check { flex-direction: row; align-items: center; gap: .5rem; } label.check input { width: auto; } label.inline { flex-direction: row; align-items: center; gap: .4rem; } label.inline select { width: auto; padding: .25rem .5rem; }
.pill { background: var(--surface-2); border: 1px solid var(--border); padding: 1px 9px; border-radius: 999px; font-size: .74rem; text-transform: capitalize; } .pill.warn { border-color: var(--warn); color: var(--warn); }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 1rem; }
.alert { padding: .65rem .85rem; border-radius: 10px; border: 1px solid; } .alert.error { border-color: var(--danger); background: rgba(239,71,111,.1); } .alert.ok { border-color: var(--ok); background: rgba(61,220,151,.08); } .alert ul { margin: .4rem 0 0; padding-left: 1.1rem; }
.banner { padding: .5rem 16px; text-align: center; } .banner.warn { background: rgba(255,209,102,.15); color: var(--warn); }
.tabs { display: flex; gap: .3rem; border-bottom: 1px solid var(--border); margin-bottom: .6rem; }
.tab { background: none; border: none; color: var(--muted); padding: .55rem .8rem; cursor: pointer; font: inherit; border-bottom: 2px solid transparent; } .tab.active { color: var(--text); border-color: var(--accent); }

.auth-page { min-height: 100vh; display: grid; place-items: center; padding: 16px; }
.auth-card { width: 100%; max-width: 420px; background: var(--surface); border: 1px solid var(--border); border-radius: 18px; padding: 1.6rem; box-shadow: 0 30px 80px rgba(0,0,0,.45); }
.demo { margin-top: 1rem; display: flex; flex-direction: column; gap: .4rem; }

.rail { display: flex; gap: 1rem; overflow-x: auto; padding-bottom: .6rem; } .rail.wrap { flex-wrap: wrap; overflow: visible; }
.title-card { width: 190px; flex: 0 0 auto; display: flex; flex-direction: column; gap: .5rem; }
.poster { height: 250px; border-radius: var(--radius); position: relative; padding: .9rem; display: flex; align-items: flex-end; box-shadow: inset 0 -80px 60px -30px rgba(0,0,0,.55); }
.poster-name { font-weight: 800; font-size: 1.15rem; line-height: 1.1; text-shadow: 0 2px 10px rgba(0,0,0,.5); }
.badge { position: absolute; top: .6rem; left: .6rem; background: rgba(0,0,0,.55); border-radius: 999px; padding: 2px 9px; font-size: .68rem; }
.title-meta { display: flex; flex-direction: column; gap: .25rem; } .why { color: var(--accent-2); }
.stars { display: inline-flex; } .star { background: none; border: none; color: #4a4a5e; cursor: pointer; font-size: 1.15rem; padding: 0 1px; } .star.on { color: var(--warn); } .star:hover { color: var(--warn); }
.rejoin { display: flex; flex-direction: column; gap: .35rem; min-width: 230px; } .code { font-family: ui-monospace, monospace; letter-spacing: .08em; color: var(--accent-2); }
.table-wrap { overflow-x: auto; } table { width: 100%; border-collapse: collapse; } th, td { text-align: left; padding: .55rem .7rem; border-bottom: 1px solid var(--border); font-size: .9rem; } th { color: var(--muted); font-weight: 500; }
.modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: grid; place-items: center; z-index: 50; padding: 16px; }
.modal { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 1.3rem; width: 100%; max-width: 440px; max-height: 92vh; overflow: auto; }
.code-block { background: var(--surface-2); padding: .8rem; border-radius: 10px; overflow: auto; font-size: .78rem; }

.room { max-width: 1500px; margin: 0 auto; padding: 1rem 16px 2rem; display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 1rem; align-items: start; }
.room-main { display: flex; flex-direction: column; gap: .9rem; min-width: 0; }
.player { display: flex; flex-direction: column; gap: .5rem; }
.video-wrap { position: relative; background: #000; border-radius: var(--radius); overflow: hidden; aspect-ratio: 16 / 9; }
.video-wrap video { width: 100%; height: 100%; display: block; background: #000; }
.caption { position: absolute; left: 50%; bottom: 12%; transform: translateX(-50%); max-width: 80%; background: rgba(0,0,0,.72); padding: .3rem .8rem; border-radius: 6px; font-size: 1.15rem; text-align: center; pointer-events: none; }
.overlay { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0,0,0,.65); text-align: center; padding: 1.5rem; color: var(--text); font-size: 1.05rem; border: none; cursor: default; }
.overlay.tap { cursor: pointer; font: inherit; font-weight: 600; }
.player-bar { display: flex; align-items: center; gap: .9rem; flex-wrap: wrap; }
.reactions-float { position: absolute; right: 12px; bottom: 12px; display: flex; flex-direction: column-reverse; gap: 4px; pointer-events: none; }
.float-emoji { font-size: 1.8rem; animation: floatUp 3.2s ease-out forwards; } @keyframes floatUp { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-90px); } }
.side { display: flex; flex-direction: column; height: calc(100vh - 100px); min-height: 460px; position: sticky; top: 70px; padding: .8rem; }
.panel-body { display: flex; flex-direction: column; gap: .6rem; flex: 1; min-height: 0; }
.messages { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: .55rem; padding-right: 4px; }
.msg { background: var(--surface-2); border-radius: 10px; padding: .45rem .65rem; max-width: 92%; align-self: flex-start; word-break: break-word; } .msg.mine { align-self: flex-end; background: #3a1c25; }
.msg-head { display: flex; gap: .5rem; align-items: baseline; font-size: .8rem; }
.emoji-bar { display: flex; gap: 2px; } .emoji { background: none; border: none; cursor: pointer; font-size: 1.15rem; border-radius: 6px; padding: 2px 5px; } .emoji:hover { background: var(--surface-2); }
.ai-item { background: var(--surface-2); border-radius: 10px; padding: .6rem .75rem; display: flex; flex-direction: column; gap: .3rem; border-left: 3px solid var(--border); }
.ai-item.trivia { border-color: var(--warn); } .ai-item.pinned { border-color: var(--accent); } .ai-item.answer { border-color: var(--ok); } .ai-answer { font-weight: 500; }
.sources { display: flex; gap: .3rem; flex-wrap: wrap; } .chip { background: var(--bg); border: 1px solid var(--border); border-radius: 999px; padding: 2px 9px; font-size: .74rem; color: var(--muted); } .chip.warn { border-color: var(--warn); color: var(--warn); } .btn-chip { cursor: pointer; font: inherit; font-size: .74rem; } .btn-chip:hover:not(:disabled) { color: var(--text); border-color: var(--accent); }
.people { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: .5rem; } .people li { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; } .dot { width: 9px; height: 9px; border-radius: 50%; }
.vote { border-color: var(--accent); } .vote-opt { position: relative; overflow: hidden; display: flex; justify-content: space-between; gap: .6rem; background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: .6rem .8rem; color: var(--text); cursor: pointer; font: inherit; text-align: left; } .vote-opt.picked { border-color: var(--ok); }
.vote-bar { position: absolute; inset: 0 auto 0 0; background: rgba(229,72,77,.25); transition: width .25s; } .vote-label, .vote-n { position: relative; }
.stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 1rem; } .stats-grid div { display: flex; flex-direction: column; } .stats-grid strong { font-size: 1.6rem; }

@media (max-width: 960px) {
  .room { grid-template-columns: 1fr; } .side { position: static; height: 520px; } .grid-2 { grid-template-columns: 1fr; } .navbar { gap: .6rem; }
}
@media (prefers-reduced-motion: reduce) { .float-emoji { animation: none; opacity: .9; } .vote-bar { transition: none; } }
```


```bash
cd client
npm run dev        # http://localhost:5173  (the backend must be running on :4000)
```

**Try it:** open two browsers (or one normal and one private window). Sign in as `host@watchspaces.dev` in one and `viewer@watchspaces.dev` in the other. Host: Browse → Create Watch Space → Create room → copy the code. Viewer: Join a room → paste the code. Host presses play; both players move together. Viewer asks the AI "Who is Frank?" after the 2:40 mark.

If the video stays black, your network may not reach the sample video host. Put a video URL you can reach in `server/data/titles.js`, delete the data (or use a fresh database) and run `npm run seed` again.

## Step 11 — Documentation files (PRD deliverables)

These are in the project zip under `docs/`, plus the root `README.md`. Copy them into your repository as they are, then edit `docs/RETROSPECTIVE.md` and `docs/PERFORMANCE.md` so they contain your own words and your own numbers.
