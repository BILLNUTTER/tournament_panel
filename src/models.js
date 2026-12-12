'use strict';
const mongoose = require('mongoose');
const { Schema } = mongoose;

const settingsSchema = new Schema(
  {
    key: { type: String, default: 'main', unique: true },
    tournamentName: { type: String, required: true },
    status: { type: String, enum: ['registration', 'running', 'completed'], default: 'registration' },
    requiredTeams: { type: Number, required: true },
    startedAt: Date,
    completedAt: Date,
  },
  { timestamps: true }
);

const teamSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true, index: true },
    code: { type: String, required: true, uppercase: true, index: true },
    ownerName: { type: String, required: true, trim: true },
    whatsapp: { type: String, required: true, index: true },
    countryIso: { type: String, default: null },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    approvedAt: Date,
    isSample: { type: Boolean, default: false },
    group: { type: Number, default: null }, // league-phase group index (0 = Group A), set automatically on approval
  },
  { timestamps: true }
);

const matchSchema = new Schema({
  stage: { type: String, enum: ['league', 'playoff', 'qf', 'sf', 'final'], required: true },
  round: { type: Number, default: 0 },
  order: { type: Number, default: 0 },
  slot: { type: String, required: true, unique: true },
  group: { type: Number, default: null },
  home: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
  away: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
  homeScore: { type: Number, default: null },
  awayScore: { type: Number, default: null },
  penWinner: { type: String, enum: ['home', 'away'], default: null },
  played: { type: Boolean, default: false },
});

const archiveSchema = new Schema(
  {
    name: { type: String, required: true },
    championName: { type: String, default: null },
    teamCount: { type: Number, default: 0 },
    snapshot: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

module.exports = {
  Archive: mongoose.models.Archive || mongoose.model('Archive', archiveSchema),
  Settings: mongoose.models.Settings || mongoose.model('Settings', settingsSchema),
  Team: mongoose.models.Team || mongoose.model('Team', teamSchema),
  Match: mongoose.models.Match || mongoose.model('Match', matchSchema),
};
