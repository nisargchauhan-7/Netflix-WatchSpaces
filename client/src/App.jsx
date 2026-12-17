import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import AppShell, { FocusShell } from './components/AppShell.jsx';
import Landing from './pages/Landing.jsx';
import Pricing from './pages/Pricing.jsx';
import Login from './pages/Login.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Catalog from './pages/Catalog.jsx';
import JoinPage from './pages/JoinPage.jsx';
import Room from './pages/Room.jsx';
import Settings from './pages/Settings.jsx';
import Admin from './pages/Admin.jsx';
import TitleDetail from './pages/TitleDetail.jsx';
import Watch from './pages/Watch.jsx';
import Checkout, { BillingSuccess } from './pages/Checkout.jsx';

function Protected({ children, role }) {
  const { user } = useAuth();
  const here = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: `${here.pathname}${here.search}` }} />; // sign in, then come back here
  if (role === 'admin' && user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}
const GuestOnly = ({ children }) => { const { user } = useAuth(); return user ? <Navigate to="/dashboard" replace /> : children; };

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={user ? <Navigate to="/dashboard" replace /> : <Landing />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/login" element={<GuestOnly><Login mode="login" /></GuestOnly>} />
      {/* A brand-new account is sent to onboarding; anyone already set up goes to the dashboard. */}
      <Route path="/signup" element={user ? <Navigate to={user.preferences.onboardingDone ? '/dashboard' : '/welcome'} replace /> : <Login mode="signup" />} />
      <Route path="/welcome" element={<Protected><Onboarding /></Protected>} />
      <Route element={<Protected><AppShell /></Protected>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/browse" element={<Catalog />} />
        <Route path="/title/:id" element={<TitleDetail />} />
        <Route path="/watch/:id" element={<Watch />} />
        <Route path="/anime" element={<Catalog category="anime" />} />
        <Route path="/cartoons" element={<Catalog category="cartoon" />} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/join/:code" element={<JoinPage />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/checkout/:plan" element={<Checkout />} />
        <Route path="/billing/success" element={<BillingSuccess />} />
        <Route path="/admin" element={<Protected role="admin"><Admin /></Protected>} />
      </Route>
      <Route element={<Protected><FocusShell /></Protected>}>
        <Route path="/room/:id" element={<Room />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
