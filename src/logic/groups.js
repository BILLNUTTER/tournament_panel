'use strict';
const crypto = require('crypto');

/**
 * Puts approved teams into groups automatically.
 *  - Teams that already have a valid group keep it (in approval order, up to `size` per group).
 *  - Everyone else goes to the group with the fewest teams; ties are broken at random.
 * teams: [{ id, group }]  ->  Map(id -> group index)
 */
function assignGroups(teams, groupCount, size, rand = (n) => crypto.randomInt(0, n)) {
  const counts = new Array(groupCount).fill(0);
  const result = new Map();
  const pending = [];

  for (const t of teams) {
    if (Number.isInteger(t.group) && t.group >= 0 && t.group < groupCount && counts[t.group] < size) {
      counts[t.group]++;
      result.set(t.id, t.group);
    } else pending.push(t);
  }

  for (const t of pending) {
    const open = counts.map((c, i) => [c, i]).filter(([c]) => c < size);
    if (!open.length) { result.set(t.id, null); continue; }
    const min = Math.min(...open.map(([c]) => c));
    const options = open.filter(([c]) => c === min).map(([, i]) => i);
    const g = options[rand(options.length)];
    counts[g]++;
    result.set(t.id, g);
  }
  return result;
}

module.exports = { assignGroups };
