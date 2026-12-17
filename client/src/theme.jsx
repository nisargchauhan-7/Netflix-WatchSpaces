import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const KEY = 'watchspaces.theme';
const ThemeContext = createContext({ theme: 'dark', preference: 'system', setPreference: () => {}, toggle: () => {} });
export const useTheme = () => useContext(ThemeContext);

const systemTheme = () => (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
const readPreference = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch (e) { return 'system'; } };

export function ThemeProvider({ children }) {
  const [preference, setPref] = useState(readPreference);
  const [system, setSystem] = useState(systemTheme);
  const theme = preference === 'system' ? system : preference;

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const on = () => setSystem(mq.matches ? 'light' : 'dark');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const setPreference = useCallback((value) => {
    setPref(value);
    try { if (value === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, value); } catch (e) { /* private mode: keep it for this visit only */ }
  }, []);
  const toggle = useCallback(() => setPreference(theme === 'dark' ? 'light' : 'dark'), [theme, setPreference]);
  const value = useMemo(() => ({ theme, preference, setPreference, toggle }), [theme, preference, setPreference, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
