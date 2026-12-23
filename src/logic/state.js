'use strict';
const F = require('./format');
const T = require('./tournament');
const SAMPLE_TEAMS = require('../sampleTeams');

function compareMatches(a, b) {
  return (
    F.stageIndex(a.stage) - F.stageIndex(b.stage) ||
    (a.round || 0) - (b.round || 0) ||
    (a.order || 0) - (b.order || 0)
  );
}

/**
 * Pure function: plain database rows in, the JSON the website needs out.
 * `admin: true` adds the full registration list (with WhatsApp numbers).
 */
function buildState({ settings, teams, matches, admin = false, now = new Date() }) {
  const approved = teams
    .filter((t) => t.status === 'approved')
    .sort(
      (a, b) =>
        new Date(a.approvedAt || a.createdAt || 0) - new Date(b.approvedAt || b.createdAt || 0) ||
        a.name.localeCompare(b.name)
    );
  const roster = approved.map((t, i) => ({
    id: t.id, name: t.name, code: t.code, order: i, group: Number.isInteger(t.group) ? t.group : null,
    phone: t.isSample ? null : t.whatsapp || null, countryIso: t.isSample ? null : t.countryIso || null,
  }));
  const groupCount = Math.max(1, Math.round(settings.requiredTeams / F.GROUP_SIZE));

  const started = settings.status !== 'registration';
  const ms = matches
    .map((m) => ({
      ...m,
      home: m.home || null,
      away: m.away || null,
      homeScore: m.homeScore ?? null,
      awayScore: m.awayScore ?? null,
      penWinner: m.penWinner || null,
    }))
    .sort(compareMatches);

  const league = ms.filter((m) => m.stage === 'league');
  const seedRows = T.computeStandings(roster, league); // group stage only: decides who qualifies
  const standings = T.computeOverallTable(roster, ms, seedRows); // main table: keeps counting through the knockouts
  const seedRank = Object.fromEntries(seedRows.map((r) => [r.teamId, r.rank]));
  const groupTables = T.computeGroupStandings(roster, league, groupCount);
  const groupOf = Object.fromEntries(roster.map((t) => [t.id, t.group]));
  const leagueDone = T.isLeagueComplete(league);
  const ctx = { started, leagueDone, standings, matches: ms };

  // Group stage still running: colours show where each place would lead (top 4 / playoffs / out).
  // Once it is over: still in the tournament, eliminated, or champions.
  const tableZone = (r) => {
    if (!started) return null;
    if (!leagueDone) return F.zoneFor(r.rank);
    const code = T.teamStatus(r.teamId, ctx).code;
    return code === 'out' ? 'out' : code === 'champion' ? 'champ' : 'alive';
  };

  const finalMatch = ms.find((m) => m.stage === 'final');
  const championId = finalMatch ? T.winnerOf(finalMatch) : null;
  const rounds = league.reduce((mx, m) => Math.max(mx, m.round || 0), 0);

  const out = {
    tournament: {
      name: settings.tournamentName,
      status: settings.status,
      requiredTeams: settings.requiredTeams,
      approvedCount: approved.length,
      registrationOpen: settings.status === 'registration' && approved.length < settings.requiredTeams,
      demo: approved.some((t) => t.isSample),
      groupCount,
      groupSize: F.GROUP_SIZE,
      leagueRounds: rounds,
      leagueTotal: league.length,
      leagueDone,
      championId,
      teamOptions: F.TEAM_OPTIONS,
      directSpots: F.DIRECT,
      playoffLast: F.PLAYOFF_LAST,
    },
    teams: roster.map((t) => ({
      id: t.id, name: t.name, code: t.code, group: t.group, phone: t.phone, countryIso: t.countryIso,
      groupName: t.group === null ? null : F.groupName(t.group), status: T.teamStatus(t.id, ctx),
    })),
    groups: groupTables.map((rows, g) => ({
      index: g,
      name: F.groupName(g),
      standings: rows.map((r) => ({
        teamId: r.teamId, rank: r.rank, played: r.played, won: r.won, drawn: r.drawn, lost: r.lost,
        gf: r.gf, ga: r.ga, gd: r.gd, points: r.points, form: r.form.slice(-5),
      })),
    })),
    standings: standings.map((r) => ({
      teamId: r.teamId, rank: r.rank, group: groupOf[r.teamId], played: r.played, won: r.won, drawn: r.drawn, lost: r.lost,
      gf: r.gf, ga: r.ga, gd: r.gd, points: r.points, seed: seedRank[r.teamId], zone: tableZone(r), form: r.form.slice(-5),
    })),
    matches: ms.map((m) => {
      const def = F.SLOT_DEFS[m.slot];
      return {
        id: m.id, stage: m.stage, round: m.round || 0, order: m.order || 0, slot: m.slot,
        group: Number.isInteger(m.group) ? m.group : null,
        groupName: Number.isInteger(m.group) ? F.groupName(m.group) : null,
        home: m.home, away: m.away, homeScore: m.homeScore, awayScore: m.awayScore,
        penWinner: m.penWinner, played: T.isPlayed(m), winner: T.winnerOf(m),
        homeLabel: def ? F.sourceLabel(def.home) : null,
        awayLabel: def ? F.sourceLabel(def.away) : null,
      };
    }),
    updatedAt: now.toISOString(),
  };

  if (admin) {
    out.registrations = teams
      .slice()
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .map((t) => ({
        id: t.id, name: t.name, code: t.code, ownerName: t.ownerName, whatsapp: t.whatsapp,
        status: t.status, createdAt: t.createdAt, isSample: !!t.isSample, countryIso: t.countryIso || null,
        groupName: t.status === 'approved' && Number.isInteger(t.group) ? F.groupName(t.group) : null,
      }));
    out.sampleTeams = SAMPLE_TEAMS.map((s) => ({
      ...s,
      added: teams.some((t) => t.isSample && t.code === s.code && t.status === 'approved'),
    }));
  }
  return out;
}

module.exports = { buildState };
