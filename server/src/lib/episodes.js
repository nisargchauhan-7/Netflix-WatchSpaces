// Helpers for series: seasons hold episodes; an episode with a videoAssetUrl can be played.
const episodesOf = (t) => (Array.isArray(t && t.seasons) ? t.seasons : []).flatMap((s) => (s.episodes || []).map((e) => ({ ...e, season: s.number })));

// What the Browse list needs without sending every episode: counts and whether anything plays.
function summarize(t) {
  const eps = episodesOf(t);
  return { seasonCount: (t.seasons || []).length, episodeCount: eps.length, playable: Boolean(t.videoAssetUrl) || eps.some((e) => e.videoAssetUrl) };
}

module.exports = { episodesOf, summarize };
