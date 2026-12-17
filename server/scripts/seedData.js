// Seed: three authored test titles + a sample catalogue of real titles + demo users + a SYNTHETIC interaction
// dataset (generated, deterministic) used to train and evaluate the recommender.
const bcrypt = require('bcryptjs');
const { titles: authored, series: authoredSeries } = require('../data/titles');
const guides = require('../data/episodes.json');
const catalogue = require('../data/catalogue');
const posters = require('../data/posters.json');
const { posterUrlFromPath } = require('../src/lib/posters');
const { validateTimeline } = require('../src/ai/timelineSchema');

function rng(seed) { // mulberry32: deterministic so evaluation numbers are reproducible
  let a = seed;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const GENRES = ['Animation', 'Fantasy', 'Sci-Fi', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Action', 'Romance', 'Family'];

async function seed(repos, { quiet = false, syntheticUsers = 80, seedValue = 42, demoPassword = process.env.SEED_DEMO_PASSWORD || 'Password123!' } = {}) {
  if ((await repos.titles.count()) > 0) { if (!quiet) console.log('Seed skipped: data already present'); return { skipped: true }; }
  const rand = rng(seedValue);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const created = [];

  for (const a of authored) {
    const v = validateTimeline({ events: a.events }, { durationSeconds: a.durationSeconds });
    if (!v.ok) throw new Error(`Seed timeline for ${a.name} is invalid: ${JSON.stringify(v.errors)}`);
    created.push(await repos.titles.create({ name: a.name, description: a.description, durationSeconds: a.durationSeconds, genres: a.genres, year: a.year, kind: 'movie', videoAssetUrl: a.videoAssetUrl, streamUrl: a.streamUrl || '', posterUrl: posterUrlFromPath(posters[a.name]), hasTimeline: true, timeline: v.timeline }));
  }
  for (const a of authoredSeries) {
    created.push(await repos.titles.create({ name: a.name, description: a.description, durationSeconds: a.durationSeconds, genres: a.genres, year: a.year, kind: 'series', category: a.category || '', videoAssetUrl: '', posterUrl: posterUrlFromPath(posters[a.name]), hasTimeline: false, seasons: a.seasons }));
  }
  // Catalogue entries of real titles (no video): they give browsing and the recommender a realistic item pool.
  for (const c of catalogue) {
    created.push(await repos.titles.create({ name: c.name, description: `${c.kind === 'series' ? 'Series' : 'Film'}, ${c.year}. Catalogue entry for browsing and recommendations; no video attached.`, durationSeconds: c.minutes * 60, genres: c.genres, year: c.year, kind: c.kind, category: c.category || '', videoAssetUrl: '', posterUrl: posterUrlFromPath(posters[c.name]), hasTimeline: false, seasons: (guides[c.name] || {}).seasons || [] }));
  }

  const demoHash = await bcrypt.hash(demoPassword, 10);
  const demo = {};
  for (const [email, name, role, genres, plan = 'free'] of [
    ['admin@watchspaces.dev', 'Admin Alex', 'admin', [], 'studio'],
    ['host@watchspaces.dev', 'Host Harper', 'host', ['Animation', 'Fantasy'], 'studio'],
    ['viewer@watchspaces.dev', 'Viewer Vic', 'viewer', ['Comedy']],
    ['viewer2@watchspaces.dev', 'Viewer Sam', 'viewer', ['Sci-Fi']],
  ]) demo[email] = await repos.users.create({ email, displayName: name, passwordHash: demoHash, role, plan, preferences: { subtitleLocale: 'en', genreAffinity: genres } });

  const synthHash = await bcrypt.hash(`synthetic-${seedValue}`, 4);
  const interactions = [];
  const holdout = new Map(); // userId -> Set(titleId): extra likes the model never sees (for offline evaluation)
  const sample = (fav, count, exclude) => { // draws titles using the user's latent taste: 75% from favourite genres
    const chosen = new Set(); let guard = 0;
    while (chosen.size < count && guard < 500) {
      guard += 1;
      const wantFav = rand() < 0.75;
      const pool = created.filter((t) => t.genres.some((g) => fav.includes(g)) === wantFav && !exclude.has(t.id));
      if (pool.length) chosen.add(pick(pool).id);
    }
    return [...chosen].map((tid) => {
      const t = created.find((x) => x.id === tid);
      const likes = t.genres.some((g) => fav.includes(g));
      const rating = likes ? (rand() < 0.8 ? 4 + Math.floor(rand() * 2) : 3) : (rand() < 0.8 ? 1 + Math.floor(rand() * 3) : 4);
      const completed = rating >= 4 ? rand() < 0.85 : rand() < 0.15;
      return { titleId: tid, rating, completed, watchedSeconds: Math.round(t.durationSeconds * (completed ? 1 : 0.2 + rand() * 0.5)), coWatchedWith: [] };
    });
  };
  for (let u = 1; u <= syntheticUsers; u += 1) {
    const fav = [pick(GENRES), pick(GENRES)];
    const user = await repos.users.create({ email: `synthetic${String(u).padStart(2, '0')}@example.com`, displayName: `Synthetic ${u}`, passwordHash: synthHash, role: 'viewer', preferences: { subtitleLocale: 'en', genreAffinity: [] } });
    const train = sample(fav, 18 + Math.floor(rand() * 13), new Set());
    train.forEach((i) => interactions.push({ userId: user.id, ...i }));
    // held-out set: further titles this user would watch, never inserted into the database
    const later = sample(fav, 10, new Set(train.map((i) => i.titleId)));
    holdout.set(user.id, new Set(later.filter((i) => i.rating >= 4).map((i) => i.titleId)));
  }
  // A few demo-user interactions so their rails are not empty on first login.
  [['viewer@watchspaces.dev', ['Comedy']], ['viewer2@watchspaces.dev', ['Sci-Fi']], ['host@watchspaces.dev', ['Animation']]].forEach(([email, gs]) => {
    created.filter((t) => t.genres.some((g) => gs.includes(g)) && !t.hasTimeline).slice(0, 4).forEach((t) => {
      interactions.push({ userId: demo[email].id, titleId: t.id, rating: 5, completed: true, watchedSeconds: t.durationSeconds, coWatchedWith: [] });
    });
  });
  await repos.interactions.insertMany(interactions);
  if (!quiet) console.log(`Seeded ${created.length} titles (3 with video+timeline), ${syntheticUsers + 4} users, ${interactions.length} interactions.`);
  return { titles: created, demo, interactions: interactions.length, holdout };
}

module.exports = { seed };
