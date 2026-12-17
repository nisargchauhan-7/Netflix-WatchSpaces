import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatTime } from '../lib/format.js';
import TitleCard from '../components/TitleCard.jsx';
import Stars from '../components/Stars.jsx';
import { useAuth } from '../auth.jsx';
import { getAllProgress, getMyList } from '../lib/userStore.js';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [catalogue, setCatalogue] = useState([]);

  const load = useCallback(() => api('/dashboard').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); api('/titles').then((r) => setCatalogue(r.titles)).catch(() => {}); }, [load]);
  const byId = useMemo(() => new Map(catalogue.map((t) => [t.id, t])), [catalogue]);
  // Progress keys are a title id, or "titleId:s1e2" for one episode of a series.
  const resume = useMemo(() => Object.entries(getAllProgress(user.id)).sort((a, b) => b[1].at - a[1].at).map(([key, p]) => {
    const [id, ep] = key.split(':'); const m = ep && /^s(\d+)e(\d+)$/.exec(ep);
    return { key, title: byId.get(id), p, season: m ? m[1] : null, episode: m ? m[2] : null };
  }).filter((x) => x.title), [byId, user.id]);
  const myList = useMemo(() => getMyList(user.id).map((id) => byId.get(id)).filter(Boolean), [byId, user.id]);

  async function rate(titleId, rating) {
    await api('/interactions', { method: 'POST', body: { titleId, rating } });
    load(); // the recommendation rail refreshes from the new interaction data
  }

  if (error) return <main className="page"><div className="alert error">{error}</div></main>;
  if (!data) return <main className="page"><p className="muted">Loading your dashboard…</p></main>;

  const watchable = data.quickRejoin.length > 0;
  return (
    <main className="page">
      <div className="page-head">
        <h1>Hello, {user.displayName.split(' ')[0]}</h1>
        <div className="row gap"><Link to="/join" className="btn">Join with a code</Link><Link to="/browse" className="btn primary">Open a room</Link></div>
      </div>
      {resume.length > 0 && (
        <section>
          <h2>Continue watching</h2>
          <div className="rail">{resume.map(({ key, title, p, season, episode }) => (
            <TitleCard key={key} title={title} subtitle={`${season ? `S${season} E${episode} · ` : ''}${formatTime(p.t)} of ${formatTime(p.d)}`}>
              <div className="solo-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, (p.t / p.d) * 100)}%` }} /></div>
              <Link className="btn primary small" to={season ? `/watch/${title.id}?s=${season}&e=${episode}` : `/watch/${title.id}`}>Resume</Link>
            </TitleCard>
          ))}</div>
        </section>
      )}
      {myList.length > 0 && (
        <section>
          <h2>My list</h2>
          <div className="rail">{myList.map((t) => <TitleCard key={t.id} title={t} />)}</div>
        </section>
      )}
      {watchable && (
        <section>
          <h2>Quick rejoin</h2>
          <div className="row wrap gap">
            {data.quickRejoin.map((w) => (
              <Link key={w.id} to={`/room/${w.id}`} className="card rejoin">
                <strong>{w.name}</strong>
                <span className="muted small">{w.titleName} · {w.live ? 'live now' : 'waiting'}{w.isHost ? ' · you host' : ''}</span>
                {w.inviteCode && <span className="code">{w.inviteCode}</span>}
                <span className="btn primary small">Rejoin</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {data.upcoming.length > 0 && (
        <section>
          <h2>Your rooms (not started)</h2>
          <div className="row wrap gap">
            {data.upcoming.map((w) => (
              <Link key={w.id} to={`/room/${w.id}`} className="card rejoin">
                <strong>{w.name}</strong>
                <span className="muted small">{w.titleName}</span>
                {w.inviteCode && <span className="code">{w.inviteCode}</span>}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2>Recommended for you</h2>
        {data.recommendations.length === 0 && <div className="empty">Rate a few titles, or pick favourite genres in <Link to="/settings" style={{ color: 'var(--accent)' }}>Settings</Link>, to get recommendations.</div>}
        <div className="rail">
          {data.recommendations.map((r) => (
            <TitleCard key={r.title.id} title={r.title} subtitle={r.why}>
              <Stars onRate={(n) => rate(r.title.id, n)} />
            </TitleCard>
          ))}
        </div>
      </section>

      <section>
        <h2>Recently watched</h2>
        {data.recentlyWatched.length === 0 && <div className="empty">Nothing yet. Join a room with an invite code and it will show up here.</div>}
        <div className="rail">
          {data.recentlyWatched.map((r) => (r.title ? (
            <TitleCard key={r.title.id} title={r.title} subtitle={r.completed ? 'Completed' : `Watched ${formatTime(r.watchedSeconds)}`}>
              <Stars value={r.rating || 0} onRate={(n) => rate(r.title.id, n)} />
            </TitleCard>
          ) : null))}
        </div>
      </section>

      <section>
        <h2>Past watch spaces</h2>
        {data.pastSessions.length === 0 && <div className="empty">Finished rooms and their numbers will appear here.</div>}
        <div className="table-wrap">
          {data.pastSessions.length > 0 && (
            <table>
              <thead><tr><th>Room</th><th>Title</th><th>Duration</th><th>Peak people</th><th>AI questions</th><th>Trivia cards</th><th>Chat messages</th></tr></thead>
              <tbody>
                {data.pastSessions.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td><td>{s.titleName}</td>
                    <td>{s.stats ? formatTime(s.stats.durationSeconds) : '–'}</td>
                    <td>{s.stats ? s.stats.peakConcurrent : '–'}</td>
                    <td>{s.stats ? s.stats.aiQuestions : '–'}</td>
                    <td>{s.stats ? s.stats.triviaCards : '–'}</td>
                    <td>{s.stats ? s.stats.chatMessages : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </main>
  );
}
