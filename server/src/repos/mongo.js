// Thin Mongoose-backed repositories. Everything returns plain objects with a string `id`.
const mongoose = require('mongoose');
const M = require('../models');

const isOid = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
const idStr = (v) => (v === null || v === undefined ? v : String(v));

function plain(doc) {
  if (!doc) return null;
  const o = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const out = { ...o, id: String(o._id) };
  delete out._id;
  ['titleId', 'hostUserId', 'userId', 'watchSpaceId'].forEach((k) => { if (out[k]) out[k] = idStr(out[k]); });
  ['participantIds', 'bannedUserIds', 'coWatchedWith'].forEach((k) => { if (out[k]) out[k] = out[k].map(idStr); });
  return out;
}
const plains = (arr) => arr.map(plain);

function createMongoRepos() {
  return {
    users: {
      async create(u) { return plain(await M.User.create(u)); },
      async findByEmail(email) { return plain(await M.User.findOne({ email: String(email).toLowerCase() }).lean()); },
      async findById(id) { return isOid(id) ? plain(await M.User.findById(id).lean()) : null; },
      async update(id, patch) { return plain(await M.User.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean()); },
      async count() { return M.User.countDocuments(); },
      async all() { return plains(await M.User.find({}, '-passwordHash -refreshTokenHash').lean()); },
    },
    titles: {
      async list({ genre } = {}) {
        const q = genre ? { genres: genre } : {};
        return plains(await M.Title.find(q, '-timeline').lean());
      },
      async findById(id) { return isOid(id) ? plain(await M.Title.findById(id).lean()) : null; },
      async create(t) { return plain(await M.Title.create(t)); },
      async update(id, patch) { return plain(await M.Title.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean()); },
      async count() { return M.Title.countDocuments(); },
    },
    watchSpaces: {
      async create(w) { return plain(await M.WatchSpace.create(w)); },
      async findById(id) { return isOid(id) ? plain(await M.WatchSpace.findById(id).lean()) : null; },
      async findByInviteCode(code) { return plain(await M.WatchSpace.findOne({ inviteCode: code }).lean()); },
      async update(id, patch) { return plain(await M.WatchSpace.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean()); },
      async addParticipant(id, userId) {
        return plain(await M.WatchSpace.findByIdAndUpdate(id, { $addToSet: { participantIds: userId } }, { new: true }).lean());
      },
      async listForUser(userId) {
        const oid = new mongoose.Types.ObjectId(userId);
        return plains(await M.WatchSpace.find({ $or: [{ hostUserId: oid }, { participantIds: oid }] }).sort({ createdAt: -1 }).limit(50).lean());
      },
      async listAll() { return plains(await M.WatchSpace.find({}).lean()); },
      async listLive() { return plains(await M.WatchSpace.find({ status: { $ne: 'ended' } }).lean()); },
    },
    chat: {
      async insertMany(msgs) { if (msgs.length) await M.ChatMessage.insertMany(msgs); },
      async recent(watchSpaceId, limit = 50) {
        const rows = await M.ChatMessage.find({ watchSpaceId }).sort({ seq: -1, createdAt: -1 }).limit(limit).lean();
        return plains(rows).reverse();
      },
    },
    events: {
      async append(evts) { if (evts.length) await M.SessionEvent.insertMany(evts); },
      async listByWatchSpace(watchSpaceId) {
        return plains(await M.SessionEvent.find({ watchSpaceId }).sort({ at: 1 }).lean());
      },
    },
    interactions: {
      async upsert(i) {
        const set = { watchedSeconds: i.watchedSeconds, completed: i.completed };
        if (i.rating !== undefined && i.rating !== null) set.rating = i.rating;
        if (i.coWatchedWith) set.coWatchedWith = i.coWatchedWith;
        return plain(await M.Interaction.findOneAndUpdate(
          { userId: i.userId, titleId: i.titleId },
          { $set: set, $setOnInsert: {} },
          { upsert: true, new: true },
        ).lean());
      },
      async insertMany(list) { if (list.length) await M.Interaction.insertMany(list, { ordered: false }); },
      async all() { return plains(await M.Interaction.find({}).lean()); },
      async byUser(userId) { return plains(await M.Interaction.find({ userId }).sort({ createdAt: -1 }).lean()); },
      async count() { return M.Interaction.countDocuments(); },
    },
    async ping() {
      if (mongoose.connection.readyState !== 1) throw new Error('database not connected');
      await mongoose.connection.db.admin().ping();
    },
    async close() { await mongoose.disconnect(); },
  };
}

module.exports = { createMongoRepos };
