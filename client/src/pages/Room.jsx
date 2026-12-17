import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatTime } from '../lib/format.js';
import { useAuth } from '../auth.jsx';
import { useRoom } from '../hooks/useRoom.js';
import SyncPlayer from '../components/SyncPlayer.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import AiPanel from '../components/AiPanel.jsx';
import PeoplePanel from '../components/PeoplePanel.jsx';
import VotePanel from '../components/VotePanel.jsx';

const LOCALES = [['en', 'English'], ['hi', 'हिन्दी'], ['gu', 'ગુજરાતી'], ['es', 'Español']];

export default function Room() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const room = useRoom(id);
  const [tab, setTab] = useState('chat');
  const [timeline, setTimeline] = useState([]);
  const [locale, setLocale] = useState((user.preferences && user.preferences.subtitleLocale) || 'en');
  const [copied, setCopied] = useState('');

  const titleId = room.snapshot && room.snapshot.title.id;
  useEffect(() => {
    if (!titleId) return;
    api(`/titles/${titleId}/timeline?from=0&to=100000`).then((r) => setTimeline(r.events)).catch(() => {});
  }, [titleId]);
  const eventMap = useMemo(() => Object.fromEntries(timeline.map((e) => [e.id, e])), [timeline]);

  async function changeLocale(l) {
    setLocale(l);
    api('/auth/me/preferences', { method: 'PATCH', body: { subtitleLocale: l } }).catch(() => {});
  }
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1500); } catch (e) { setCopied('Copy failed'); } };

  if (room.status === 'connecting') return <main className="page"><p className="muted">Joining the room…</p></main>;
  if (room.status === 'error') return <main className="page narrow"><div className="alert error">{room.error}</div><Link to="/" className="btn ghost">Back to dashboard</Link></main>;
  if (room.status === 'removed') return <main className="page narrow"><div className="alert error">You were removed from this room by the host.</div><Link to="/" className="btn ghost">Back to dashboard</Link></main>;
  if (room.status === 'ended') {
    const s = room.ended || {};
    return (
      <main className="page narrow">
        <h2>Session ended</h2>
        <div className="card stack">
          <div className="stats-grid">
            <div><strong>{formatTime(s.durationSeconds)}</strong><span className="muted small">Duration</span></div>
            <div><strong>{s.peakConcurrent}</strong><span className="muted small">Peak people</span></div>
            <div><strong>{s.aiQuestions}</strong><span className="muted small">AI questions</span></div>
            <div><strong>{s.triviaCards}</strong><span className="muted small">Trivia cards</span></div>
            <div><strong>{s.chatMessages}</strong><span className="muted small">Chat messages</span></div>
          </div>
        </div>
        <Link to="/" className="btn primary">Back to dashboard</Link>
      </main>
    );
  }

  const { snapshot, isHost } = room;
  const inviteCode = snapshot.room.inviteCode;
  const hostName = (room.participants.find((p) => p.userId === room.hostId) || {}).displayName || 'Host';

  return (
    <main className="room">
      {room.status === 'reconnecting' && <div className="banner warn">Connection lost. Reconnecting…</div>}
      <div className="room-main">
        <div className="row between wrap">
          <div>
            <h2 className="tight">{snapshot.room.name}</h2>
            <span className="muted small">{snapshot.title.name} · host {hostName} · {room.participants.length} watching{room.locked ? ' · 🔒 locked' : ''}</span>
          </div>
          <div className="row gap wrap">
            <label className="inline small">Captions
              <select value={locale} onChange={(e) => changeLocale(e.target.value)}>{LOCALES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
            </label>
            {isHost && inviteCode && (
              <>
                <button className="btn ghost small" onClick={() => copy(inviteCode, 'code')}>{copied === 'code' ? 'Copied!' : `Code ${inviteCode}`}</button>
                <button className="btn ghost small" onClick={() => copy(`${window.location.origin}/join/${inviteCode}`, 'link')}>{copied === 'link' ? 'Copied!' : 'Copy invite link'}</button>
                <button className="btn ghost small" onClick={() => room.send('room.mod.lock', { locked: !room.locked })}>{room.locked ? 'Unlock room' : 'Lock room'}</button>
                <button className="btn danger small" onClick={async () => { if (window.confirm('End the session for everyone?')) await room.send('room.end'); }}>End session</button>
              </>
            )}
            {!isHost && <button className="btn ghost small" onClick={() => nav('/')}>Leave</button>}
          </div>
        </div>
        <SyncPlayer room={room} title={snapshot.title} timeline={timeline} locale={locale} />
        <VotePanel room={room} />
      </div>
      <aside className="side card">
        <div className="tabs">
          {[['chat', 'Chat'], ['ai', 'AI co-pilot'], ['people', `People (${room.participants.length})`]].map(([k, n]) => (
            <button key={k} className={tab === k ? 'tab active' : 'tab'} onClick={() => setTab(k)}>{n}</button>
          ))}
        </div>
        {tab === 'chat' && <ChatPanel room={room} />}
        {tab === 'ai' && <AiPanel room={room} eventMap={eventMap} />}
        {tab === 'people' && <PeoplePanel room={room} />}
      </aside>
    </main>
  );
}
