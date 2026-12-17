import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import TitleCard from '../components/TitleCard.jsx';
import { isPlayable } from '../lib/format.js';

const PAGES = {
  '': { title: 'Browse', lead: 'Open any title to watch alone or start a room with friends.', movies: 'Movies', series: 'Web series' },
  anime: { title: 'Anime', lead: 'Anime series and films. Open one to see its seasons and episodes.', movies: 'Anime films', series: 'Anime series' },
  cartoon: { title: 'Cartoons', lead: 'Cartoon series and animated films for every age.', movies: 'Animated films', series: 'Cartoon series' },
};

const GENRES = ['Animation', 'Fantasy', 'Sci-Fi', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Action', 'Romance', 'Family'];
const PREVIEW = 10;

function matches(t, q) {
  if (!q) return true;
  const hay = `${t.name} ${(t.genres || []).join(' ')} ${t.year || ''} ${t.kind === 'series' ? 'series web series show' : 'movie film'}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export default function Catalog({ category = '' }) {
  const page = PAGES[category] || PAGES[''];
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const genre = params.get('genre') || '';
  const kind = ['movie', 'series'].includes(params.get('type')) ? params.get('type') : 'all';
  const [titles, setTitles] = useState([]);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState({});
  const [all, setAll] = useState([]);

  useEffect(() => { api('/titles').then((r) => setAll(r.titles)).catch((e) => setError(e.message)); }, []);
  useEffect(() => { setTitles(category ? all.filter((t) => t.category === category) : all); setExpanded({}); }, [all, category]);

  const setParam = (key, value) => {
    const next = new URLSearchParams(window.location.search); // read the address itself so a quick second click never works from a stale copy
    if (value && value !== 'all') next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const filtered = titles.filter((t) => matches(t, q) && (!genre || (t.genres || []).includes(genre)) && (kind === 'all' || (t.kind || 'movie') === kind));
  const filtering = Boolean(q || genre || kind !== 'all');
  const clear = () => setParams(new URLSearchParams(), { replace: true });
  const hasTmdb = titles.some((t) => (t.posterUrl || '').includes('image.tmdb.org'));

  const card = (t) => <TitleCard key={t.id} title={t} />;
  const surprise = () => { const pool = titles.length ? titles : []; if (pool.length) nav(`/title/${pool[Math.floor(Math.random() * pool.length)].id}`); };

  const section = (id, heading, note, list, noun) => {
    if (!list.length) return null;
    const open = expanded[id];
    const shown = open ? list : list.slice(0, PREVIEW);
    return (
      <section aria-labelledby={`sec-${id}`} style={{ marginBottom: '2rem' }}>
        <div className="row between wrap gap section-head">
          <div><h2 id={`sec-${id}`}>{heading} <span className="muted count">{list.length}</span></h2>{note && <p className="muted small" style={{ margin: 0 }}>{note}</p>}</div>
          {list.length > PREVIEW && <button type="button" className="btn ghost small" onClick={() => setExpanded({ ...expanded, [id]: !open })}>{open ? 'Show fewer' : `Show all ${list.length} ${noun}`}</button>}
        </div>
        <div className="rail wrap">{shown.map(card)}</div>
      </section>
    );
  };

  const playable = titles.filter((t) => isPlayable(t));
  const movies = titles.filter((t) => !isPlayable(t) && (t.kind || 'movie') === 'movie');
  const series = titles.filter((t) => !isPlayable(t) && t.kind === 'series');

  return (
    <main className="page">
      <div className="page-head">
        <div><h1>{page.title}</h1><p className="muted" style={{ margin: 0 }}>{page.lead}</p></div>
        <button type="button" className="btn ghost small" onClick={surprise} disabled={!titles.length}>Surprise me</button>
      </div>
      <div className="browse-tools">
        <input type="search" value={q} onChange={(e) => setParam('q', e.target.value)} placeholder="Search by title, genre or year" aria-label="Search titles" />
        <select value={genre} onChange={(e) => setParam('genre', e.target.value)} aria-label="Filter by genre">
          <option value="">All genres</option>
          {GENRES.map((g) => <option key={g}>{g}</option>)}
        </select>
        <div className="chips-pick" role="group" aria-label="Type">
          {[['all', 'All'], ['movie', 'Movies'], ['series', category ? 'Series' : 'Web series']].map(([v, n]) => <button key={v} type="button" aria-pressed={kind === v} onClick={() => setParam('type', v)}>{n}</button>)}
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}

      {filtering ? (
        <section aria-live="polite">
          <div className="row between wrap gap section-head">
            <h2>{filtered.length} {filtered.length === 1 ? 'title' : 'titles'}{q ? ` for “${q}”` : ''}</h2>
            <button type="button" className="btn ghost small" onClick={clear}>Clear filters</button>
          </div>
          {filtered.length
            ? <div className="rail wrap">{filtered.map(card)}</div>
            : <div className="empty"><p>Nothing matches your search. Check the spelling, try a genre, or clear the filters.</p></div>}
        </section>
      ) : (
        <>
          {section('watch', 'Watch together', 'These play in the app. Watch alone, or start a room with friends.', playable, 'titles')}
          {section('movies', page.movies, 'Browse-only entries. They feed your recommendations and have no video attached.', movies, 'movies')}
          {section('series', page.series, 'Browse-only entries. They feed your recommendations and have no video attached.', series, 'series')}
          {!titles.length && !error && <p className="muted">Loading titles…</p>}
        </>
      )}
      {hasTmdb && <p className="muted small" style={{ marginTop: '2rem' }}>Posters and title data from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>}
    </main>
  );
}
