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
      <div className="page-head"><h1>Join a room</h1></div>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); join(code.trim()); }}>
        <label>Invite code<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="NX-4Q7K" maxLength={10} autoFocus /></label>
        {error && <div className="alert error">{error}</div>}
        <button className="btn primary" disabled={busy || !code.trim()}>{busy ? 'Joining…' : 'Join room'}</button>
      </form>
    </main>
  );
}
