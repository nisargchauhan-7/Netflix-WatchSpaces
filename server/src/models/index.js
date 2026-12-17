const mongoose = require('mongoose');

const { Schema } = mongoose;
const opts = { timestamps: { createdAt: 'createdAt', updatedAt: false }, versionKey: false };

const User = mongoose.model('User', new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  displayName: { type: String, required: true, trim: true, maxlength: 40 },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['viewer', 'host', 'admin'], default: 'viewer' },
  plan: { type: String, enum: ['free', 'pro', 'studio'], default: 'free' },
  planUpdatedAt: { type: Date },
  stripeCustomerId: { type: String, default: '' },
  stripeSubscriptionId: { type: String, default: '' },
  preferences: {
    subtitleLocale: { type: String, default: 'en' },
    genreAffinity: { type: [String], default: [] },
    onboardingDone: { type: Boolean, default: false },
  },
  refreshTokenHash: { type: String, default: null },
}, opts));

const Title = mongoose.model('Title', new Schema({
  name: { type: String, required: true },
  description: { type: String, default: '' },
  durationSeconds: { type: Number, required: true, min: 1 },
  genres: { type: [String], index: true },
  videoAssetUrl: { type: String, default: '' },
  posterUrl: { type: String, default: '' },
  year: Number,
  kind: { type: String, enum: ['movie', 'series'], default: 'movie' },
  category: { type: String, enum: ['', 'anime', 'cartoon'], default: '' },
  seasons: { type: [mongoose.Schema.Types.Mixed], default: [] }, // [{ number, name, episodes: [{ number, name, minutes, overview, videoAssetUrl?, streamUrl? }] }]
  streamUrl: { type: String, default: '' }, // optional adaptive (HLS) stream with several qualities; videoAssetUrl is the plain file fallback
  hasTimeline: { type: Boolean, default: false },
  subtitleVersion: { type: Number, default: 1 },
  // Embedded: the timeline is read as a whole far more often than partially updated (PRD 7.2.1).
  timeline: { type: [Schema.Types.Mixed], default: [] },
}, opts));

const WatchSpace = mongoose.model('WatchSpace', new Schema({
  name: { type: String, required: true },
  titleId: { type: Schema.Types.ObjectId, ref: 'Title', required: true, index: true },
  hostUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  inviteCode: { type: String, required: true, unique: true },
  privacy: { type: String, enum: ['public', 'invite'], default: 'invite' },
  status: { type: String, enum: ['scheduled', 'live', 'ended'], default: 'scheduled', index: true },
  participantIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  bannedUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  settings: {
    maxParticipants: { type: Number, default: 25, min: 2, max: 50 },
    aiVerbosity: { type: String, enum: ['minimal', 'normal', 'chatty'], default: 'normal' },
    votingEnabled: { type: Boolean, default: true },
    triviaEnabled: { type: Boolean, default: true },
  },
  stats: { type: Schema.Types.Mixed, default: null }, // snapshot written when the session ends
  startedAt: Date,
  endedAt: Date,
}, opts));

const ChatMessage = mongoose.model('ChatMessage', new Schema({
  watchSpaceId: { type: Schema.Types.ObjectId, required: true, index: true },
  userId: { type: Schema.Types.ObjectId, default: null },
  displayName: String,
  type: { type: String, enum: ['chat', 'ai_answer', 'system'], default: 'chat' },
  body: { type: String, required: true },
  seq: Number,
  tsSeconds: Number,
  meta: Schema.Types.Mixed,
}, opts));

const SessionEvent = mongoose.model('SessionEvent', new Schema({
  watchSpaceId: { type: Schema.Types.ObjectId, required: true, index: true },
  type: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, default: null },
  at: { type: Date, required: true },
  meta: Schema.Types.Mixed,
}, { versionKey: false }));

const Interaction = mongoose.model('Interaction', new Schema({
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  titleId: { type: Schema.Types.ObjectId, required: true, index: true },
  watchedSeconds: { type: Number, default: 0 },
  completed: { type: Boolean, default: false },
  rating: { type: Number, min: 1, max: 5, default: null },
  coWatchedWith: [{ type: Schema.Types.ObjectId }],
}, opts));
Interaction.schema.index({ userId: 1, titleId: 1 }, { unique: true });

module.exports = { User, Title, WatchSpace, ChatMessage, SessionEvent, Interaction };
