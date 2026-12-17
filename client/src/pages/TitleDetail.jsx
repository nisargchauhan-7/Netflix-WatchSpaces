import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import { formatDuration, formatTime, isPlayable } from '../lib/format.js';
import { epKey, getMyList, getProgress, getSeen, toggleMyList } from '../lib/userStore.js';
import EpisodeList from '../components/EpisodeList.jsx';
import { Poster } from '../components/TitleCard.jsx';
import TitleCard from '../components/TitleCard.jsx';
import CreateRoomModal from '../components/CreateRoomModal.jsx';

function RateStars({ titleId }) {
  const [value, setValue] = useState(0);
  const [note, setNote] = useState('');
  const rate = async (n) => {
    setValue(n); setNote('');
    try { await api('/interactions', { method: 'POST', body: { titleId, rating: n } }); setNote('Saved. Your recommendations will use it.'); } catch (e) { setNote(e.message); }
  };
  return (
    <div className="stack" style={{ gap: '.3rem' }}>
      <div className="stars" role="group" aria-label="Rate this title">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={value >= n} className={value >= n ? 'on' : ''} onClick={() => rate(n)}>★</button>)}
      </div>
      {note && <span className="muted small" role="status">{note}</span>}
    </div>
  );
}

export default function TitleDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [title, setTitle] = useState(null);
  const [all, setAll] = useState([]);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const [inList, setInList] = useState(false);
  const [group, setGroup] = useState(false);
  const progress = title ? getProgress(user.id, title.id) : null;

  useEffect(() => {
    setTitle(null); setError(''); setEvents([]);
    api(`/titles/${id}`).then((r) => { setTitle(r.title); setInList(getMyList(user.id).includes(r.title.id)); if (r.title.hasTimeline) api(`/titles/${id}/timeline`).then((t) => setEvents(t.events)).catch(() => {}); }).catch((e) => setError(e.message));
    api('/titles').then((r) => setAll(r.titles)).catch(() => {});
  }, [id, user.id]);

  useEffect(() => { if (title && params.get('group') === '1') { if (title.hasTimeline) setGroup(true); } }, [title, params]);

  const similar = useMemo(() => {
    if (!title) return [];
    const mine = new Set(title.genres || []);
    return all.filter((t) => t.id !== title.id && (t.kind || 'movie') === (title.kind || 'movie'))
      .map((t) => ({ t, n: (t.genres || []).filter((g) => mine.has(g)).length })).filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n || Math.abs((a.t.year || 0) - (title.year || 0)) - Math.abs((b.t.year || 0) - (title.year || 0))).slice(0, 10).map((x) => x.t);
  }, [all, title]);

  if (error) return <main className="page"><div className="alert error">{error}</div><Link to="/browse" className="btn ghost small">Back to Browse</Link></main>;
  if (!title) return <main className="page"><p className="muted">Loading…</p></main>;

  const playable = isPlayable(title);
  const isSeries = title.kind === 'series';
  const seasons = title.seasons || [];
  const eps = seasons.flatMap((s) => s.episodes.map((e) => ({ ...e, season: s.number, key: epKey(s.number, e.number) })));
  const seen = new Set(getSeen(user.id, title.id));
  const nextEp = eps.find((e) => e.videoAssetUrl && !seen.has(e.key));
  const chapters = events.filter((e) => e.type === 'scene');
  const characters = events.filter((e) => e.type === 'character');
  const about = title.description && !/Catalogue entry/.test(title.description) ? title.description : '';
  const watchGroup = () => setGroup(true);
  const kindLabel = title.kind === 'series' ? 'Web series' : 'Movie';

  return (
    <main className="page detail">
      <button type="button" className="btn ghost small" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/browse'))}>← Back</button>
      <section className="detail-hero">
        <div className="detail-backdrop" aria-hidden="true"><Poster title={title} /></div>
        <div className="detail-poster"><Poster title={title} /></div>
        <div className="detail-info">
          <h1>{title.name}</h1>
          <p className="detail-meta">
            <span>{kindLabel}</span>{title.year && <span>{title.year}</span>}
            <span>{title.kind === 'series' ? `${formatDuration(title.durationSeconds)} per episode` : formatDuration(title.durationSeconds)}</span>
            {title.hasTimeline && <span className="pill">AI co-pilot</span>}
          </p>
          <div className="chips">{(title.genres || []).map((g) => <Link key={g} className="chip" to={`/browse?genre=${encodeURIComponent(g)}`}>{g}</Link>)}</div>
          {about && <p className="detail-about">{about}</p>}
          <div className="detail-actions">
            {playable ? (
              isSeries ? (
                <Link className="btn primary" to={nextEp ? `/watch/${title.id}?s=${nextEp.season}&e=${nextEp.number}` : `/watch/${title.id}`}>{seen.size ? `▶ Continue with S${(nextEp || eps[0]).season} E${(nextEp || eps[0]).number}` : '▶ Watch'}</Link>
              ) : (
                <>
                  <Link className="btn primary" to={`/watch/${title.id}`}>{progress ? `▶ Resume at ${formatTime(progress.t)}` : '▶ Watch'}</Link>
                  {progress && <Link className="btn ghost" to={`/watch/${title.id}?t=0`}>Start over</Link>}
                </>
              )
            ) : <button type="button" className="btn primary" disabled>▶ Watch</button>}
            <button type="button" className="btn ghost" onClick={watchGroup} disabled={!title.hasTimeline}>👥 Watch with friends</button>
            <button type="button" className="btn ghost" aria-pressed={inList} onClick={() => setInList(toggleMyList(user.id, title.id))}>{inList ? '✓ In my list' : '+ My list'}</button>
          </div>
          {!playable && <p className="muted small">This title has no video in the demo library, so it is browse-only. The open-licence titles (Big Buck Bunny, Sintel, Elephants Dream, Blender Open Movies) play here.</p>}
          {playable && !title.hasTimeline && <p className="muted small">Group rooms need an AI timeline. An admin can add one.</p>}
          <div><span className="muted small">Your rating</span><RateStars titleId={title.id} /></div>
        </div>
      </section>

      {isSeries && (
        <section aria-labelledby="eps-h">
          <h2 id="eps-h">Seasons and episodes</h2>
          {seasons.length ? <EpisodeList title={title} userId={user.id} /> : (
            <div className="empty"><p>No episode list is stored for this series yet. An admin can fetch it with <code>npm run posters -- --apply</code> (needs a TMDB key).</p></div>
          )}
          {seasons.length > 0 && !playable && <p className="muted small">These episodes have no video here, so tick them off yourself to keep track of what you have seen.</p>}
        </section>
      )}

      {(chapters.length > 0 || characters.length > 0) && (
        <section className="detail-cols">
          {chapters.length > 0 && (
            <div>
              <h2>Chapters</h2>
              <ul className="plain-list">
                {chapters.map((c) => <li key={c.id}><Link to={`/watch/${title.id}?t=${c.ts}`}><span className="mono muted">{formatTime(c.ts)}</span> {c.name}</Link></li>)}
              </ul>
            </div>
          )}
          {characters.length > 0 && (
            <div>
              <h2>Characters</h2>
              <ul className="plain-list">
                {characters.map((c) => <li key={c.id}><strong>{c.name}</strong><span className="muted small"> {c.text}</span></li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      {similar.length > 0 && (
        <section>
          <h2>More like this</h2>
          <div className="rail">{similar.map((t) => <TitleCard key={t.id} title={t} />)}</div>
        </section>
      )}
      {group && <CreateRoomModal title={title} onClose={() => setGroup(false)} />}
    </main>
  );
}
