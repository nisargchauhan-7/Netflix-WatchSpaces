import { getSession, saveSession } from './api.js';

export const ROOM_LIMIT = { free: 8, pro: 25, studio: 50 };
export const PLAN_NAME = { free: 'Free', pro: 'Pro', studio: 'Studio' };
export const roomLimit = (user) => (user.role === 'admin' ? 50 : ROOM_LIMIT[user.plan] || 8);

export function applyUser(user) {
  const s = getSession();
  if (s) saveSession({ ...s, user });
}