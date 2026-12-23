'use strict';
const F = require('./format');

function isPlayed(m) {
  return !!m && m.played === true && Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore);
}

function winnerOf(m) {
  if (!isPlayed(m) || !m.home || !m.away) return null;
  if (m.homeScore > m.awayScore) return m.home;
  if (m.awayScore > m.homeScore) return m.away;
  if (m.penWinner === 'home') return m.home;
  if (m.penWinner === 'away') return m.away;
  return null;
}

/**
 * League table. teams: [{ id, name, order }]  matches: league matches only.
 * Sorted by points, goal difference, goals scored, then registration order.
 */
function computeStandings(teams, leagueMatches) {
  const rows = new Map(
    teams.map((t) => [
      t.id,
      { teamId: t.id, order: t.order || 0, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0, form: [] },
    ])
  );

  const played = leagueMatches
    .filter(isPlayed)
    .sort((a, b) => F.stageIndex(a.stage || 'league') - F.stageIndex(b.stage || 'league') || (a.round || 0) - (b.round || 0) || (a.order || 0) - (b.order || 0));

  for (const m of played) {
    const h = rows.get(m.home);
    const a = rows.get(m.away);
    if (!h || !a) continue;
    h.played++;
    a.played++;
    h.gf += m.homeScore;
    h.ga += m.awayScore;
    a.gf += m.awayScore;
    a.ga += m.homeScore;
    if (m.homeScore > m.awayScore) {
      h.won++; h.points += 3; a.lost++;
      h.form.push('W'); a.form.push('L');
    } else if (m.homeScore < m.awayScore) {
      a.won++; a.points += 3; h.lost++;
      h.form.push('L'); a.form.push('W');
    } else {
      h.drawn++; a.drawn++; h.points++; a.points++;
      h.form.push('D'); a.form.push('D');
    }
  }

  const sorted = [...rows.values()];
  sorted.forEach((r) => (r.gd = r.gf - r.ga));
  sorted.sort((x, y) => y.points - x.points || y.gd - x.gd || y.gf - x.gf || x.order - y.order);
  sorted.forEach((r, i) => {
    r.rank = i + 1;
    r.zone = F.zoneFor(r.rank);
  });
  return sorted;
}

/** One table per group, ranked inside the group (no qualification colours). */
function computeGroupStandings(teams, leagueMatches, groupCount) {
  const out = [];
  for (let g = 0; g < groupCount; g++) {
    const members = teams.filter((t) => t.group === g);
    const ids = new Set(members.map((t) => t.id));
    const rows = computeStandings(members, leagueMatches.filter((m) => ids.has(m.home) && ids.has(m.away)));
    rows.forEach((r) => { r.zone = null; });
    out.push(rows);
  }
  return out;
}

/**
 * The MAIN table: every played match counts (group stage and knockouts), so teams that are still in the
 * tournament keep collecting results while eliminated teams keep exactly the record they finished with.
 * Win 3, draw 1 (a knockout level after extra time and settled on penalties is a draw here), loss 0.
 * Ties are broken by points, goal difference, goals scored, then the group-stage position (seedRows).
 * The group-stage table (computeStandings on league matches only) still decides who qualifies.
 */
function computeOverallTable(teams, allMatches, seedRows) {
  const seed = new Map(seedRows.map((r) => [r.teamId, r.rank]));
  return computeStandings(
    teams.map((t) => ({ ...t, order: seed.get(t.id) || 999 })),
    allMatches
  );
}

function isLeagueComplete(leagueMatches) {
  return leagueMatches.length > 0 && leagueMatches.every(isPlayed);
}

/**
 * Works out who should be in every knockout slot from the current results.
 * Returns the slots whose teams changed; those matches must have their score cleared.
 * Because slots are processed in order, a change cascades (playoffs -> quarter-finals -> ...).
 */
function planKnockout(matches, standings, leagueDone) {
  const bySlot = {};
  for (const m of matches) if (m.stage !== 'league') bySlot[m.slot] = { ...m };

  const resolve = (src) => {
    if (src.seed) {
      const row = leagueDone ? standings[src.seed - 1] : null;
      return row ? row.teamId : null;
    }
    return winnerOf(bySlot[src.winner]);
  };

  const patches = [];
  for (const slot of F.SLOT_ORDER) {
    const m = bySlot[slot];
    if (!m) continue;
    const def = F.SLOT_DEFS[slot];
    const home = resolve(def.home);
    const away = resolve(def.away);
    if ((m.home || null) !== home || (m.away || null) !== away) {
      m.home = home;
      m.away = away;
      m.homeScore = null;
      m.awayScore = null;
      m.penWinner = null;
      m.played = false;
      patches.push({ slot, home, away });
    }
  }
  return patches;
}

const IN_STAGE_TEXT = {
  playoff: 'In the knockout playoffs',
  qf: 'In the quarter-finals',
  sf: 'In the semi-finals',
  final: 'In the final',
};

function teamStatus(teamId, ctx) {
  if (!ctx.started) return { code: 'registered', text: 'Registered' };
  if (!ctx.leagueDone) return { code: 'league', text: 'League phase' };

  const ko = ctx.matches
    .filter((m) => m.stage !== 'league' && (m.home === teamId || m.away === teamId))
    .sort((a, b) => F.stageIndex(b.stage) - F.stageIndex(a.stage));
  if (!ko.length) return { code: 'out', text: 'Eliminated in the league phase' };

  const latest = ko[0];
  if (isPlayed(latest)) {
    const won = winnerOf(latest) === teamId;
    if (latest.stage === 'final') {
      return won ? { code: 'champion', text: 'Champions' } : { code: 'runner', text: 'Runners-up' };
    }
    if (!won) return { code: 'out', text: `Eliminated in the ${F.STAGE_LABELS[latest.stage].toLowerCase()}` };
  }
  return { code: 'playing', text: IN_STAGE_TEXT[latest.stage] };
}

module.exports = { isPlayed, winnerOf, computeStandings, computeOverallTable, computeGroupStandings, isLeagueComplete, planKnockout, teamStatus };
