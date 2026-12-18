const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';

const posterUrlFromPath = (p) => (typeof p === 'string' && /^\/[A-Za-z0-9._-]+\.(jpg|png)$/.test(p) ? `${POSTER_BASE}${p}` : '');

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const noThe = (s) => norm(s).replace(/^the /, '');
const yearOf = (r) => Number(String(r.release_date || r.first_air_date || '').slice(0, 4)) || null;
const nearYear = (r, year) => Boolean(yearOf(r) && Math.abs(yearOf(r) - year) <= 1);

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