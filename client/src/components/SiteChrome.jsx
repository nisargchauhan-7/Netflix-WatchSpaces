import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Logo from './Logo.jsx';
import ThemeToggle from './ThemeToggle.jsx';

export function SiteNav() {
  const { user } = useAuth();
  return (
    <header className="site-nav">
      <Link to="/" aria-label="WatchSpaces home"><Logo /></Link>
      <nav aria-label="Main">
        <a href="/#features">Features</a>
        <a href="/#how">How it works</a>
        <NavLink to="/pricing">Pricing</NavLink>
        <a href="/#faq">FAQ</a>
      </nav>
      <div className="actions">
        <ThemeToggle />
        {user ? <Link to="/dashboard" className="btn primary small">Open dashboard</Link> : (
          <>
            <Link to="/login" className="btn ghost small">Sign in</Link>
            <Link to="/signup" className="btn primary small">Get started</Link>
          </>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div>
        <Logo />
        <p className="small" style={{ marginTop: '.6rem', maxWidth: '22rem' }}>Watch rooms where everyone sees the same frame, with an AI co-pilot that knows the scene.</p>
      </div>
      <nav aria-label="Footer">
        <Link to="/pricing">Pricing</Link>
        <Link to="/login">Sign in</Link>
        <Link to="/signup">Create account</Link>
      </nav>
    </footer>
  );
}
