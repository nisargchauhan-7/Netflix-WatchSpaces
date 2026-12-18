const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch (e) { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { } };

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
  if (seconds < 5 || seconds > duration - 15) delete all[titleId];
  else all[titleId] = { t: Math.floor(seconds), d: Math.floor(duration), at: Date.now() };
  write(pKey(userId), all);
}

export const getPlayerPrefs = () => read('watchspaces.player', { volume: 1, muted: false, rate: 1 });
export const savePlayerPrefs = (p) => write('watchspaces.player', p);