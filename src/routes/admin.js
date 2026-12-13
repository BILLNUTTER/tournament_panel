'use strict';
const express = require('express');
const mongoose = require('mongoose');
const { Team, Match, Archive } = require('../models');
const F = require('../logic/format');
const SAMPLE_TEAMS = require('../sampleTeams');
const service = require('../service');
const { issueToken, checkCredentials, requireAdmin, rateLimit } = require('../auth');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const adminState = () => service.getState({ admin: true });
const validId = (id) => mongoose.isValidObjectId(id);

router.post(
  '/login',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Wait 15 minutes and try again.' }),
  (req, res) => {
    const { username, password } = req.body || {};
    if (!checkCredentials(username || '', password || '')) {
      return res.status(401).json({ error: 'Wrong username or password.' });
    }
    res.json({ token: issueToken(username) });
  }
);

router.use(requireAdmin);

router.get('/state', wrap(async (req, res) => res.json(await adminState())));

// ---- registrations ---------------------------------------------------------
router.post('/teams/:id/approve', wrap(async (req, res) => {
  if (!validId(req.params.id)) throw service.httpError(404, 'Team not found.');
  const settings = await service.getSettings();
  if (settings.status !== 'registration') throw service.httpError(400, 'The tournament has started. Teams can no longer change.');
  const team = await Team.findById(req.params.id);
  if (!team) throw service.httpError(404, 'Team not found.');
  if (team.status !== 'approved') {
    const approved = await Team.countDocuments({ status: 'approved' });
    if (approved >= settings.requiredTeams) throw service.httpError(400, `You already have ${settings.requiredTeams} approved teams.`);
    team.status = 'approved';
    team.approvedAt = new Date();
    await team.save();
    await service.rebalanceGroups();
  }
  res.json(await adminState());
}));

router.post('/teams/:id/reject', wrap(async (req, res) => {
  if (!validId(req.params.id)) throw service.httpError(404, 'Team not found.');
  const settings = await service.getSettings();
  if (settings.status !== 'registration') throw service.httpError(400, 'The tournament has started. Teams can no longer change.');
  const team = await Team.findById(req.params.id);
  if (!team) throw service.httpError(404, 'Team not found.');
  team.status = 'rejected';
  team.approvedAt = undefined;
  team.group = null;
  await team.save();
  await service.rebalanceGroups();
  res.json(await adminState());
}));

router.delete('/teams/:id', wrap(async (req, res) => {
  if (!validId(req.params.id)) throw service.httpError(404, 'Team not found.');
  const settings = await service.getSettings();
  if (settings.status !== 'registration') throw service.httpError(400, 'The tournament has started. Teams can no longer be removed.');
  await Team.deleteOne({ _id: req.params.id });
  res.json(await adminState());
}));

// ---- sample teams (demo) -----------------------------------------------------------
router.post('/sample-teams', wrap(async (req, res) => {
  const settings = await service.getSettings();
  if (settings.status !== 'registration') throw service.httpError(400, 'Sample teams can only be added before the tournament starts.');
  const wanted = Array.isArray(req.body.codes) ? req.body.codes.map(String) : [];
  const picks = SAMPLE_TEAMS.filter((s) => wanted.includes(s.code));
  if (!picks.length) throw service.httpError(400, 'Tick at least one sample team.');

  const existing = await Team.find({ status: { $in: ['pending', 'approved'] } }).lean();
  const taken = new Set(existing.flatMap((t) => [t.code, t.nameKey]));
  const fresh = picks.filter((s) => !taken.has(s.code) && !taken.has(s.name.toLowerCase()));
  if (!fresh.length) throw service.httpError(400, 'Those teams are already in the tournament.');

  const room = settings.requiredTeams - existing.filter((t) => t.status === 'approved').length;
  if (room <= 0) throw service.httpError(400, `All ${settings.requiredTeams} places are already taken.`);
  if (fresh.length > room) {
    throw service.httpError(400, `Only ${room} places are free. Tick fewer teams, or choose a larger number of teams first.`);
  }

  const base = Date.now();
  await Team.insertMany(
    fresh.map((s, i) => ({
      name: s.name, nameKey: s.name.toLowerCase(), code: s.code, ownerName: 'Sample team', whatsapp: 'sample',
      status: 'approved', approvedAt: new Date(base + i), isSample: true,
    }))
  );
  await service.rebalanceGroups();
  res.json({ ...(await adminState()), sampleAdded: fresh.length });
}));

router.delete('/sample-teams', wrap(async (req, res) => {
  const settings = await service.getSettings();
  if (settings.status !== 'registration') throw service.httpError(400, 'Sample teams can only be removed before the tournament starts. Use "New tournament" instead.');
  await Team.deleteMany({ isSample: true });
  await service.rebalanceGroups();
  res.json(await adminState());
}));

// ---- settings ---------------------------------------------------------------
const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const validName = (n) => n.length >= 3 && n.length <= 60;

router.put('/settings', wrap(async (req, res) => {
  const settings = await service.getSettings();

  if (req.body.tournamentName !== undefined) {
    const name = cleanName(req.body.tournamentName);
    if (!validName(name)) throw service.httpError(400, 'The tournament name must be 3 to 60 characters.');
    settings.tournamentName = name;
  }

  if (req.body.requiredTeams !== undefined) {
    const n = Number(req.body.requiredTeams);
    if (!F.TEAM_OPTIONS.includes(n)) throw service.httpError(400, `Choose an even number of teams from ${F.MIN_TEAMS} to ${F.MAX_TEAMS}.`);
    if (settings.status !== 'registration') throw service.httpError(400, 'The number of teams cannot change after the tournament has started.');
    const approved = await Team.countDocuments({ status: 'approved' });
    if (n < approved) throw service.httpError(400, `You already approved ${approved} teams. Remove some before choosing ${n}.`);
    settings.requiredTeams = n;
  }

  await settings.save();
  await service.rebalanceGroups();
  res.json(await adminState());
}));

router.post('/start', wrap(async (req, res) => {
  await service.startTournament();
  res.json(await adminState());
}));

// ---- scores -----------------------------------------------------------------
function toScore(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return Number.isInteger(n) && n >= 0 && n <= 99 ? n : null;
}

router.put('/matches/:id', wrap(async (req, res) => {
  if (!validId(req.params.id)) throw service.httpError(404, 'Match not found.');
  const match = await Match.findById(req.params.id);
  if (!match) throw service.httpError(404, 'Match not found.');
  if (!match.home || !match.away) throw service.httpError(400, 'The teams for this match are not decided yet.');

  const homeScore = toScore(req.body.homeScore);
  const awayScore = toScore(req.body.awayScore);
  if (homeScore === null || awayScore === null) throw service.httpError(400, 'Enter both scores as whole numbers (0 to 99).');

  let penWinner = null;
  if (match.stage !== 'league' && homeScore === awayScore) {
    penWinner = req.body.penWinner;
    if (!['home', 'away'].includes(penWinner)) {
      throw service.httpError(400, 'Still level after extra time? Knockout matches need a winner: choose who won the penalty shoot-out.');
    }
  }

  match.homeScore = homeScore;
  match.awayScore = awayScore;
  match.penWinner = penWinner;
  match.played = true;
  await match.save();
  await service.recompute();
  res.json(await adminState());
}));

router.post('/matches/:id/clear', wrap(async (req, res) => {
  if (!validId(req.params.id)) throw service.httpError(404, 'Match not found.');
  const match = await Match.findById(req.params.id);
  if (!match) throw service.httpError(404, 'Match not found.');
  match.homeScore = null;
  match.awayScore = null;
  match.penWinner = null;
  match.played = false;
  await match.save();
  await service.recompute();
  res.json(await adminState());
}));

// ---- finish / restart ---------------------------------------------------------
router.post('/new-tournament', wrap(async (req, res) => {
  if (req.body.confirm !== true) throw service.httpError(400, 'Confirmation missing.');
  const name = cleanName(req.body.tournamentName);
  if (!validName(name)) throw service.httpError(400, 'The tournament name must be 3 to 60 characters.');
  const n = Number(req.body.requiredTeams);
  if (!F.TEAM_OPTIONS.includes(n)) throw service.httpError(400, `Choose an even number of teams from ${F.MIN_TEAMS} to ${F.MAX_TEAMS}.`);
  const result = await service.startFresh({ tournamentName: name, requiredTeams: n, keepPrevious: req.body.keepPrevious === true });
  res.json({ ...(await adminState()), archivedPrevious: result.archived });
}));

router.delete('/archives/:id', wrap(async (req, res) => {
  if (!validId(req.params.id)) throw service.httpError(404, 'Saved tournament not found.');
  await Archive.deleteOne({ _id: req.params.id });
  res.json(await adminState());
}));

module.exports = router;
