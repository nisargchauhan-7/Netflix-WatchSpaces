// Hybrid recommender: content-based (genre profile) + item-item collaborative filtering
// + a small co-watch boost. Pure functions: train(interactions, titles) -> model; recommend(model, userId, n).

const LIKE_THRESHOLD = 0.7;

// Implicit/explicit affinity in [0,1].
function affinity(i, duration) {
  if (i.rating) return i.rating / 5;
  const ratio = duration ? Math.min(1, (i.watchedSeconds || 0) / duration) : (i.completed ? 1 : 0.3);
  return Math.min(1, 0.2 + 0.6 * ratio + (i.completed ? 0.1 : 0));
}

function cosine(a, b) {
  let dot = 0; let na = 0; let nb = 0;
  a.forEach((v, k) => { na += v * v; if (b.has(k)) dot += v * b.get(k); });
  b.forEach((v) => { nb += v * v; });
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function train(interactions, titles, { genreAffinity = {} } = {}) {
  const titleById = new Map(titles.map((t) => [t.id, t]));
  const userItems = new Map(); // userId -> Map(titleId -> affinity)
  const itemUsers = new Map(); // titleId -> Map(userId -> affinity)
  const coWatch = new Map(); // userId -> Set(userIds)
  interactions.forEach((i) => {
    const t = titleById.get(i.titleId); if (!t) return;
    const a = affinity(i, t.durationSeconds);
    if (!userItems.has(i.userId)) userItems.set(i.userId, new Map());
    userItems.get(i.userId).set(i.titleId, a);
    if (!itemUsers.has(i.titleId)) itemUsers.set(i.titleId, new Map());
    itemUsers.get(i.titleId).set(i.userId, a);
    (i.coWatchedWith || []).forEach((o) => { if (!coWatch.has(i.userId)) coWatch.set(i.userId, new Set()); coWatch.get(i.userId).add(o); });
  });
  // Item-item similarity from implicit "likes" (affinity >= LIKE_THRESHOLD): cosine of binary like-vectors,
  // i.e. |A∩B| / sqrt(|A||B|). Using likes only keeps disliked titles from making items look similar.
  const likers = new Map();
  itemUsers.forEach((users, tid) => { likers.set(tid, new Set([...users].filter(([, a]) => a >= LIKE_THRESHOLD).map(([u]) => u))); });
  const sim = new Map();
  const items = [...likers.keys()];
  items.forEach((a) => {
    const row = new Map(); const A = likers.get(a);
    items.forEach((b) => {
      if (a === b) return;
      const B = likers.get(b); let inter = 0;
      A.forEach((u) => { if (B.has(u)) inter += 1; });
      if (inter) row.set(b, inter / Math.sqrt(A.size * B.size));
    });
    sim.set(a, row);
  });
  const genreVec = (t) => new Map(t.genres.map((g) => [g, 1]));
  return { titleById, userItems, itemUsers, coWatch, sim, genreVec, genreAffinity, trainedAt: new Date().toISOString(), interactionCount: interactions.length };
}

function userGenreProfile(model, userId) {
  const prof = new Map();
  const items = model.userItems.get(userId);
  if (items) items.forEach((a, tid) => {
    const t = model.titleById.get(tid);
    t.genres.forEach((g) => prof.set(g, (prof.get(g) || 0) + (a - 0.5))); // centre so disliked titles push away
  });
  (model.genreAffinity[userId] || []).forEach((g) => prof.set(g, (prof.get(g) || 0) + 0.8)); // cold-start prior
  return prof;
}

function recommend(model, userId, n = 5, { alpha = 0.7, excludeSeen = true } = {}) {
  const seen = model.userItems.get(userId) || new Map();
  const liked = [...seen].filter(([, a]) => a >= LIKE_THRESHOLD).map(([tid]) => tid);
  const profile = userGenreProfile(model, userId);
  const hasHistory = liked.length > 0;
  const friends = model.coWatch.get(userId) || new Set();
  const rows = [];
  model.titleById.forEach((t, tid) => {
    if (excludeSeen && seen.has(tid)) return;
    // Content-based: cosine(user genre profile, title genres), clipped at 0.
    const content = Math.max(0, cosine(profile, model.genreVec(t)));
    // Collaborative: mean similarity between this title and the titles the user liked.
    let cf = 0;
    liked.forEach((sid) => { cf += (model.sim.get(sid) || new Map()).get(tid) || 0; });
    cf = liked.length ? cf / liked.length : 0;
    // Co-watch: do people this user has watched with like this title?
    let cw = 0;
    if (friends.size) { const users = model.itemUsers.get(tid); if (users) { let c = 0; friends.forEach((f) => { if ((users.get(f) || 0) >= LIKE_THRESHOLD) c += 1; }); cw = Math.min(1, c / 2); } }
    rows.push({ tid, content, cf, cw });
  });
  // Scale CF to [0,1] per request so the two signals are comparable before blending.
  const maxCf = Math.max(1e-9, ...rows.map((r) => r.cf));
  const w = hasHistory ? alpha : 1; // brand-new users: pure content / genre prior
  return rows
    .map((r) => ({ titleId: r.tid, score: w * r.content + (1 - w) * (r.cf / maxCf) + 0.1 * r.cw, parts: { content: r.content, cf: r.cf / maxCf, coWatch: r.cw } }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (a.titleId < b.titleId ? -1 : 1))
    .slice(0, n);
}

// Offline evaluation: hold out each user's last half of liked interactions, train on the rest,
// and measure Precision@k of the top-k unseen recommendations against the held-out likes.
// Protocol note: Precision@k can only reach 1.0 if at least k items are held out, so each evaluated
// user must have >= k held-out liked items (holdFraction of their likes, never fewer than minHeld).
function evaluate(interactions, titles, { k = 5, alpha = 0.7, holdFraction = 0.5, minHeld = k } = {}) {
  const titleById = new Map(titles.map((t) => [t.id, t]));
  const byUser = new Map();
  interactions.forEach((i) => { if (!byUser.has(i.userId)) byUser.set(i.userId, []); byUser.get(i.userId).push(i); });
  const held = new Set(); const heldByUser = new Map();
  byUser.forEach((list, uid) => {
    const liked = list.filter((i) => titleById.has(i.titleId) && affinity(i, titleById.get(i.titleId).durationSeconds) >= LIKE_THRESHOLD);
    const take = Math.floor(liked.length * holdFraction);
    if (take < minHeld) return; // user has too few likes to evaluate Precision@k fairly
    const hs = liked.slice(-take);
    hs.forEach((i) => held.add(i)); heldByUser.set(uid, new Set(hs.map((i) => i.titleId)));
  });
  const model = train(interactions.filter((i) => !held.has(i)), titles);
  let sum = 0; let users = 0;
  heldByUser.forEach((truth, uid) => {
    const recs = recommend(model, uid, k, { alpha });
    if (!recs.length) return;
    sum += recs.filter((r) => truth.has(r.titleId)).length / k;
    users += 1;
  });
  return { precisionAtK: users ? sum / users : 0, k, usersEvaluated: users, heldOutInteractions: held.size, trainInteractions: interactions.length - held.size };
}

module.exports = { train, recommend, evaluate, affinity, LIKE_THRESHOLD };
