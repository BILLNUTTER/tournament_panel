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
 * Builds the league-phase fixtures.
 *  - Every team plays `rounds` matches, one per matchday, against `rounds` different opponents.
 *  - Home/away is balanced: with an even number of rounds each team gets exactly half at home.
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

module.exports = { generateLeagueFixtures, shuffle };
