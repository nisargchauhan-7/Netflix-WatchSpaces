// Helpers for poster images from TMDB (themoviedb.org). Only a small path such as "/abc123.jpg" is stored;
// the full address is built here. Images are loaded by the visitor's browser straight from TMDB's image server.
const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';

const posterUrlFromPath = (p) => (typeof p === 'string' && /^\/[A-Za-z0-9._-]+\.(jpg|png)$/.test(p) ? `${POSTER_BASE}${p}` : '');

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const noThe = (s) => norm(s).replace(/^the /, '');
const yearOf = (r) => Number(String(r.release_date || r.first_air_date || '').slice(0, 4)) || null;
const nearYear = (r, year) => Boolean(yearOf(r) && Math.abs(yearOf(r) - year) <= 1);

// Picks the TMDB search result that is clearly the same title. Returns null rather than guessing,
// so a wrong poster never appears on a title: unmatched titles keep their generated gradient.
//   1. same name (ignoring case, punctuation and a leading "The"), and a release year within one year when we know it;
//   2. when TMDB adds a subtitle ("Demon Slayer" vs "Demon Slayer: Kimetsu no Yaiba"), the year must match as well.
function pickResult(results, name, year) {
  const withPoster = (Array.isArray(results) ? results : []).filter((r) => r && r.poster_path);
  const want = noThe(name);
  const same = withPoster.filter((r) => noThe(r.title || r.name) === want);
  if (same.length) {
    const close = year ? same.find((r) => nearYear(r, year)) : null;
    return close || (year ? null : same[0]);
  }
  if (!year) return null;
  const lead = String(name || '').trim().toLowerCase();
  return withPoster.find((r) => { const t = String(r.title || r.name || '').toLowerCase(); return nearYear(r, year) && (t.startsWith(`${lead}:`) || t.startsWith(`${lead} -`)); }) || null;
}

module.exports = { POSTER_BASE, posterUrlFromPath, pickResult, norm };
