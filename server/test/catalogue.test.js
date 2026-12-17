const catalogue = require('../data/catalogue');
const { titles: authored } = require('../data/titles');

const GENRES = ['Animation', 'Fantasy', 'Sci-Fi', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Action', 'Romance', 'Family'];

describe('sample catalogue data', () => {
  test('every entry has a name, a plausible year, 1-2 known genres and a runtime', () => {
    catalogue.forEach((c) => {
      expect(c.name.length).toBeGreaterThan(1);
      expect(c.year).toBeGreaterThanOrEqual(1950); expect(c.year).toBeLessThanOrEqual(new Date().getFullYear());
      expect(['movie', 'series']).toContain(c.kind);
      expect(c.genres.length).toBeGreaterThanOrEqual(1); expect(c.genres.length).toBeLessThanOrEqual(2);
      c.genres.forEach((g) => expect(GENRES).toContain(g));
      expect(c.minutes).toBeGreaterThan(0);
    });
  });
  test('names are unique and do not clash with the authored titles', () => {
    const names = [...catalogue.map((c) => c.name), ...authored.map((a) => a.name), ...require('../data/titles').series.map((s) => s.name)];
    expect(new Set(names).size).toBe(names.length);
  });
  test('every genre has enough titles for the recommender to learn from', () => {
    GENRES.forEach((g) => expect(catalogue.filter((c) => c.genres.includes(g)).length).toBeGreaterThanOrEqual(6));
  });
  test('both films and series are present', () => {
    expect(catalogue.some((c) => c.kind === 'series')).toBe(true); expect(catalogue.some((c) => c.kind === 'movie')).toBe(true);
  });
});

describe('authored titles', () => {
  const { titles } = require('../data/titles');
  test('stream addresses, when present, are https HLS playlists, and every title keeps a plain file fallback', () => {
    titles.forEach((t) => {
      expect(t.videoAssetUrl).toMatch(/^https:\/\/.+\.mp4$/);
      if (t.streamUrl) expect(t.streamUrl).toMatch(/^https:\/\/.+\.m3u8$/);
    });
  });
});

describe('categories and series', () => {
  const { series } = require('../data/titles');
  const { summarize, episodesOf } = require('../src/lib/episodes');
  test('anime and cartoon pages have plenty to show, each with films and series', () => {
    ['anime', 'cartoon'].forEach((cat) => {
      const list = catalogue.filter((c) => c.category === cat);
      expect(list.length).toBeGreaterThanOrEqual(15);
      expect(list.some((c) => c.kind === 'series')).toBe(true); expect(list.some((c) => c.kind === 'movie')).toBe(true);
    });
    catalogue.forEach((c) => expect(['', 'anime', 'cartoon']).toContain(c.category));
  });
  test('the playable series has numbered seasons and episodes that each have a video', () => {
    series.forEach((s) => {
      expect(s.kind).toBe('series');
      s.seasons.forEach((se, i) => { expect(se.number).toBe(i + 1); se.episodes.forEach((e, j) => { expect(e.number).toBe(j + 1); expect(e.videoAssetUrl).toMatch(/^https:\/\/.+\.mp4$/); }); });
      expect(summarize(s)).toMatchObject({ seasonCount: 2, episodeCount: 4, playable: true });
      expect(episodesOf(s)[3]).toMatchObject({ season: 2, number: 1 });
    });
  });
  test('a catalogue title with no episode guide is not playable', () => {
    expect(summarize({ name: 'x', seasons: [] })).toEqual({ seasonCount: 0, episodeCount: 0, playable: false });
  });
});
