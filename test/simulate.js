'use strict';
// Runs a whole tournament in memory (no database) to check the rules.  Usage: npm test
const assert = require('assert');
const F = require('../src/logic/format');
const T = require('../src/logic/tournament');
const { generateLeagueFixtures } = require('../src/logic/fixtures');
const { buildState } = require('../src/logic/state');

const N = 20;
const teams = Array.from({ length: N }, (_, i) => ({
  id: `t${i + 1}`, name: `Team ${i + 1}`, code: `T${String(i + 1).padStart(2, '0')}`,
  status: 'approved', approvedAt: new Date(2026, 0, 1, 0, i), createdAt: new Date(2026, 0, 1, 0, i),
}));
const settings = { tournamentName: 'Test Cup', status: 'running', requiredTeams: N };

// ---- fixtures -------------------------------------------------------------
for (let run = 0; run < 200; run++) {
  const fx = generateLeagueFixtures(teams.map((t) => t.id), F.LEAGUE_MATCHES);
  assert.strictEqual(fx.length, (N * F.LEAGUE_MATCHES) / 2);
  const opp = {}, home = {}, away = {}, perRound = {};
  for (const m of fx) {
    assert.notStrictEqual(m.home, m.away);
    (opp[m.home] ||= new Set()).add(m.away);
    (opp[m.away] ||= new Set()).add(m.home);
    home[m.home] = (home[m.home] || 0) + 1;
    away[m.away] = (away[m.away] || 0) + 1;
    const key = `${m.round}:`;
    (perRound[key + m.home] ||= 0); perRound[key + m.home]++;
    (perRound[key + m.away] ||= 0); perRound[key + m.away]++;
  }
  for (const t of teams) {
    assert.strictEqual(opp[t.id].size, 8, 'each team meets 8 different opponents');
    assert.strictEqual(home[t.id], 4, 'each team plays 4 at home');
    assert.strictEqual(away[t.id], 4, 'each team plays 4 away');
  }
  assert(Object.values(perRound).every((c) => c === 1), 'one match per team per matchday');
}
console.log('ok  fixtures: 8 different opponents, 4 home / 4 away, one match per matchday (200 draws)');

// ---- full tournament ------------------------------------------------------
let matches = [];
let id = 0;
generateLeagueFixtures(teams.map((t) => t.id), F.LEAGUE_MATCHES).forEach((f) =>
  matches.push({ id: `m${++id}`, stage: 'league', slot: `L${f.round}-${f.order}`, round: f.round, order: f.order, home: f.home, away: f.away, homeScore: null, awayScore: null, penWinner: null, played: false })
);
for (const slot of F.SLOT_ORDER) {
  matches.push({ id: `m${++id}`, stage: F.SLOT_DEFS[slot].stage, slot, round: 0, order: F.SLOT_DEFS[slot].order, home: null, away: null, homeScore: null, awayScore: null, penWinner: null, played: false });
}

function replan() {
  const league = matches.filter((m) => m.stage === 'league');
  const standings = T.computeStandings(teams.map((t, i) => ({ id: t.id, order: i })), league);
  const patches = T.planKnockout(matches, standings, T.isLeagueComplete(league));
  for (const p of patches) Object.assign(matches.find((m) => m.slot === p.slot), { home: p.home, away: p.away, homeScore: null, awayScore: null, penWinner: null, played: false });
  return standings;
}
const rnd = (n) => Math.floor(Math.random() * n);
function play(m, hs = rnd(4), as = rnd(4)) {
  Object.assign(m, { homeScore: hs, awayScore: as, played: true, penWinner: m.stage !== 'league' && hs === as ? (rnd(2) ? 'home' : 'away') : null });
}

// knockout slots stay empty until the league is complete
replan();
assert(matches.filter((m) => m.stage !== 'league').every((m) => !m.home && !m.away));
const leagueMatches = matches.filter((m) => m.stage === 'league');
leagueMatches.slice(0, -1).forEach((m) => play(m));
replan();
assert(matches.filter((m) => m.stage !== 'league').every((m) => !m.home && !m.away), 'nothing qualifies before the last league match');
play(leagueMatches[leagueMatches.length - 1]);
const standings = replan();

const slot = (s) => matches.find((m) => m.slot === s);
const seed = (n) => standings[n - 1].teamId;
assert.strictEqual(slot('PO1').home, seed(5)); assert.strictEqual(slot('PO1').away, seed(12));
assert.strictEqual(slot('PO4').home, seed(8)); assert.strictEqual(slot('PO4').away, seed(9));
assert.strictEqual(slot('QF1').home, seed(1)); assert.strictEqual(slot('QF4').home, seed(4));
assert(!slot('QF1').away, 'quarter-final waits for the playoff winner');
console.log('ok  top 4 and playoff pairings fill in automatically after the last league match');

['PO1', 'PO2', 'PO3', 'PO4'].forEach((s) => play(slot(s), 2, 0));
replan();
assert.strictEqual(slot('QF4').away, seed(5)); assert.strictEqual(slot('QF1').away, seed(8));

// editing a playoff result flips the winner and clears everything downstream
play(slot('QF4'), 3, 1);
replan();
assert.strictEqual(T.winnerOf(slot('QF4')), seed(4));
play(slot('PO1'), 0, 1);   // 12th now beats 5th
replan();
assert.strictEqual(slot('QF4').away, seed(12));
assert(!slot('QF4').played && slot('QF4').homeScore === null, 'downstream result is reset');
console.log('ok  editing a score re-seeds the bracket and resets affected matches');

['QF1', 'QF2', 'QF3', 'QF4'].forEach((s) => play(slot(s), 1, 0));
replan();
['SF1', 'SF2'].forEach((s) => { play(slot(s), 2, 2); slot(s).penWinner = null; });
replan();
assert(!slot('F').home, 'final waits for penalty winners to be chosen');
slot('SF1').penWinner = 'home'; slot('SF2').penWinner = 'away';
replan();
assert(slot('F').home && slot('F').away);
play(slot('F'), 1, 0);
replan();

const state = buildState({
  settings: { ...settings, status: 'completed' },
  teams: teams.map((t) => ({ ...t, ownerName: 'x', whatsapp: '+10000000' })),
  matches, admin: false,
});
const champ = state.teams.find((t) => t.id === state.tournament.championId);
assert(champ && champ.status.code === 'champion');
assert(!JSON.stringify(state).includes('whatsapp'), 'public state never exposes WhatsApp numbers');
const out = state.teams.filter((t) => t.status.code === 'out').length;
console.log(`ok  full tournament finished. Champion: ${champ.name}; teams eliminated: ${out}`);
console.log('ok  public state hides WhatsApp numbers');

// ---- every selectable team count works ---------------------------------------
for (const n of F.TEAM_OPTIONS) {
  const ids = Array.from({ length: n }, (_, i) => `x${i}`);
  const fx = generateLeagueFixtures(ids, F.LEAGUE_MATCHES);
  assert.strictEqual(fx.length, (n * F.LEAGUE_MATCHES) / 2, `${n} teams: match count`);
  const home = {}, away = {}, opp = {};
  fx.forEach((m) => {
    home[m.home] = (home[m.home] || 0) + 1;
    away[m.away] = (away[m.away] || 0) + 1;
    (opp[m.home] ||= new Set()).add(m.away);
    (opp[m.away] ||= new Set()).add(m.home);
  });
  ids.forEach((id) => {
    assert.strictEqual(opp[id].size, 8);
    assert.strictEqual(home[id], 4);
    assert.strictEqual(away[id], 4);
  });

  const ms = fx.map((f, i) => ({ id: `a${i}`, stage: 'league', slot: `L${f.round}-${f.order}`, round: f.round, order: f.order, home: f.home, away: f.away, homeScore: rnd(4), awayScore: rnd(4), played: true, penWinner: null }));
  for (const s of F.SLOT_ORDER) ms.push({ id: s, stage: F.SLOT_DEFS[s].stage, slot: s, round: 0, order: F.SLOT_DEFS[s].order, home: null, away: null, homeScore: null, awayScore: null, played: false, penWinner: null });
  const roster = ids.map((id, i) => ({ id, order: i }));
  const replanN = () => {
    const st = T.computeStandings(roster, ms.filter((m) => m.stage === 'league'));
    T.planKnockout(ms, st, T.isLeagueComplete(ms.filter((m) => m.stage === 'league'))).forEach((p) => Object.assign(ms.find((m) => m.slot === p.slot), { home: p.home, away: p.away, homeScore: null, awayScore: null, played: false, penWinner: null }));
  };
  replanN();
  for (const s of F.SLOT_ORDER) { const m = ms.find((x) => x.slot === s); replanN(); if (m.home && m.away) { play(m); replanN(); } }
  const fin = ms.find((m) => m.slot === 'F');
  assert(T.winnerOf(fin), `${n} teams: champion decided`);
}
console.log(`ok  all team counts ${F.TEAM_OPTIONS[0]} to ${F.TEAM_OPTIONS[F.TEAM_OPTIONS.length - 1]} (even): fixtures balanced and bracket completes`);

const SAMPLE = require('../src/sampleTeams');
assert.strictEqual(SAMPLE.length, 20);
assert.strictEqual(new Set(SAMPLE.map((s) => s.code)).size, 20);
assert.strictEqual(new Set(SAMPLE.map((s) => s.name.toLowerCase())).size, 20);
assert(SAMPLE.every((s) => /^[A-Z]{3}$/.test(s.code)));
console.log('ok  sample Premier League list: 20 unique clubs with 3-letter codes');
