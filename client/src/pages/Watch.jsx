import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import { formatTime } from '../lib/format.js';
import { epKey, getMyList, getProgress, getSeen, saveProgress, setSeen, toggleMyList } from '../lib/userStore.js';
import SoloPlayer from '../components/SoloPlayer.jsx';
import EpisodeList from '../components/EpisodeList.jsx';
import CreateRoomModal from '../components/CreateRoomModal.jsx';

const THEATER_KEY = 'watchspaces.theater';
const readTheater = () => { try { return localStorage.getItem(THEATER_KEY) === '1'; } catch (e) { return false; } };

export default function Watch() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [title, setTitle] = useState(null);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const [theater, setTheater] = useState(readTheater);
  const [group, setGroup] = useState(false);
  const [inList, setInList] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    setTitle(null); setEvents([]);
    api(`/titles/${id}`).then((r) => {
      if (!r.title.playable) { nav(`/title/${id}`, { replace: true }); return; }
      setTitle(r.title); setInList(getMyList(user.id).includes(r.title.id));
      if (r.title.hasTimeline) api(`/titles/${id}/timeline`).then((t) => setEvents(t.events)).catch(() => {});
    }).catch((e) => setError(e.message));
  }, [id, nav, user.id]);

  const episodes = useMemo(() => (title && title.seasons ? title.seasons.flatMap((s) => s.episodes.map((e) => ({ ...e, season: s.number, key: epKey(s.number, e.number) }))).filter((e) => e.videoAssetUrl) : []), [title]);
  const isSeries = episodes.length > 0 && !title.videoAssetUrl;
  const wantS = Number(params.get('s')); const wantE = Number(params.get('e'));
  const episode = useMemo(() => {
    if (!isSeries) return null;
    const asked = episodes.find((e) => e.season === wantS && e.number === wantE);
    if (asked) return asked;
    const seen = new Set(getSeen(user.id, id));
    return episodes.find((e) => !seen.has(e.key)) || episodes[0];
  }, [isSeries, episodes, wantS, wantE, user.id, id]);
  const key = episode ? episode.key : null;
  const progressKey = key ? `${id}:${key}` : id;
  const startAt = params.get('t') !== null ? Number(params.get('t')) || 0 : (getProgress(user.id, progressKey) || {}).t || 0;

  const playerTitle = useMemo(() => (title ? {
    id: title.id, name: title.name, hasTimeline: title.hasTimeline,
    durationSeconds: episode ? (episode.minutes || 10) * 60 : title.durationSeconds,
    videoAssetUrl: episode ? episode.videoAssetUrl : title.videoAssetUrl, streamUrl: (episode ? episode.streamUrl : title.streamUrl) || '',
  } : null), [title, episode]);

  const idx = episode ? episodes.findIndex((e) => e.key === key) : -1;
  const go = (e) => nav(`/watch/${id}?s=${e.season}&e=${e.number}`);
  const nextEp = idx >= 0 && episodes[idx + 1] ? { label: `S${episodes[idx + 1].season} E${episodes[idx + 1].number} ${episodes[idx + 1].name}`, go: () => go(episodes[idx + 1]) } : null;
  const prevEp = idx > 0 ? { label: '', go: () => go(episodes[idx - 1]) } : null;

  // Resume position stays in this browser; watched time also goes to the server so recommendations can use it.
  const onProgress = useCallback((seconds, duration, ended) => {
    const finished = ended || (duration > 0 && seconds > duration - 15);
    saveProgress(user.id, progressKey, finished ? 0 : seconds, duration);
    if (finished && key) { setSeen(user.id, id, key, true); setVersion((v) => v + 1); }
    if (ended || Math.floor(seconds) % 20 < 5) api('/interactions', { method: 'POST', body: { titleId: id, watchedSeconds: Math.floor(seconds), completed: Boolean(finished) && !key } }).catch(() => {});
  }, [user.id, id, progressKey, key]);

  const toggleTheater = useCallback(() => setTheater((t) => { try { localStorage.setItem(THEATER_KEY, t ? '0' : '1'); } catch (e) { /* ignore */ } return !t; }), []);

  if (error) return <main className="page"><div className="alert error">{error}</div><Link to="/browse" className="btn ghost small">Back to Browse</Link></main>;
  if (!title || !playerTitle) return <main className="page"><p className="muted">Loading…</p></main>;

  const chapters = events.filter((e) => e.type === 'scene');
  const subtitle = episode ? `S${episode.season} E${episode.number} · ${episode.name}` : '';
  const seek = (t) => window.dispatchEvent(new CustomEvent('solo-seek', { detail: t }));
  const about = episode ? episode.overview : (title.description && !/Catalogue entry/.test(title.description) ? title.description : '');

  return (
    <main className={`page watch-page${theater ? ' theater' : ''}`}>
      <div className="watch-grid">
        <div>
          <div className="solo-wrap">
            <SoloPlayer title={playerTitle} subtitle={subtitle} timeline={events} startAt={startAt} locale={user.preferences.subtitleLocale || 'en'} onProgress={onProgress} theater={theater} onTheater={toggleTheater} next={nextEp} prev={prevEp} />
          </div>
          <div className="watch-info">
            <h1>{title.name}{subtitle && <span className="muted"> · {subtitle}</span>}</h1>
            <div className="detail-actions">
              <Link className="btn ghost small" to={`/title/${title.id}`}>Details</Link>
              {title.hasTimeline && <button type="button" className="btn ghost small" onClick={() => setGroup(true)}>👥 Watch with friends</button>}
              <button type="button" className="btn ghost small" aria-pressed={inList} onClick={() => setInList(toggleMyList(user.id, title.id))}>{inList ? '✓ In my list' : '+ My list'}</button>
              <button type="button" className="btn ghost small" onClick={toggleTheater} aria-pressed={theater}>{theater ? 'Default view' : 'Theater mode'}</button>
            </div>
            {about && <p className="detail-about muted">{about}</p>}
            <p className="muted small">Press <kbd>?</kbd> in the player for all keyboard shortcuts.</p>
          </div>
        </div>
        <aside className="watch-side" aria-label={isSeries ? 'Episodes' : 'Chapters'}>
          {isSeries ? (
            <div><h2>Episodes</h2><EpisodeList title={title} userId={user.id} currentKey={key} version={version} compact /></div>
          ) : chapters.length > 0 && (
            <div>
              <h2>Chapters</h2>
              <ul className="plain-list">{chapters.map((c) => <li key={c.id}><button type="button" className="linkish plain" onClick={() => seek(c.ts)}><span className="mono muted">{formatTime(c.ts)}</span> {c.name}</button></li>)}</ul>
            </div>
          )}
        </aside>
      </div>
      {group && <CreateRoomModal title={title} onClose={() => setGroup(false)} />}
    </main>
  );
}
