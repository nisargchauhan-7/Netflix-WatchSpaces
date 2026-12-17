import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatTime } from '../lib/format.js';
import { epKey, getProgress, getSeen, setSeen, setSeenMany } from '../lib/userStore.js';

// Seasons and episodes of a series, with what has been watched and what is left.
// Episodes that have video link to the player and are ticked off automatically when finished; for the rest the viewer ticks them off.
export default function EpisodeList({ title, userId, currentKey, version = 0, compact = false }) {
  const seasons = title.seasons || [];
  const [seasonNo, setSeasonNo] = useState(() => { const m = /^s(\d+)e/.exec(currentKey || ''); return m ? Number(m[1]) : (seasons[0] || {}).number; });
  const [, setTick] = useState(0);
  const seen = new Set(getSeen(userId, title.id));
  const all = useMemo(() => seasons.flatMap((s) => s.episodes.map((e) => ({ ...e, season: s.number, key: epKey(s.number, e.number) }))), [seasons]);
  if (!seasons.length) return null;
  const season = seasons.find((s) => s.number === seasonNo) || seasons[0];
  const inSeason = all.filter((e) => e.season === season.number);
  const watchedAll = all.filter((e) => seen.has(e.key)).length;
  const watchedSeason = inSeason.filter((e) => seen.has(e.key)).length;
  const next = all.find((e) => !seen.has(e.key));
  const toggle = (e) => { setSeen(userId, title.id, e.key, !seen.has(e.key)); setTick((t) => t + 1); };
  const markSeason = (on) => { setSeenMany(userId, title.id, inSeason.map((e) => e.key), on); setTick((t) => t + 1); };
  const link = (e) => `/watch/${title.id}?s=${e.season}&e=${e.number}`;

  return (
    <div className="episodes" data-version={version}>
      <div className="series-summary">
        <strong>{watchedAll} of {all.length} watched</strong>
        <span className="muted">{all.length - watchedAll} remaining</span>
        <span className="meter" aria-hidden="true"><i style={{ width: `${all.length ? (watchedAll / all.length) * 100 : 0}%` }} /></span>
      </div>
      {seasons.length > 1 && (
        <div className="season-tabs chips-pick" role="group" aria-label="Season">
          {seasons.map((s) => <button key={s.number} type="button" aria-pressed={s.number === season.number} onClick={() => setSeasonNo(s.number)}>{compact ? `S${s.number}` : (s.name || `Season ${s.number}`)}</button>)}
        </div>
      )}
      <div className="row between wrap gap" style={{ marginBottom: '.5rem' }}>
        <span className="muted small">{season.name || `Season ${season.number}`}: {watchedSeason} of {inSeason.length} watched</span>
        <button type="button" className="btn ghost small" onClick={() => markSeason(watchedSeason < inSeason.length)}>{watchedSeason < inSeason.length ? 'Mark season watched' : 'Mark season unwatched'}</button>
      </div>
      <ul className="ep-list">
        {inSeason.map((e) => {
          const prog = getProgress(userId, `${title.id}:${e.key}`);
          const done = seen.has(e.key);
          const body = (
            <>
              <span className="ep-num">{e.number}</span>
              <span className="ep-body">
                <strong>{e.name}</strong>
                <span className="muted small">{e.minutes ? `${e.minutes}m` : ''}{e.videoAssetUrl ? '' : ''}</span>
                {!compact && e.overview && <p className="muted small">{e.overview}</p>}
                {prog && !done && <span className="ep-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (prog.t / prog.d) * 100)}%` }} /></span>}
              </span>
            </>
          );
          return (
            <li key={e.key} className={`ep-row${e.key === currentKey ? ' is-now' : ''}`} aria-current={e.key === currentKey ? 'true' : undefined}>
              {e.videoAssetUrl ? <Link to={link(e)} className="ep-link" style={{ display: 'flex', gap: '.7rem', flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }} aria-label={`Play season ${e.season} episode ${e.number}, ${e.name}`}>{body}</Link> : <div style={{ display: 'flex', gap: '.7rem', flex: 1, minWidth: 0 }}>{body}</div>}
              <button type="button" className={`ep-state ${done ? 'done' : prog ? 'part' : ''}`} aria-pressed={done} aria-label={`${done ? 'Watched' : 'Not watched'}: episode ${e.number}. Click to change`} onClick={() => toggle(e)}>
                {done ? '✓ Watched' : prog ? `${formatTime(prog.t)} in` : 'Mark watched'}
              </button>
            </li>
          );
        })}
      </ul>
      {next && !compact && <p className="muted small" style={{ marginTop: '.8rem' }}>Next up: Season {next.season}, episode {next.number}, {next.name}.</p>}
    </div>
  );
}
