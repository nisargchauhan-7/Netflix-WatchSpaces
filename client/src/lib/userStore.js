// Small per-user lists kept in this browser: "My list" and watch progress.
// localStorage can be unavailable or full, so every read and write is guarded and the app still works without it.
const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch (e) { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ } };

export const getMyList = (userId) => read(`watchspaces.list.${userId}`, []);
export function toggleMyList(userId, titleId) {
  const list = getMyList(userId);
  const next = list.includes(titleId) ? list.filter((x) => x !== titleId) : [titleId, ...list];
  write(`watchspaces.list.${userId}`, next);
  return next.includes(titleId);
}

const pKey = (userId) => `watchspaces.progress.${userId}`;
export const getAllProgress = (userId) => read(pKey(userId), {});
export const getProgress = (userId, titleId) => getAllProgress(userId)[titleId] || null;
export function saveProgress(userId, titleId, seconds, duration) {
  const all = getAllProgress(userId);
  if (seconds < 5 || seconds > duration - 15) delete all[titleId]; // not started, or finished: nothing to resume
  else all[titleId] = { t: Math.floor(seconds), d: Math.floor(duration), at: Date.now() };
  write(pKey(userId), all);
}

export const getPlayerPrefs = () => read('watchspaces.player', { volume: 1, muted: false, rate: 1 });
export const savePlayerPrefs = (p) => write('watchspaces.player', p);

// Series: which episodes are finished. Playable episodes are marked automatically; for the rest the viewer ticks them off.
export const epKey = (season, number) => `s${season}e${number}`;
const sKey = (userId) => `watchspaces.seen.${userId}`;
export const getSeen = (userId, titleId) => (read(sKey(userId), {})[titleId] || []);
export function setSeen(userId, titleId, key, seen) {
  const all = read(sKey(userId), {});
  const set = new Set(all[titleId] || []);
  if (seen) set.add(key); else set.delete(key);
  all[titleId] = [...set];
  write(sKey(userId), all);
  return all[titleId];
}
export function setSeenMany(userId, titleId, keys, seen) {
  const all = read(sKey(userId), {});
  const set = new Set(all[titleId] || []);
  keys.forEach((k) => (seen ? set.add(k) : set.delete(k)));
  all[titleId] = [...set];
  write(sKey(userId), all);
  return all[titleId];
}
