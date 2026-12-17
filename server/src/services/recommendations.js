const { train, recommend } = require('../recs/recommender');

// Lazily retrains when new interaction data has been recorded (batch retrain, no redeploy needed).
function createRecommendationService(repos) {
  let model = null; let dirty = true; let training = null;

  async function ensureModel() {
    if (model && !dirty) return model;
    if (training) return training;
    training = (async () => {
      const [interactions, titles, users] = await Promise.all([repos.interactions.all(), repos.titles.list(), repos.users.all()]);
      const genreAffinity = Object.fromEntries(users.map((u) => [u.id, (u.preferences && u.preferences.genreAffinity) || []]));
      model = train(interactions, titles, { genreAffinity });
      dirty = false;
      return model;
    })();
    try { return await training; } finally { training = null; }
  }

  return {
    markDirty() { dirty = true; },
    async retrain() { dirty = true; const m = await ensureModel(); return { trainedAt: m.trainedAt, interactions: m.interactionCount }; },
    async forUser(userId, n = 10) {
      const m = await ensureModel();
      const recs = recommend(m, userId, n);
      return recs.map((r) => {
        const t = m.titleById.get(r.titleId);
        const why = r.parts.cf >= r.parts.content ? 'Viewers with similar taste liked this' : `Because you like ${t.genres.slice(0, 2).join(' & ')}`;
        return { title: { id: t.id, name: t.name, genres: t.genres, posterUrl: t.posterUrl, durationSeconds: t.durationSeconds, hasTimeline: t.hasTimeline, year: t.year }, score: Number(r.score.toFixed(4)), why };
      });
    },
    status: () => ({ trained: Boolean(model), dirty, trainedAt: model && model.trainedAt }),
  };
}

module.exports = { createRecommendationService };
