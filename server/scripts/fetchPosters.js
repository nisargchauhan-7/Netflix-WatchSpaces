// Fetches poster paths AND series episode guides (seasons and episode names) for the sample catalogue from TMDB and saves them in
// data/posters.json and data/episodes.json.
// Needs a free TMDB account: https://www.themoviedb.org/settings/api  (copy the "API Key", or the "API Read Access Token").
//
//   TMDB_API_KEY=your_key node scripts/fetchPosters.js            # writes data/posters.json
//   TMDB_API_KEY=your_key node scripts/fetchPosters.js --apply    # also updates titles already in the database
//
// Titles with no clear match are listed at the end and keep their generated gradient. Nothing is guessed.
// TMDB terms: show the attribution line (the Browse page does) and do not claim TMDB endorses this product.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { titles: authored } = require('../data/titles');
const catalogue = [...authored.map((a) => ({ name: a.name, year: a.year, kind: 'movie' })), ...require('../data/catalogue')];
const { pickResult, posterUrlFromPath } = require('../src/lib/posters');

// Optional fixes for titles TMDB lists under another name or year: { "Tom and Jerry": { "name": "...", "year": 1975 } }
let aliases = {};
try { aliases = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/posterAliases.json'), 'utf8')); } catch (e) { /* none */ }
const lookup = (c) => ({ kind: c.kind, name: (aliases[c.name] || {}).name || c.name, year: (aliases[c.name] || {}).year || c.year });

const FILE = path.join(__dirname, '../data/posters.json');
const EP_FILE = path.join(__dirname, '../data/episodes.json');
const KEY = (process.env.TMDB_API_KEY || '').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(pathAndQuery, extra = {}) {
  const q = new URLSearchParams({ language: 'en-US', ...extra });
  const headers = { accept: 'application/json' };
  if (KEY.length > 40) headers.authorization = `Bearer ${KEY}`; else q.set('api_key', KEY);
  const res = await fetch(`${process.env.TMDB_BASE || 'https://api.themoviedb.org/3'}${pathAndQuery}?${q}`, { headers });
  if (res.status === 401) throw new Error('TMDB rejected the key (401). Copy the API Key from themoviedb.org/settings/api.');
  if (!res.ok) throw new Error(`TMDB answered ${res.status} for ${pathAndQuery}`);
  return res.json();
}

// Seasons and episode names for one series (season 0, the specials, is left out).
async function episodeGuide(tvId) {
  const show = await get(`/tv/${tvId}`);
  const seasons = [];
  for (const s of (show.seasons || []).filter((x) => x.season_number > 0).slice(0, 25)) {
    const detail = await get(`/tv/${tvId}/season/${s.season_number}`);
    const episodes = (detail.episodes || []).slice(0, 60).map((e) => ({ number: e.episode_number, name: String(e.name || `Episode ${e.episode_number}`).slice(0, 120), minutes: e.runtime || undefined, overview: String(e.overview || '').slice(0, 220) }));
    if (episodes.length) seasons.push({ number: s.season_number, name: s.name || `Season ${s.season_number}`, episodes });
    await sleep(120);
  }
  return { seasons };
}

async function tmdb(kind, name, year) {
  const type = kind === 'series' ? 'tv' : 'movie';
  const q = new URLSearchParams({ query: name, include_adult: 'false', language: 'en-US' });
  if (year) q.set(kind === 'series' ? 'first_air_date_year' : 'year', String(year));
  const headers = { accept: 'application/json' };
  if (KEY.length > 40) headers.authorization = `Bearer ${KEY}`; else q.set('api_key', KEY);
  const res = await fetch(`${process.env.TMDB_BASE || 'https://api.themoviedb.org/3'}/search/${type}?${q}`, { headers });
  if (res.status === 401) throw new Error('TMDB rejected the key (401). Copy the API Key from themoviedb.org/settings/api.');
  if (!res.ok) throw new Error(`TMDB answered ${res.status} for "${name}"`);
  return (await res.json()).results;
}

(async () => {
  if (!KEY) throw new Error('Set TMDB_API_KEY first. Free key: https://www.themoviedb.org/settings/api');
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { /* first run */ }
  const missed = [];
  for (const c of catalogue) {
    if (saved[c.name]) continue;
    const w = lookup(c);
    let r = pickResult(await tmdb(w.kind, w.name, w.year), w.name, w.year);
    if (!r) r = pickResult(await tmdb(w.kind, w.name, null), w.name, w.year);
    if (r) saved[c.name] = r.poster_path; else missed.push(c.name);
    await sleep(120);
  }
  // episode guides for series
  let guides = {};
  try { guides = JSON.parse(fs.readFileSync(EP_FILE, 'utf8')); } catch (e) { /* first run */ }
  const noGuide = [];
  for (const c of catalogue.filter((x) => x.kind === 'series' && !x.seasons && !guides[x.name])) {
    const w = lookup(c);
    let r = pickResult(await tmdb('series', w.name, w.year), w.name, w.year);
    if (!r) r = pickResult(await tmdb('series', w.name, null), w.name, w.year);
    if (!r) { noGuide.push(c.name); continue; }
    try { guides[c.name] = await episodeGuide(r.id); } catch (e) { if (/401/.test(e.message)) throw e; noGuide.push(c.name); }
    await sleep(120);
  }
  try { fs.writeFileSync(EP_FILE, `${JSON.stringify(guides)}\n`); console.log(`Saved episode guides for ${Object.keys(guides).length} series to data/episodes.json`); }
  catch (e) { console.warn(`Could not write ${EP_FILE} (${e.code}).`); }
  if (noGuide.length) console.log(`No episode guide: ${noGuide.join(', ')}`);
  const sorted = Object.fromEntries(Object.entries(saved).sort(([a], [b]) => a.localeCompare(b)));
  try { fs.writeFileSync(FILE, `${JSON.stringify(sorted, null, 2)}\n`); console.log(`Saved ${Object.keys(sorted).length} poster paths to data/posters.json`); }
  catch (e) { console.warn(`Could not write ${FILE} (${e.code}). Posters are still applied to the database if you used --apply.`); }
  if (missed.length) console.log(`No clear match (kept gradient): ${missed.join(', ')}`);

  if (process.argv.includes('--apply')) {
    const { createRepos } = require('../src/repos');
    const repos = await createRepos();
    let n = 0;
    for (const t of await repos.titles.list({})) {
      const url = posterUrlFromPath(sorted[t.name]);
      const patch = {};
      if (url && t.posterUrl !== url) patch.posterUrl = url;
      if (guides[t.name] && !(t.seasons || []).length) patch.seasons = guides[t.name].seasons;
      if (Object.keys(patch).length) { await repos.titles.update(t.id, patch); n += 1; }
    }
    console.log(`Updated ${n} title(s) in the database.`);
    await repos.close();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
