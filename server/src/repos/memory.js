// In-memory repositories with the same interface as repos/mongo.js.
// Used for unit tests and for running the demo without a MongoDB instance (STORE=memory).
// NOT a substitute for MongoDB in the real build: data is lost on restart.
const { newId } = require('../utils/ids');

const clone = (o) => (o === null || o === undefined ? o : JSON.parse(JSON.stringify(o)));
const now = () => new Date().toISOString();

function createMemoryRepos() {
  const db = {
    users: new Map(), titles: new Map(), watchSpaces: new Map(),
    chat: [], events: [], interactions: new Map(),
  };

  return {
    _db: db,
    users: {
      async create(u) {
        if ([...db.users.values()].some((x) => x.email === u.email.toLowerCase())) {
          const e = new Error('duplicate'); e.code = 11000; throw e;
        }
        const row = { preferences: { subtitleLocale: 'en', genreAffinity: [] }, role: 'viewer', refreshTokenHash: null, ...clone(u), email: u.email.toLowerCase(), id: newId(), createdAt: now() };
        db.users.set(row.id, row);
        return clone(row);
      },
      async findByEmail(email) { return clone([...db.users.values()].find((u) => u.email === String(email).toLowerCase()) || null); },
      async findById(id) { return clone(db.users.get(id) || null); },
      async update(id, patch) { const r = db.users.get(id); if (!r) return null; Object.assign(r, clone(patch)); return clone(r); },
      async count() { return db.users.size; },
      async all() { return [...db.users.values()].map((u) => { const c = clone(u); delete c.passwordHash; delete c.refreshTokenHash; return c; }); },
    },
    titles: {
      async list({ genre } = {}) {
        return [...db.titles.values()].filter((t) => !genre || t.genres.includes(genre)).map((t) => { const c = clone(t); delete c.timeline; return c; });
      },
      async findById(id) { return clone(db.titles.get(id) || null); },
      async create(t) { const row = { timeline: [], hasTimeline: false, subtitleVersion: 1, ...clone(t), id: newId(), createdAt: now() }; db.titles.set(row.id, row); return clone(row); },
      async update(id, patch) { const r = db.titles.get(id); if (!r) return null; Object.assign(r, clone(patch)); return clone(r); },
      async count() { return db.titles.size; },
    },
    watchSpaces: {
      async create(w) { const row = { participantIds: [], bannedUserIds: [], status: 'scheduled', stats: null, ...clone(w), id: newId(), createdAt: now() }; db.watchSpaces.set(row.id, row); return clone(row); },
      async findById(id) { return clone(db.watchSpaces.get(id) || null); },
      async findByInviteCode(code) { return clone([...db.watchSpaces.values()].find((w) => w.inviteCode === code) || null); },
      async update(id, patch) { const r = db.watchSpaces.get(id); if (!r) return null; Object.assign(r, clone(patch)); return clone(r); },
      async addParticipant(id, userId) { const r = db.watchSpaces.get(id); if (r && !r.participantIds.includes(userId)) r.participantIds.push(userId); return clone(r); },
      async listForUser(userId) {
        return [...db.watchSpaces.values()].filter((w) => w.hostUserId === userId || w.participantIds.includes(userId))
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).map(clone);
      },
      async listAll() { return [...db.watchSpaces.values()].map(clone); },
      async listLive() { return [...db.watchSpaces.values()].filter((w) => w.status !== 'ended').map(clone); },
    },
    chat: {
      async insertMany(msgs) { msgs.forEach((m) => db.chat.push({ ...clone(m), id: newId(), createdAt: now() })); },
      async recent(watchSpaceId, limit = 50) { return clone(db.chat.filter((m) => m.watchSpaceId === watchSpaceId).sort((a, b) => a.seq - b.seq).slice(-limit)); },
    },
    events: {
      async append(evts) { evts.forEach((e) => db.events.push({ ...clone(e), id: newId() })); },
      async listByWatchSpace(watchSpaceId) { return clone(db.events.filter((e) => e.watchSpaceId === watchSpaceId).sort((a, b) => new Date(a.at) - new Date(b.at))); },
    },
    interactions: {
      async upsert(i) {
        const key = `${i.userId}:${i.titleId}`;
        const cur = db.interactions.get(key) || { id: newId(), createdAt: now(), rating: null, coWatchedWith: [] };
        const next = { ...cur, userId: i.userId, titleId: i.titleId, watchedSeconds: i.watchedSeconds, completed: i.completed };
        if (i.rating !== undefined && i.rating !== null) next.rating = i.rating;
        if (i.coWatchedWith) next.coWatchedWith = clone(i.coWatchedWith);
        db.interactions.set(key, next);
        return clone(next);
      },
      async insertMany(list) { list.forEach((i) => db.interactions.set(`${i.userId}:${i.titleId}`, { id: newId(), createdAt: now(), rating: null, coWatchedWith: [], ...clone(i) })); },
      async all() { return clone([...db.interactions.values()]); },
      async byUser(userId) { return clone([...db.interactions.values()].filter((i) => i.userId === userId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))); },
      async count() { return db.interactions.size; },
    },
    async ping() { return true; },
    async close() {},
  };
}

module.exports = { createMemoryRepos };
