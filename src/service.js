'use strict';
const config = require('./config');
const { Settings, Team, Match, Archive } = require('./models');
const F = require('./logic/format');
const T = require('./logic/tournament');
const { generateLeagueFixtures } = require('./logic/fixtures');
const { buildState } = require('./logic/state');

const plainTeam = (t) => ({
  id: String(t._id), name: t.name, code: t.code, ownerName: t.ownerName, whatsapp: t.whatsapp,
  status: t.status, approvedAt: t.approvedAt, createdAt: t.createdAt, isSample: !!t.isSample,
});
const plainMatch = (m) => ({
  id: String(m._id), stage: m.stage, round: m.round, order: m.order, slot: m.slot,
  home: m.home ? String(m.home) : null, away: m.away ? String(m.away) : null,
  homeScore: m.homeScore ?? null, awayScore: m.awayScore ?? null,
  penWinner: m.penWinner || null, played: !!m.played,
});

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

async function getSettings() {
  let s = await Settings.findOne({ key: 'main' });
  if (!s) {
    s = await Settings.create({
      key: 'main',
      tournamentName: config.defaultTournamentName,
      requiredTeams: config.requiredTeams, // only the starting value; the admin chooses it afterwards
    });
  }
  return s;
}

async function getArchiveList() {
  const list = await Archive.find().select('name championName teamCount createdAt').sort({ createdAt: -1 }).lean();
  return list.map((a) => ({
    id: String(a._id), name: a.name, championName: a.championName, teamCount: a.teamCount, savedAt: a.createdAt,
  }));
}

async function getState({ admin = false } = {}) {
  const [settings, teams, matches, archives] = await Promise.all([
    getSettings(),
    Team.find().lean(),
    Match.find().lean(),
    getArchiveList(),
  ]);
  const state = buildState({
    settings: settings.toObject(),
    teams: teams.map(plainTeam),
    matches: matches.map(plainMatch),
    admin,
  });
  state.archives = archives;
  return state;
}

/** Re-derives knockout teams from the current results and updates the tournament status. */
async function recompute() {
  const settings = await getSettings();
  if (settings.status === 'registration') return;

  const [teamDocs, matchDocs] = await Promise.all([Team.find({ status: 'approved' }).lean(), Match.find().lean()]);
  const roster = teamDocs
    .map(plainTeam)
    .sort((a, b) => new Date(a.approvedAt || a.createdAt) - new Date(b.approvedAt || b.createdAt))
    .map((t, i) => ({ id: t.id, order: i }));
  const matches = matchDocs.map(plainMatch);
  const league = matches.filter((m) => m.stage === 'league');

  const standings = T.computeStandings(roster, league);
  const patches = T.planKnockout(matches, standings, T.isLeagueComplete(league));
  for (const p of patches) {
    await Match.updateOne(
      { slot: p.slot },
      { $set: { home: p.home, away: p.away, homeScore: null, awayScore: null, penWinner: null, played: false } }
    );
  }

  const final = matches.find((m) => m.stage === 'final');
  const patchedFinal = patches.find((p) => p.slot === 'F');
  const done = !!(final && !patchedFinal && T.winnerOf(final));
  const next = done ? 'completed' : 'running';
  if (settings.status !== next) {
    settings.status = next;
    settings.completedAt = done ? new Date() : undefined;
    await settings.save();
  }
}

async function startTournament() {
  const settings = await getSettings();
  if (settings.status !== 'registration') throw httpError(400, 'The tournament has already started.');
  const approved = await Team.find({ status: 'approved' }).sort({ approvedAt: 1 }).lean();
  if (approved.length !== settings.requiredTeams) {
    throw httpError(400, `You need exactly ${settings.requiredTeams} approved teams to start (you have ${approved.length}).`);
  }
  await Match.deleteMany({});

  const fixtures = generateLeagueFixtures(approved.map((t) => String(t._id)), F.LEAGUE_MATCHES);
  const docs = fixtures.map((f) => ({
    stage: 'league', round: f.round, order: f.order, slot: `L${f.round}-${f.order}`, home: f.home, away: f.away,
  }));
  for (const slot of F.SLOT_ORDER) {
    docs.push({ stage: F.SLOT_DEFS[slot].stage, round: 0, order: F.SLOT_DEFS[slot].order, slot, home: null, away: null });
  }
  await Match.insertMany(docs);

  settings.status = 'running';
  settings.startedAt = new Date();
  settings.completedAt = undefined;
  await settings.save();
}

/** Saves the current tournament (public data only, no phone numbers) to history. */
async function archiveCurrent() {
  const state = await getState();
  delete state.archives;
  const champ = state.teams.find((t) => t.id === state.tournament.championId);
  await Archive.create({
    name: state.tournament.name,
    championName: champ ? champ.name : null,
    teamCount: state.teams.length,
    snapshot: state,
  });
}

/** Starts a fresh tournament. The old one is saved to history first when keepPrevious is true. */
async function startFresh({ tournamentName, requiredTeams, keepPrevious }) {
  const settings = await getSettings();
  let archived = false;
  if (keepPrevious && settings.status !== 'registration') {
    await archiveCurrent();
    archived = true;
  }
  await Promise.all([Match.deleteMany({}), Team.deleteMany({})]);
  settings.status = 'registration';
  settings.tournamentName = tournamentName;
  settings.requiredTeams = requiredTeams || settings.requiredTeams;
  settings.startedAt = undefined;
  settings.completedAt = undefined;
  await settings.save();
  return { archived };
}

module.exports = { getSettings, getState, getArchiveList, recompute, startTournament, startFresh, httpError };
