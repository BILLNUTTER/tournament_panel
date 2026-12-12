'use strict';
const crypto = require('crypto');

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Round-robin fixtures for one set of teams.
 *  - Every team meets each opponent once, one match per matchday (odd sizes get one rest day each).
 *  - Home/away is balanced: in a group of 5 every team plays 2 at home and 2 away.
 *
 * Step 1: the circle method gives `rounds` matchdays where each team meets a different opponent.
 * Step 2: every pairing is oriented by walking closed trails through the pairing graph, so each
 *         team has as many outgoing (home) as incoming (away) edges.
 */
function generateLeagueFixtures(teamIds, rounds) {
  let teams = shuffle(teamIds);
  if (teams.length % 2 === 1) teams.push(null); // bye (only used if an odd number is ever supplied)
  const m = teams.length;
  const R = Math.min(rounds, m - 1);

  const pairs = [];
  let ring = teams.slice();
  for (let r = 1; r <= R; r++) {
    let order = 0;
    for (let i = 0; i < m / 2; i++) {
      const a = ring[i];
      const b = ring[m - 1 - i];
      if (a && b) pairs.push({ round: r, order: ++order, a, b, home: null, away: null });
    }
    ring = [ring[0], ring[m - 1], ...ring.slice(1, m - 1)];
  }

  const adj = new Map();
  pairs.forEach((p, idx) => {
    for (const t of [p.a, p.b]) {
      if (!adj.has(t)) adj.set(t, []);
      adj.get(t).push(idx);
    }
  });
  const used = new Array(pairs.length).fill(false);
  const nextUnused = (team) => {
    const list = adj.get(team) || [];
    while (list.length) {
      const idx = list.pop();
      if (!used[idx]) return idx;
    }
    return -1;
  };

  for (const start of adj.keys()) {
    for (;;) {
      let cur = start;
      let e = nextUnused(cur);
      if (e === -1) break;
      while (e !== -1) {
        used[e] = true;
        const p = pairs[e];
        const other = p.a === cur ? p.b : p.a;
        p.home = cur;
        p.away = other;
        cur = other;
        e = nextUnused(cur);
      }
    }
  }

  return pairs.map(({ round, order, home, away }) => ({ round, order, home, away }));
}

/**
 * League phase: one round-robin per group.
 * groups: [[teamId, ...], ...]  ->  [{ group, round, order, home, away }]
 * Matchday N holds round N of every group; `order` numbers the matches within the matchday.
 */
function generateGroupFixtures(groups) {
  const all = [];
  groups.forEach((ids, group) => {
    generateLeagueFixtures(ids, ids.length).forEach((f) => all.push({ group, round: f.round, home: f.home, away: f.away }));
  });
  all.sort((a, b) => a.round - b.round || a.group - b.group);
  const counter = {};
  return all.map((f) => {
    counter[f.round] = (counter[f.round] || 0) + 1;
    return { ...f, order: counter[f.round] };
  });
}

module.exports = { generateLeagueFixtures, generateGroupFixtures, shuffle };
