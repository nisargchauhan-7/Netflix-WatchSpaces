// Production-safe seed: the three authored titles (with timelines) plus the sample catalogue of real titles. No demo users, no fake interactions.
// Safe to run more than once: titles that already exist (same name) are skipped.
require('dotenv').config({ quiet: true });
const { createRepos } = require('../src/repos');
const { titles: authored, series: authoredSeries } = require('../data/titles');
const guides = require('../data/episodes.json');
const catalogue = require('../data/catalogue');
const posters = require('../data/posters.json');
const { posterUrlFromPath } = require('../src/lib/posters');
const { validateTimeline } = require('../src/ai/timelineSchema');

(async () => {
  const repos = await createRepos();
  const current = await repos.titles.list({});
  const existing = new Set(current.map((t) => t.name));
  for (const a of authored) { // databases made before adaptive streams existed get the stream address added
    const row = current.find((t) => t.name === a.name);
    if (row && a.streamUrl && !row.streamUrl) await repos.titles.update(row.id, { streamUrl: a.streamUrl });
  }
  let added = 0;
  for (const a of authored) {
    if (existing.has(a.name)) continue;
    const v = validateTimeline({ events: a.events }, { durationSeconds: a.durationSeconds });
    if (!v.ok) throw new Error(`Timeline for ${a.name} is invalid: ${JSON.stringify(v.errors)}`);
    await repos.titles.create({ name: a.name, description: a.description, durationSeconds: a.durationSeconds, genres: a.genres, year: a.year, kind: 'movie', videoAssetUrl: a.videoAssetUrl, streamUrl: a.streamUrl || '', posterUrl: posterUrlFromPath(posters[a.name]), hasTimeline: true, timeline: v.timeline });
    added += 1;
  }
  for (const a of authoredSeries) {
    if (existing.has(a.name)) continue;
    await repos.titles.create({ name: a.name, description: a.description, durationSeconds: a.durationSeconds, genres: a.genres, year: a.year, kind: 'series', category: a.category || '', videoAssetUrl: '', posterUrl: posterUrlFromPath(posters[a.name]), hasTimeline: false, seasons: a.seasons });
    added += 1;
  }
  for (const c of catalogue) {
    const row = current.find((t) => t.name === c.name); // databases made before categories and episode guides existed
    if (row && (row.category || '') !== (c.category || '')) await repos.titles.update(row.id, { category: c.category || '' });
    if (existing.has(c.name)) continue;
    await repos.titles.create({ name: c.name, description: `${c.kind === 'series' ? 'Series' : 'Film'}, ${c.year}. Catalogue entry for browsing and recommendations; no video attached.`, durationSeconds: c.minutes * 60, genres: c.genres, year: c.year, kind: c.kind, category: c.category || '', videoAssetUrl: '', posterUrl: posterUrlFromPath(posters[c.name]), hasTimeline: false, seasons: (guides[c.name] || {}).seasons || [] });
    added += 1;
  }
  console.log(`Catalog ready: ${added} title(s) added, ${authored.length + authoredSeries.length + catalogue.length - added} already present.`);
  await repos.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
