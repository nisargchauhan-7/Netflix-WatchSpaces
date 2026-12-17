import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import { PLAN_NAME, roomLimit } from '../lib/billing.js';

export default function CreateRoomModal({ title, onClose }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const limit = roomLimit(user);
  const [form, setForm] = useState({ name: `${title.name} watch party`, privacy: 'invite', maxParticipants: Math.min(25, limit), aiVerbosity: 'normal', votingEnabled: true, triviaEnabled: true });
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
        <label>Max participants (2–{limit})<input type="number" min={2} max={limit} value={form.maxParticipants} onChange={(e) => set('maxParticipants', e.target.value)} /></label>
        {limit < 50 && <p className="muted small" style={{ margin: 0 }}>Your {PLAN_NAME[user.plan || 'free']} plan allows rooms of up to {limit} people. <Link to="/pricing" style={{ color: 'var(--accent)' }}>See plans</Link></p>}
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
