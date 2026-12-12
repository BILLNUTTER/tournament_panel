'use strict';
// Fixed rules of the tournament format (Champions League style).

const GROUP_SIZE = 5; // league phase = groups of 5; every team plays the other 4 in its group
const DIRECT = 4; // ranks 1-4 go straight to the quarter-finals
const PLAYOFF_LAST = 12; // ranks 5-12 play the knockout playoffs, the rest are out

const MIN_TEAMS = 15; // 3 groups of 5 (the knockouts need at least 12 teams)
const MAX_TEAMS = 40; // 8 groups of 5
const TEAM_OPTIONS = [];
for (let n = MIN_TEAMS; n <= MAX_TEAMS; n += GROUP_SIZE) TEAM_OPTIONS.push(n); // multiples of 5, so groups are always full

const STAGES = ['league', 'playoff', 'qf', 'sf', 'final'];
const STAGE_LABELS = {
  league: 'League phase',
  playoff: 'Knockout playoffs',
  qf: 'Quarter-finals',
  sf: 'Semi-finals',
  final: 'Final',
};

// Where each knockout slot gets its teams from.
//  { seed: n }    -> the team that finished n-th in the league table
//  { winner: id } -> the winner of another knockout match
const SLOT_DEFS = {
  PO1: { stage: 'playoff', order: 1, home: { seed: 5 }, away: { seed: 12 } },
  PO2: { stage: 'playoff', order: 2, home: { seed: 6 }, away: { seed: 11 } },
  PO3: { stage: 'playoff', order: 3, home: { seed: 7 }, away: { seed: 10 } },
  PO4: { stage: 'playoff', order: 4, home: { seed: 8 }, away: { seed: 9 } },
  QF1: { stage: 'qf', order: 1, home: { seed: 1 }, away: { winner: 'PO4' } },
  QF2: { stage: 'qf', order: 2, home: { seed: 2 }, away: { winner: 'PO3' } },
  QF3: { stage: 'qf', order: 3, home: { seed: 3 }, away: { winner: 'PO2' } },
  QF4: { stage: 'qf', order: 4, home: { seed: 4 }, away: { winner: 'PO1' } },
  SF1: { stage: 'sf', order: 1, home: { winner: 'QF1' }, away: { winner: 'QF4' } },
  SF2: { stage: 'sf', order: 2, home: { winner: 'QF2' }, away: { winner: 'QF3' } },
  F: { stage: 'final', order: 1, home: { winner: 'SF1' }, away: { winner: 'SF2' } },
};
const SLOT_ORDER = Object.keys(SLOT_DEFS);

function groupName(index) {
  return `Group ${String.fromCharCode(65 + index)}`;
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function slotName(slot) {
  const n = slot.slice(-1);
  if (slot.startsWith('PO')) return `Playoff ${n}`;
  if (slot.startsWith('QF')) return `Quarter-final ${n}`;
  if (slot.startsWith('SF')) return `Semi-final ${n}`;
  return 'Final';
}

function sourceLabel(src) {
  if (src.seed) return `${ordinal(src.seed)} in league`;
  return `Winner of ${slotName(src.winner)}`;
}

function stageIndex(stage) {
  return STAGES.indexOf(stage);
}

function zoneFor(rank) {
  if (rank <= DIRECT) return 'direct';
  if (rank <= PLAYOFF_LAST) return 'playoff';
  return 'out';
}

module.exports = {
  MIN_TEAMS,
  MAX_TEAMS,
  TEAM_OPTIONS,
  GROUP_SIZE,
  groupName,
  DIRECT,
  PLAYOFF_LAST,
  STAGES,
  STAGE_LABELS,
  SLOT_DEFS,
  SLOT_ORDER,
  ordinal,
  slotName,
  sourceLabel,
  stageIndex,
  zoneFor,
};
