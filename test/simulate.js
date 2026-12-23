'use strict';
// Runs whole tournaments in memory (no database) to check the rules.  Usage: npm test
const assert = require('assert');
const F = require('../src/logic/format');
const T = require('../src/logic/tournament');
const { generateGroupFixtures } = require('../src/logic/fixtures');
const { assignGroups } = require('../src/logic/groups');
const { buildState } = require('../src/logic/state');
const SAMPLE = require('../src/sampleTeams');

const rnd = (n) => Math.floor(Math.random() * n);

// ---- team counts ------------------------------------------------------------
assert.deepStrictEqual(F.TEAM_OPTIONS, [15, 20, 25, 30, 35, 40]);
console.log('ok  selectable team counts (groups of 5):', F.TEAM_OPTIONS.join(', '));

// ---- automatic group assignment -------------------------------------------------
for (let run = 0; run < 100; run++) {
  const n = 20, gc = 4;
  const teams = Array.from({ length: n }, (_, i) => ({ id: `t${i}`, group: null }));
  // teams are approved one by one, as the admin works through registrations
  let assigned = new Map();
  for (let i = 1; i <= n; i++) {
    assigned = assignGroups(teams.slice(0, i).map((t) => ({ id: t.id, group: assigned.get(t.id) ?? null })), gc, 5);
    const counts = new Array(gc).fill(0);
    assigned.forEach((g) => counts[g]++);
    assert(Math.max(...counts) - Math.min(...counts) <= 1, 'groups fill evenly as teams are approved');
  }
  const counts = new Array(gc).fill(0);
  assigned.forEach((g) => counts[g]++);
  assert(counts.every((c) => c === 5), 'every group ends with exactly 5 teams');
}
// removing a team and shrinking the number of groups re-balances
const first = assignGroups(Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, group: null })), 4, 5);
const smaller = assignGroups([...first].slice(0, 15).map(([id, group]) => ({ id, group })), 3, 5);
const sizes = [0, 0, 0]; smaller.forEach((g) => sizes[g]++);
assert.deepStrictEqual(sizes, [5, 5, 5]);
console.log('ok  groups assigned automatically on approval, always filled evenly (4 groups of 5 for 20 teams)');

// ---- group fixtures ---------------------------------------------------------------
for (const n of F.TEAM_OPTIONS) {
  const gc = n / 5;
  const ids = Array.from({ length: n }, (_, i) => `x${i}`);
  const map = assignGroups(ids.map((id) => ({ id, group: null })), gc, 5);
  const groups = Array.from({ length: gc }, (_, g) => ids.filter((id) => map.get(id) === g));
  const fx = generateGroupFixtures(groups);
  assert.strictEqual(fx.length, gc * 10, `${n} teams: 10 matches per group`);
  const opp = {}, home = {}, away = {}, perRound = {}, orders = new Set();
  for (const m of fx) {
    assert.strictEqual(map.get(m.home), map.get(m.away), 'only teams of the same group meet');
    assert.strictEqual(map.get(m.home), m.group);
    (opp[m.home] ||= new Set()).add(m.away);
    (opp[m.away] ||= new Set()).add(m.home);
    home[m.home] = (home[m.home] || 0) + 1;
    away[m.away] = (away[m.away] || 0) + 1;
    perRound[`${m.round}:${m.home}`] = (perRound[`${m.round}:${m.home}`] || 0) + 1;
    perRound[`${m.round}:${m.away}`] = (perRound[`${m.round}:${m.away}`] || 0) + 1;
    assert(!orders.has(`${m.round}-${m.order}`), 'unique order inside a matchday');
    orders.add(`${m.round}-${m.order}`);
  }
  ids.forEach((id) => {
    assert.strictEqual(opp[id].size, 4, 'each team plays 4 different opponents');
    assert.strictEqual(home[id], 2); assert.strictEqual(away[id], 2);
  });
  assert(Object.values(perRound).every((c) => c === 1), 'at most one match per team per matchday');
  assert.strictEqual(Math.max(...fx.map((m) => m.round)), 5, '5 matchdays');
}
console.log('ok  fixtures: each team plays the 4 others in its group once, 2 home / 2 away, over 5 matchdays (all sizes)');

// ---- helpers to play a whole tournament -----------------------------------------------
function build(n) {
  const teams = Array.from({ length: n }, (_, i) => ({
    id: `t${i + 1}`, name: `Team ${i + 1}`, code: `T${String(i + 1).padStart(2, '0')}`,
    status: 'approved', approvedAt: new Date(2026, 0, 1, 0, i), createdAt: new Date(2026, 0, 1, 0, i), group: null,
  }));
  const gc = n / 5;
  const map = assignGroups(teams.map((t) => ({ id: t.id, group: null })), gc, 5);
  teams.forEach((t) => (t.group = map.get(t.id)));
  const groups = Array.from({ length: gc }, (_, g) => teams.filter((t) => t.group === g).map((t) => t.id));
  let id = 0;
  const matches = generateGroupFixtures(groups).map((f) => ({
    id: `m${++id}`, stage: 'league', group: f.group, slot: `G${f.group + 1}-${f.round}-${f.order}`, round: f.round, order: f.order,
    home: f.home, away: f.away, homeScore: null, awayScore: null, penWinner: null, played: false,
  }));
  for (const s of F.SLOT_ORDER) {
    matches.push({ id: `m${++id}`, stage: F.SLOT_DEFS[s].stage, group: null, slot: s, round: 0, order: F.SLOT_DEFS[s].order, home: null, away: null, homeScore: null, awayScore: null, penWinner: null, played: false });
  }
  return { teams, matches };
}
function replan({ teams, matches }) {
  const roster = teams.map((t, i) => ({ id: t.id, order: i }));
  const league = matches.filter((m) => m.stage === 'league');
  const standings = T.computeStandings(roster, league);
  T.planKnockout(matches, standings, T.isLeagueComplete(league)).forEach((p) =>
    Object.assign(matches.find((m) => m.slot === p.slot), { home: p.home, away: p.away, homeScore: null, awayScore: null, played: false, penWinner: null }));
  return standings;
}
function play(m, hs = rnd(4), as = rnd(4)) {
  Object.assign(m, { homeScore: hs, awayScore: as, played: true, penWinner: m.stage !== 'league' && hs === as ? (rnd(2) ? 'home' : 'away') : null });
}

// ---- full 20-team tournament -----------------------------------------------------------
{
  const t = build(20);
  const slot = (s) => t.matches.find((m) => m.slot === s);
  replan(t);
  assert(t.matches.filter((m) => m.stage !== 'league').every((m) => !m.home && !m.away));
  const league = t.matches.filter((m) => m.stage === 'league');
  assert.strictEqual(league.length, 40, '4 groups x 10 matches');
  league.slice(0, -1).forEach((m) => play(m));
  replan(t);
  assert(t.matches.filter((m) => m.stage !== 'league').every((m) => !m.home && !m.away), 'nothing qualifies before the last group match');
  play(league[league.length - 1]);
  const standings = replan(t);
  assert.strictEqual(standings.every((r) => r.played === 4), true, 'every team played exactly 4 matches');
  const seed = (n) => standings[n - 1].teamId;
  assert.strictEqual(slot('PO1').home, seed(5)); assert.strictEqual(slot('PO1').away, seed(12));
  assert.strictEqual(slot('QF1').home, seed(1)); assert.strictEqual(slot('QF4').home, seed(4));
  console.log('ok  after all 4 group matches the overall table decides: top 4 direct, 5th-12th playoffs');

  ['PO1', 'PO2', 'PO3', 'PO4'].forEach((s) => play(slot(s), 2, 0));
  replan(t);
  play(slot('QF4'), 3, 1);
  replan(t);
  assert.strictEqual(T.winnerOf(slot('QF4')), seed(4));
  play(slot('PO1'), 0, 1);
  replan(t);
  assert.strictEqual(slot('QF4').away, seed(12));
  assert(!slot('QF4').played, 'editing a score resets matches that depended on it');
  ['QF1', 'QF2', 'QF3', 'QF4'].forEach((s) => play(slot(s), 1, 0));
  replan(t);
  ['SF1', 'SF2'].forEach((s) => { play(slot(s), 2, 2); slot(s).penWinner = null; });
  replan(t);
  assert(!slot('F').home, 'final waits for penalty winners');
  slot('SF1').penWinner = 'home'; slot('SF2').penWinner = 'away';
  replan(t);
  play(slot('F'), 1, 0);
  replan(t);

  const settings = { tournamentName: 'Test Cup', status: 'completed', requiredTeams: 20 };
  const state = buildState({ settings, teams: t.teams.map((x) => ({ ...x, ownerName: 'x', whatsapp: '+10000000' })), matches: t.matches });
  assert.strictEqual(state.groups.length, 4);
  assert(state.groups.every((g) => g.standings.length === 5 && g.standings.every((r) => r.played === 4)));
  assert(state.teams.every((x) => /^Group [A-D]$/.test(x.groupName)));
  // main table keeps counting knockout results; eliminated teams keep the record they finished with
  const playedBy = (id) => t.matches.filter((m) => m.played && (m.home === id || m.away === id)).length;
  assert(state.standings.every((r) => r.played === playedBy(r.teamId)), 'main table counts group AND knockout matches');
  assert(state.standings.every((r, i, a) => i === 0 || a[i - 1].points >= r.points), 'main table is sorted by points');
  const outRows = state.standings.filter((r) => r.zone === 'out');
  assert(outRows.some((r) => r.played === 4), 'teams out after the group stage keep 4 matches');
  assert(outRows.every((r) => r.played === 4 + t.matches.filter((m) => m.stage !== 'league' && m.played && (m.home === r.teamId || m.away === r.teamId)).length));
  assert.strictEqual(state.standings.filter((r) => r.zone === 'champ').length, 1, 'one champion row');
  assert(state.standings.find((r) => r.zone === 'champ').played > 4, 'the champion kept playing');
  assert(state.standings.every((r) => ['alive', 'out', 'champ'].includes(r.zone)), 'after the group stage zones show progress');
  const champ = state.teams.find((x) => x.id === state.tournament.championId);
  assert(champ && champ.status.code === 'champion');
  assert(state.teams.every((x) => x.phone === '+10000000'), 'team phone numbers are on the public profiles');
  assert(!state.registrations, 'the full registration list stays admin-only');
  const demo = buildState({ settings, teams: [{ ...t.teams[0], isSample: true, whatsapp: 'sample' }], matches: [] });
  assert.strictEqual(demo.teams[0].phone, null, 'sample teams have no phone number');
  console.log('ok  main table keeps updating through the knockouts for the teams still in; eliminated teams stay frozen');
  console.log(`ok  full 20-team tournament finished. Champion: ${champ.name}. Group tables: 4 x 5 teams, 4 matches each`);
}

// ---- every selectable size completes -----------------------------------------------------
for (const n of F.TEAM_OPTIONS) {
  const t = build(n);
  t.matches.filter((m) => m.stage === 'league').forEach((m) => play(m));
  replan(t);
  for (const s of F.SLOT_ORDER) {
    const m = t.matches.find((x) => x.slot === s);
    replan(t);
    if (m.home && m.away) { play(m); replan(t); }
  }
  assert(T.winnerOf(t.matches.find((m) => m.slot === 'F')), `${n} teams: champion decided`);
}
console.log('ok  every team count completes with a champion');

// ---- sample teams ---------------------------------------------------------------------------
assert.strictEqual(SAMPLE.length, 20);
assert.strictEqual(new Set(SAMPLE.map((s) => s.code)).size, 20);
assert(SAMPLE.every((s) => /^[A-Z]{3}$/.test(s.code)));
console.log('ok  sample Premier League list: 20 unique clubs, fits 4 groups of 5');
