import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { roleLabel } from '../lib/format.js';
import Logo from './Logo.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const icon = (d) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICONS = {
  home: icon(<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />),
  film: icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>),
  key: icon(<><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3" /></>),
  gear: icon(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
  spark: icon(<path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z" />),
  smile: icon(<><circle cx="12" cy="12" r="9" /><path d="M8 14c1 1.6 2.4 2.4 4 2.4s3-.8 4-2.4M9 9.5h.01M15 9.5h.01" /></>),
  shield: icon(<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />),
};

function links(user) {
  const list = [
    { to: '/dashboard', label: 'Dashboard', icon: ICONS.home },
    { to: '/browse', label: 'Browse', icon: ICONS.film },
    { to: '/anime', label: 'Anime', icon: ICONS.spark },
    { to: '/cartoons', label: 'Cartoons', icon: ICONS.smile },
    { to: '/join', label: 'Join a room', icon: ICONS.key },
    { to: '/settings', label: 'Settings', icon: ICONS.gear },
  ];
  if (user.role === 'admin') list.push({ to: '/admin', label: 'Admin console', icon: ICONS.shield });
  return list;
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const items = links(user);
  const out = async () => { await logout(); nav('/login'); };
  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink to="/dashboard" aria-label="Dashboard"><Logo /></NavLink>
        <nav aria-label="App">
          {items.map((i) => <NavLink key={i.to} to={i.to}>{i.icon}{i.label}</NavLink>)}
        </nav>
        <div className="me">
          <div className="me-row">
            <span className="avatar" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span>
            <div className="me-name">
              <strong>{user.displayName}</strong>
              <span className="pill">{roleLabel(user.role)}{user.plan && user.plan !== 'free' ? ` · ${user.plan[0].toUpperCase()}${user.plan.slice(1)}` : ''}</span>
            </div>
            <ThemeToggle />
          </div>
          <button type="button" className="signout" onClick={out}>{icon(<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" />)}Sign out</button>
        </div>
      </aside>
      <div className="shell-main">
        <nav className="mobile-bar" aria-label="App">
          <Logo />
          {items.map((i) => <NavLink key={i.to} to={i.to}>{i.label}</NavLink>)}
          <ThemeToggle />
        </nav>
        <Outlet />
      </div>
    </div>
  );
}

// Slim header for the room: the video gets the whole screen.
export function FocusShell() {
  const nav = useNavigate();
  return (
    <>
      <header className="focus-bar">
        <NavLink to="/dashboard" aria-label="WatchSpaces home"><Logo /></NavLink>
        <span className="grow" />
        <button className="btn ghost small" onClick={() => nav('/dashboard')}>Leave to dashboard</button>
        <ThemeToggle />
      </header>
      <Outlet />
    </>
  );
}
