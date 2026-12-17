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

// Every signed-in member can host a room. Who controls a room is decided per room, so there is no separate host account.
export const canHost = (user) => Boolean(user);
