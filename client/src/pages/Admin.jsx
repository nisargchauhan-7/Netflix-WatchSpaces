import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import TimelineManager from './TimelineManager.jsx';

function Overview() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/admin/overview').then(setD).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="alert error">{error}</div>;
  if (!d) return <p className="muted">Loading usage…</p>;
  const max = Math.max(1, ...d.usage.sessionsPerDay.map((x) => x.sessions));
  return (
    <>
      <div className="kpis">
        <div><span className="muted small">People</span><strong>{d.users.total}</strong><span className="muted small">{d.users.byRole.admin} admin · {d.users.byRole.host} hosts · {d.users.byRole.viewer} viewers</span></div>
        <div><span className="muted small">Rooms</span><strong>{d.rooms.total}</strong><span className="muted small">{d.rooms.live} live now · {d.rooms.ended} finished</span></div>
        <div><span className="muted small">AI questions asked</span><strong>{d.usage.aiQuestions}</strong><span className="muted small">{d.usage.triviaCards} trivia cards shown</span></div>
        <div><span className="muted small">Chat messages</span><strong>{d.usage.chatMessages}</strong><span className="muted small">avg peak {d.usage.avgPeakParticipants} people per room</span></div>
      </div>
      <div className="grid-2">
        <div className="card">
          <h3>Rooms created, last 14 days</h3>
          {d.rooms.total === 0 ? <div className="empty">No rooms yet. They will appear here as soon as someone creates one.</div> : (
            <div className="bars" role="img" aria-label="Rooms created per day over the last 14 days">
              {d.usage.sessionsPerDay.map((x) => (
                <div key={x.date} className="bar" title={`${x.date}: ${x.sessions}`}>
                  <i style={{ height: `${(x.sessions / max) * 100}%` }} />
                  <span>{x.date.slice(8)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card">
          <h3>Most used titles</h3>
          {d.topTitles.length === 0 ? <div className="empty">Nothing watched yet.</div> : (
            <ol style={{ paddingLeft: '1.1rem', margin: 0 }}>
              {d.topTitles.map((t) => <li key={t.titleId} style={{ margin: '.4rem 0' }}>{t.name} <span className="muted">· {t.sessions} {t.sessions === 1 ? 'room' : 'rooms'}</span></li>)}
            </ol>
          )}
          <p className="small muted" style={{ marginTop: '1rem' }}>{d.titles.withTimeline} of {d.titles.total} titles have an AI timeline.</p>
        </div>
      </div>
    </>
  );
}

function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState({ type: '', text: '' });
  const load = useCallback(() => api('/admin/users').then((r) => setUsers(r.users)).catch((e) => setMsg({ type: 'error', text: e.message })), []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (users || []).filter((u) => `${u.displayName} ${u.email}`.toLowerCase().includes(q.toLowerCase())).slice(0, 100), [users, q]);

  async function setRole(u, role) {
    setMsg({ type: '', text: '' });
    try {
      await api(`/admin/users/${u.id}/role`, { method: 'PATCH', body: { role } });
      setMsg({ type: 'ok', text: `${u.displayName} is now ${role === 'admin' ? 'an admin' : 'a member'}. The change reaches them at their next sign-in or within 15 minutes.` });
      load();
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  }

  if (!users) return msg.text ? <div className="alert error">{msg.text}</div> : <p className="muted">Loading people…</p>;
  return (
    <>
      <div className="row between wrap gap" style={{ marginBottom: '.8rem' }}>
        <label style={{ minWidth: 260 }}><span className="sr-only">Search people</span><input type="search" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <span className="muted small">{users.length} people{users.length > 100 ? ', showing the first 100 matches' : ''}</span>
      </div>
      {msg.text && <div className={`alert ${msg.type}`} role="status" style={{ marginBottom: '.8rem' }}>{msg.text}</div>}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Rooms hosted</th><th>Role</th></tr></thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.id}>
                <td>{u.displayName}{u.id === me.id && <span className="pill" style={{ marginLeft: '.5rem' }}>you</span>}</td>
                <td className="muted">{u.email}</td>
                <td>{u.roomsHosted}</td>
                <td>
                  <select aria-label={`Role for ${u.displayName}`} value={u.role === 'admin' ? 'admin' : 'viewer'} disabled={u.id === me.id} onChange={(e) => setRole(u, e.target.value)} style={{ width: 'auto', padding: '.3rem .6rem' }}>
                    <option value="viewer">Member</option><option value="admin">Admin</option>
                  </select>
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={4}><div className="empty" style={{ border: 'none' }}>No one matches that search.</div></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ marginTop: '.8rem' }}>Viewers can join rooms. Hosts can also create them. Admins can also manage titles, timelines and roles. You cannot change your own role, so there is always at least one admin.</p>
    </>
  );
}

export default function Admin() {
  const [tab, setTab] = useState('overview');
  useEffect(() => { document.title = 'Admin console · WatchSpaces'; }, []);
  return (
    <main className="page">
      <div className="page-head"><h1>Admin console</h1></div>
      <div className="tabs" role="tablist">
        {[['overview', 'Usage'], ['users', 'People and roles'], ['timelines', 'Titles and timelines']].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'tab active' : 'tab'} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'users' && <Users />}
      {tab === 'timelines' && <TimelineManager />}
    </main>
  );
}
