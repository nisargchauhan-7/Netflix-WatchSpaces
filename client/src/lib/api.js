// Tiny fetch wrapper. Keeps the session in localStorage and refreshes the access token when needed.
// Empty = same site (Docker/nginx or Vite proxy). Set VITE_API_URL=https://your-backend when the frontend is hosted separately (e.g. Vercel).
export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const BASE = API_ORIGIN + '/api/v1';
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
