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

  useEffect(() => {
    if (!session) return undefined;
    const ttl = Math.max(30, (session.expiresIn || 900) - 60) * 1000;
    const id = setInterval(() => { refreshSession().catch(() => {}); }, ttl);
    return () => clearInterval(id);
  }, [session && session.refreshToken]);

  const login = useCallback(async (email, password) => {
    const s = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    saveSession(s);
  }, []);
  const register = useCallback(async (form) => {
    const s = await api('/auth/register', { method: 'POST', body: form, auth: false });
    saveSession(s);
  }, []);
  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch (e) { }
    clearSession();
  }, []);

  const value = useMemo(() => ({ user: session && session.user, session, login, register, logout }), [session, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const canHost = (user) => Boolean(user);