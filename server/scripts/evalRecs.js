// Offline evaluation of the recommender on the generated dataset. Prints real measured numbers.
// Two protocols are reported:
//   A) held-out generated set (PRD 1.3): extra likes drawn from each user's taste model that the model never trains on
//   B) leave-out split of the training interactions (stricter: unseen-but-liked titles count as misses)
const { createMemoryRepos } = require('../src/repos/memory');
const { seed } = require('./seedData');
const { train, recommend, evaluate } = require('../src/recs/recommender');

(async () => {
  const repos = createMemoryRepos();
  const { holdout } = await seed(repos, { quiet: true });
  const [interactions, titles] = await Promise.all([repos.interactions.all(), repos.titles.list()]);
  const K = 5;
  const rows = [];
  for (const [label, alpha] of [['content-only', 1], ['collaborative-only', 0], ['hybrid (alpha=0.7, default)', 0.7], ['hybrid (alpha=0.5)', 0.5]]) {
    const model = train(interactions, titles);
    let sum = 0; let users = 0;
    holdout.forEach((truth, uid) => {
      if (truth.size < K) return; // Precision@5 is only attainable if at least 5 held-out likes exist
      const recs = recommend(model, uid, K, { alpha });
      sum += recs.filter((r) => truth.has(r.titleId)).length / K; users += 1;
    });
    const b = evaluate(interactions, titles, { k: K, alpha });
    rows.push({ model: label, 'A: held-out P@5': Number((sum / users).toFixed(3)), 'A users': users, 'B: split P@5': Number(b.precisionAtK.toFixed(3)), 'B users': b.usersEvaluated });
  }
  console.table(rows);
  console.log('Target (PRD 1.3): Precision@5 >= 0.6 against a held-out interaction set you generate (protocol A).');
})();
