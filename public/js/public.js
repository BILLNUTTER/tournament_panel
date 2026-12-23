(function () {
  const { esc, $, $$, api } = TS;
  let state = null;
  let live = null;
  let viewing = false;
  let lastJson = '';
  let pending = null;
  let openTeamId = null;
  let byId = {};
  const ui = { tab: 'overview', matchSel: null, tableView: 'overall', teamGroup: 'all' };

  const signature = (s) => JSON.stringify([s.matches, s.teams, s.tournament, s.archives]);

  // ---------------------------------------------------------------- start up
  TS.initPublic = async function () {
    document.body.classList.add('public');
    bindSearch();
    TS.bindPhone();
    TS.onCountries(() => { if (state) render(); });
    TS.loadCountries();
    TS.initSnow();

    document.addEventListener('click', (e) => {
      const team = e.target.closest('[data-team]');
      if (team && state) return showTeam(team.dataset.team);
      const dl = e.target.closest('[data-dl]');
      if (dl && state) return download(dl.dataset.dl, dl.dataset.arg);
      const nav = e.target.closest('[data-go]:not(.sr-item)');
      if (nav && state) return navigate(nav.dataset.go);
      const sel = e.target.closest('[data-sel]');
      if (sel) { ui.matchSel = sel.dataset.sel; render(); return; }
      const tv = e.target.closest('[data-tv]');
      if (tv) { ui.tableView = tv.dataset.tv; render(); return; }
      const tg = e.target.closest('[data-tg]');
      if (tg) { ui.teamGroup = tg.dataset.tg; render(); return; }
      const act = e.target.closest('[data-act]');
      if (act) {
        if (act.dataset.act === 'back-live') return backToLive();
        if (act.dataset.act === 'open-archive') return openArchive(act.dataset.id);
      }
      if (e.target.hasAttribute && e.target.hasAttribute('data-backdrop')) return closeTeam();
      if (e.target.closest('[data-close]')) closeTeam();
    });
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'register-form') { e.preventDefault(); submitRegistration(e.target); }
    });
    document.addEventListener('input', (e) => {
      if (e.target.name === 'teamCode') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTeam(); });
    document.addEventListener('focusout', () => setTimeout(applyPending, 250));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
    window.addEventListener('hashchange', () => {
      if (!state) return;
      const before = ui.tab;
      setTabFromHash();
      if (ui.tab !== before && window.TSTheme) TSTheme.shuffle();
      render();
      scrollToContent();
    });

    await load();
    const wanted = new URLSearchParams(location.search).get('archive');
    if (wanted) openArchive(wanted);
    setInterval(load, 20000);
  };

  function isTyping() {
    const a = document.activeElement;
    return !!(a && a.closest && a.closest('form') && /INPUT|TEXTAREA|SELECT/.test(a.tagName));
  }

  async function load() {
    try {
      const s = await api('/api/state');
      live = s;
      if (viewing) return;
      const key = signature(s);
      if (key === lastJson) return;
      if (isTyping()) { pending = s; return; }
      const first = !state;
      state = s;
      lastJson = key;
      if (first) setTabFromHash();
      render();
    } catch (e) {
      if (!state) $('#app').innerHTML = '<div class="boot">Could not load the tournament. Retrying…</div>';
    }
  }

  function applyPending() {
    if (!pending || isTyping() || viewing) return;
    state = pending;
    lastJson = signature(state);
    pending = null;
    render();
  }

  async function openArchive(id) {
    try {
      const snap = await api('/api/archive/' + encodeURIComponent(id));
      closeTeam();
      viewing = true;
      state = snap;
      lastJson = '';
      ui.tab = 'overview';
      ui.matchSel = null;
      render();
      window.scrollTo(0, 0);
    } catch (e) {
      TS.toast(e.message, 'err');
    }
  }

  function backToLive() {
    closeTeam();
    viewing = false;
    state = live;
    lastJson = signature(live);
    ui.matchSel = null;
    render();
    window.scrollTo(0, 0);
    if (location.search) history.replaceState(null, '', location.pathname + (location.hash || ''));
  }

  // ---------------------------------------------------------------- tabs and routing
  function availableTabs() {
    const t = state.tournament;
    const started = t.status !== 'registration';
    return [
      ['overview', 'Overview'],
      ['table', 'Table'],
      started ? ['matches', 'Matches'] : null,
      started ? ['knockouts', 'Knockouts'] : null,
      ['teams', 'Teams'],
      ['rules', 'Rules'],
      t.registrationOpen && !state.archived ? ['register', 'Register'] : null,
      !state.archived && (state.archives || []).length ? ['history', 'Past tournaments'] : null,
    ].filter(Boolean);
  }

  function setTabFromHash() {
    const wanted = (location.hash.replace(/^#\/?/, '').split('/')[0] || 'overview');
    ui.tab = availableTabs().some(([id]) => id === wanted) ? wanted : 'overview';
  }

  function scrollToContent() {
    const page = $('.page');
    if (!page) return;
    const navH = $('#topnav').offsetHeight;
    const y = page.getBoundingClientRect().top + window.scrollY - navH - 14;
    if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y) });
  }

  /** "matches|L3", "table|groups", "knockouts", "rules" ... used by buttons and search results */
  function navigate(target) {
    const [tab, arg] = String(target).split('|');
    if (tab === 'matches' && arg) ui.matchSel = arg;
    if (tab === 'table' && arg) ui.tableView = arg;
    if (location.hash === '#/' + tab) { ui.tab = tab; render(); scrollToContent(); } else location.hash = '#/' + tab;
  }

  // ---------------------------------------------------------------- table definitions
  // One definition feeds both the on-screen table and the PNG download.
  const num = (n) => ({ t: String(n) });

  function side(m, which) {
    const id = m[which];
    if (id && byId[id]) return { t: byId[id].name, team: id, code: byId[id].code };
    return { t: m[which + 'Label'] || 'To be decided', cls: 'tbd' };
  }

  function scoreCell(m) {
    return { t: m.played ? `${m.homeScore} – ${m.awayScore}` : 'v', cls: m.played ? 'score done' : 'score' };
  }

  function winnerCell(m) {
    if (!m.played || !m.winner || !byId[m.winner]) return { t: '', cls: '' };
    return { t: byId[m.winner].name + (m.penWinner ? ' (pens)' : ''), cls: 'winner' };
  }

  // Every place from 1 to N is shown, filled in as teams join.
  function leagueRows() {
    const t = state.tournament;
    const rows = state.standings.map((r) => ({ rank: r.rank, team: byId[r.teamId], r }));
    for (let i = rows.length + 1; i <= t.requiredTeams; i++) rows.push({ rank: i, team: null, r: null });
    return rows;
  }

  function legendItems() {
    const t = state.tournament;
    if (t.status === 'registration') return [];
    if (t.leagueDone) {
      const out = [{ color: '#35e0a1', label: 'Still in the tournament' }, { color: '#ff6f7d', label: 'Eliminated' }];
      if (t.championId) out.push({ color: '#f2b632', label: 'Champions' });
      return out;
    }
    const items = [{ color: '#35e0a1', label: `1 to ${t.directSpots}: quarter-finals` }];
    if (t.requiredTeams > t.directSpots) items.push({ color: '#ffc24b', label: `${t.directSpots + 1} to ${Math.min(t.playoffLast, t.requiredTeams)}: knockout playoffs` });
    if (t.requiredTeams > t.playoffLast) items.push({ color: '#ff6f7d', label: `${t.playoffLast + 1} to ${t.requiredTeams}: eliminated` });
    return items;
  }

  const RULE_NOTE_MAIN = 'Main table: group and knockout results count. Teams that are out keep the record they finished with.';
  const RULE_NOTE_GROUP = 'Group matches: 90-minute scores only (no extra time or penalties).';
  const RULE_NOTE_KO = 'Knockouts: scores include extra time; matches still level are decided on penalties.';
  const groupLetter = (team) => (team && team.groupName ? team.groupName.replace('Group ', '') : '');

  function leagueDef() {
    const t = state.tournament;
    const played = state.matches.filter((m) => m.stage === 'league' && m.played).length;
    const status =
      t.status === 'registration'
        ? `${t.approvedCount} of ${t.requiredTeams} teams confirmed`
        : t.status === 'completed' ? 'Final table, group stage and knockouts' : t.leagueDone ? 'Updated through the knockouts' : `${played} of ${t.leagueTotal} matches played`;
    return {
      title: 'Main table',
      note: RULE_NOTE_MAIN,
      subtitle: `${status}, updated ${TS.fmtDate(state.updatedAt)}`,
      legend: legendItems(),
      columns: [
        { label: '#', w: 60, bold: true, strong: true },
        { label: 'Team', w: 330, align: 'left', strong: true },
        { label: 'Grp', w: 70 },
        { label: 'P', w: 60 }, { label: 'W', w: 60 }, { label: 'D', w: 60 }, { label: 'L', w: 60 },
        { label: 'GF', w: 66 }, { label: 'GA', w: 66 }, { label: 'GD', w: 70 },
        { label: 'Pts', w: 80, bold: true, strong: true },
      ],
      rows: leagueRows().map(({ rank, team, r }) =>
        team
          ? {
              zone: r.zone,
              cells: [num(rank), { t: team.name, team: team.id, code: team.code }, { t: groupLetter(team) }, num(r.played), num(r.won), num(r.drawn),
                num(r.lost), num(r.gf), num(r.ga), { t: TS.signed(r.gd) }, { t: String(r.points) }],
            }
          : { cells: [num(rank), { t: 'Open place', cls: 'tbd' }, '', '', '', '', '', '', '', '', ''].map((c) => (c === '' ? { t: '' } : c)) }
      ),
    };
  }

  // Last 5 matches, oldest on the left, newest on the right, always laid out in one horizontal row.
  function formHtml(form, cls, groupL) {
    const names = { W: 'Win', D: 'Draw', L: 'Loss' };
    const dots = (form || []).slice(-5).map((f) => `<i class="f f-${f}" title="${names[f]}">${f}</i>`);
    while (dots.length < 5) dots.push('<i class="f f-n"></i>');
    const g = groupL ? `<span class="grp sm" title="Group ${esc(groupL)}">${esc(groupL)}</span>` : '';
    return `<span class="form-row${cls ? ' ' + cls : ''}" aria-label="Last 5 matches, oldest to newest">${g}${dots.join('')}</span>`;
  }

  function leagueTableHtml(opts = {}) {
    const rows = leagueRows()
      .slice(0, opts.limit || 999)
      .map(({ rank, team, r }) => {
        if (!team) {
          return `<tr class="open"><td class="rk"><span class="rank">${rank}</span></td><td class="tm"><span class="tbd">Open place</span></td><td class="gc"></td>${'<td></td>'.repeat(4)}<td class="g"></td>${'<td></td>'.repeat(2)}<td class="fm"></td></tr>`;
        }
        return `<tr${r.zone ? ` class="z-${r.zone}"` : ''}>
          <td class="rk"><span class="rank">${rank}</span></td>
          <td class="tm"><button class="team-link" data-team="${esc(team.id)}"><span class="crest">${esc(team.code)}</span><span class="nm">${esc(team.name)}</span></button>${formHtml(r.form, 'mini', groupLetter(team))}</td>
          <td class="gc">${groupLetter(team) ? `<span class="grp">${esc(groupLetter(team))}</span>` : ''}</td>
          <td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td>
          <td class="g">${r.gf}:${r.ga}</td><td class="gd">${TS.signed(r.gd)}</td><td class="pts">${r.points}</td>
          <td class="fm">${formHtml(r.form)}</td></tr>`;
      })
      .join('');
    return `<div class="table-wrap"><table class="ls${opts.compact ? ' compact' : ''}">
      <thead><tr><th>#</th><th class="tm-h">Team</th><th class="gc">Grp</th><th>P</th><th>W</th><th>D</th><th>L</th><th class="g">G</th><th class="gd">GD</th><th>PTS</th><th class="fm">Form</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  function groupRows(g) {
    const rows = g.standings.map((r) => ({ rank: r.rank, team: byId[r.teamId], r }));
    for (let i = rows.length + 1; i <= state.tournament.groupSize; i++) rows.push({ rank: i, team: null, r: null });
    return rows;
  }

  function groupDef(index) {
    const g = state.groups[index];
    const ms = state.matches.filter((m) => m.stage === 'league' && m.group === index);
    const played = ms.filter((m) => m.played).length;
    return {
      title: g.name,
      note: RULE_NOTE_GROUP,
      subtitle: `${played} of ${ms.length} matches played, updated ${TS.fmtDate(state.updatedAt)}`,
      columns: [
        { label: '#', w: 60, bold: true, strong: true },
        { label: 'Team', w: 350, align: 'left', strong: true },
        { label: 'P', w: 62 }, { label: 'W', w: 62 }, { label: 'D', w: 62 }, { label: 'L', w: 62 },
        { label: 'GF', w: 68 }, { label: 'GA', w: 68 }, { label: 'GD', w: 72 },
        { label: 'Pts', w: 80, bold: true, strong: true },
      ],
      rows: groupRows(g).map(({ rank, team, r }) =>
        team
          ? { cells: [num(rank), { t: team.name, team: team.id, code: team.code }, num(r.played), num(r.won), num(r.drawn), num(r.lost), num(r.gf), num(r.ga), { t: TS.signed(r.gd) }, { t: String(r.points) }] }
          : { cells: [num(rank), { t: 'Open place', cls: 'tbd' }, '', '', '', '', '', '', '', ''].map((c) => (c === '' ? { t: '' } : c)) }
      ),
    };
  }

  function groupTableHtml(g) {
    const rows = groupRows(g)
      .map(({ rank, team, r }) => {
        if (!team) {
          return `<tr class="open"><td class="rk"><span class="rank">${rank}</span></td><td class="tm"><span class="tbd">Open place</span></td>${'<td></td>'.repeat(6)}</tr>`;
        }
        return `<tr><td class="rk"><span class="rank">${rank}</span></td>
          <td class="tm"><button class="team-link" data-team="${esc(team.id)}"><span class="crest">${esc(team.code)}</span><span class="nm">${esc(team.name)}</span></button></td>
          <td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${TS.signed(r.gd)}</td><td class="pts">${r.points}</td></tr>`;
      })
      .join('');
    return `<table class="ls mini-ls"><thead><tr><th>#</th><th class="tm-h">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>PTS</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function matchdayDef(round) {
    const ms = state.matches.filter((m) => m.stage === 'league' && m.round === round);
    const played = ms.filter((m) => m.played).length;
    return {
      title: `Matchday ${round}`,
      note: RULE_NOTE_GROUP,
      subtitle: `${played} of ${ms.length} played, updated ${TS.fmtDate(state.updatedAt)}`,
      columns: [
        { label: 'Grp', w: 80 },
        { label: 'Home', w: 310, align: 'right', strong: true },
        { label: 'Score', w: 120, bold: true, strong: true },
        { label: 'Away', w: 310, align: 'left', strong: true },
      ],
      rows: ms.map((m) => ({
        cells: [{ t: m.groupName ? m.groupName.replace('Group ', '') : '', cls: 'grp' }, side(m, 'home'), scoreCell(m), side(m, 'away')],
      })),
    };
  }

  function stageDef(stage) {
    const ms = state.matches.filter((m) => m.stage === stage);
    const played = ms.filter((m) => m.played).length;
    return {
      title: TS.STAGE_LABEL[stage],
      note: RULE_NOTE_KO,
      subtitle: `${played} of ${ms.length} played, updated ${TS.fmtDate(state.updatedAt)}`,
      columns: [
        { label: 'Match', w: 170, align: 'left' },
        { label: 'Home', w: 270, align: 'right', strong: true },
        { label: 'Score', w: 110, bold: true, strong: true },
        { label: 'Away', w: 270, align: 'left', strong: true },
        { label: 'Winner', w: 230, align: 'left' },
      ],
      rows: ms.map((m) => ({
        cells: [{ t: TS.slotName(m.slot) }, side(m, 'home'), scoreCell(m), side(m, 'away'), winnerCell(m)],
      })),
    };
  }

  function teamsDef() {
    const t = state.tournament;
    return {
      title: 'Registered teams',
      subtitle: `${state.teams.length} of ${t.requiredTeams} teams confirmed`,
      columns: [
        { label: '#', w: 70, bold: true },
        { label: 'Team', w: 400, align: 'left', strong: true },
        { label: 'Code', w: 120, bold: true },
      ],
      rows: state.teams.map((tm, i) => ({ cells: [num(i + 1), { t: tm.name }, { t: tm.code }] })),
    };
  }

  function stageText(m) {
    return m.stage === 'league' ? `${m.groupName ? m.groupName + ', ' : ''}Matchday ${m.round}` : TS.slotName(m.slot);
  }

  function teamFixturesDef(id) {
    const tm = byId[id];
    const mine = state.matches.filter((m) => m.home === id || m.away === id);
    const row = state.standings.find((r) => r.teamId === id);
    return {
      title: tm.name,
      subtitle: `${tm.status.text}${row ? `, ${ordinal(row.rank)} in the league table with ${row.points} pts` : ''}`,
      columns: [
        { label: 'Stage', w: 190, align: 'left' },
        { label: 'Home', w: 270, align: 'right', strong: true },
        { label: 'Score', w: 110, bold: true, strong: true },
        { label: 'Away', w: 270, align: 'left', strong: true },
        { label: 'Result', w: 100, bold: true },
      ],
      rows: mine.map((m) => ({
        cells: [{ t: stageText(m) }, side(m, 'home'), scoreCell(m), side(m, 'away'), { t: m.played ? resultFor(m, id) : '' }],
      })),
    };
  }

  function resultFor(m, id) {
    if (m.stage === 'league') {
      if (m.homeScore === m.awayScore) return 'D';
      const homeWon = m.homeScore > m.awayScore;
      return (m.home === id) === homeWon ? 'W' : 'L';
    }
    return m.winner === id ? 'W' : 'L';
  }

  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function defFor(kind, arg) {
    if (kind === 'league') return leagueDef();
    if (kind === 'md') return matchdayDef(Number(arg));
    if (kind === 'group') return groupDef(Number(arg));
    if (kind === 'stage') return stageDef(arg);
    if (kind === 'teams') return teamsDef();
    if (kind === 'team') return teamFixturesDef(arg);
    return null;
  }

  function download(kind, arg) {
    const def = defFor(kind, arg);
    if (def) TS.downloadPng(def, state.tournament.name);
  }


  function statusPill() {
    const t = state.tournament;
    if (t.status === 'completed') return '<span class="pill done">Completed</span>';
    if (t.status === 'running') return '<span class="pill live">Live</span>';
    return t.registrationOpen
      ? '<span class="pill open">Registration open</span>'
      : '<span class="pill full">Teams confirmed</span>';
  }

  const RULE_GROUP = 'Group matches count the 90-minute score only. There is no extra time and no penalties, so a draw stays a draw (1 point each).';
  const RULE_KO = 'Extra time and penalties count from the knockout playoffs onward. A match level after 90 minutes goes to extra time, and if it is still level, to penalties. The score shown includes extra time, and penalties only decide the winner.';

  // ---------------------------------------------------------------- small building blocks
  const downloadBtn = (kind, arg, label = 'Download PNG') =>
    `<button class="btn ghost small" data-dl="${kind}"${arg !== undefined ? ` data-arg="${esc(arg)}"` : ''}>${label}</button>`;

  const crest = (t) => `<span class="crest">${esc(t.code)}</span>`;
  const tbd = (label) => `<span class="tbd">${esc(label || 'To be decided')}</span>`;

  function teamBtn(t, which) {
    return which === 'home'
      ? `<button class="team-link" data-team="${esc(t.id)}"><span class="nm">${esc(t.name)}</span>${crest(t)}</button>`
      : `<button class="team-link" data-team="${esc(t.id)}">${crest(t)}<span class="nm">${esc(t.name)}</span></button>`;
  }

  function matchRow(m, opts = {}) {
    const h = byId[m.home], a = byId[m.away];
    const score = m.played ? `<span class="score done">${m.homeScore}<i>–</i>${m.awayScore}</span>` : '<span class="score">v</span>';
    const pens = m.played && m.penWinner && byId[m.winner] ? `<span class="pens">${esc(byId[m.winner].name)} win on penalties</span>` : '';
    return `<div class="mrow${m.played ? ' played' : ''}${m.winner && m.winner === m.home ? ' hw' : ''}${m.winner && m.winner === m.away ? ' aw' : ''}">
      ${opts.tag ? `<span class="mtag">${esc(opts.tag)}</span>` : ''}
      <div class="mteams"><span class="tside home">${h ? teamBtn(h, 'home') : tbd(m.homeLabel)}</span>${score}<span class="tside away">${a ? teamBtn(a, 'away') : tbd(m.awayLabel)}</span></div>
      ${pens}</div>`;
  }

  function progress() {
    const t = state.tournament, ms = state.matches;
    const league = ms.filter((m) => m.stage === 'league');
    let stage = 'Registration';
    if (t.status === 'completed') stage = 'Finished';
    else if (t.status === 'running') {
      if (!t.leagueDone) {
        const r = Math.min(...league.filter((m) => !m.played).map((m) => m.round));
        stage = `Group stage, matchday ${r}`;
      } else {
        const next = ['playoff', 'qf', 'sf', 'final'].find((s) => ms.some((m) => m.stage === s && !m.played));
        stage = TS.STAGE_LABEL[next] || 'Knockouts';
      }
    }
    return { stage, played: ms.filter((m) => m.played).length, total: ms.length };
  }

  function stepsHtml() {
    const t = state.tournament;
    const items = [
      ['Groups', `${t.requiredTeams} teams are placed in ${t.groupCount} groups of ${t.groupSize}. Each team plays the other ${t.groupSize - 1} in its group.`],
      ['Main table', 'All teams are ranked together by points, then goal difference, then goals scored. The group stage decides who qualifies; after that the table keeps counting the knockout results for the teams still in.'],
      ['Qualification', `The top ${t.directSpots} go straight to the quarter-finals. ${ordinal(t.directSpots + 1)} to ${ordinal(t.playoffLast)} play the knockout playoffs.`],
      ['Knockouts', 'Playoffs, quarter-finals, semi-finals and the final decide the champion.'],
    ];
    return `<ol class="steps">${items.map(([h, p]) => `<li><b>${h}</b><p>${p}</p></li>`).join('')}</ol>`;
  }

  // ---------------------------------------------------------------- the pages (tabs)
  function viewOverview() {
    const t = state.tournament;
    const started = t.status !== 'registration';
    const p = progress();
    const tiles = `<div class="tiles">
      <div class="tile"><span>Teams</span><b>${t.approvedCount}<small>/${t.requiredTeams}</small></b></div>
      <div class="tile"><span>Groups</span><b>${t.groupCount}</b></div>
      <div class="tile"><span>Matches played</span><b>${p.played}<small>/${p.total}</small></b></div>
      <div class="tile"><span>Stage</span><b class="txt">${esc(p.stage)}</b></div></div>`;

    if (!started) {
      const pct = Math.min(100, Math.round((t.approvedCount / t.requiredTeams) * 100));
      const boxes = (state.groups || []).map((g) => {
        const names = g.standings.map((r) => (byId[r.teamId] ? byId[r.teamId].name : ''));
        while (names.length < t.groupSize) names.push(null);
        return `<div class="group-box"><b>${esc(g.name)}</b><ol>${names.map((n) => (n ? `<li>${esc(n)}</li>` : '<li class="empty-slot">Open place</li>')).join('')}</ol></div>`;
      }).join('');
      return `${tiles}
        <div class="two">
          <section class="card">
            <div class="card-head"><div><h2>Teams joining</h2><p class="hint">${t.approvedCount} of ${t.requiredTeams} places filled. Groups are drawn automatically as teams are approved.</p></div>
              <button class="btn ghost small" data-go="teams">All teams</button></div>
            <div class="progress"><div class="bar"><i style="width:${pct}%"></i></div></div>
            <div class="group-boxes">${boxes}</div>
          </section>
          <section class="card">
            <h2>How it works</h2>${stepsHtml()}
            ${t.registrationOpen && !state.archived ? '<p><button class="btn primary" data-go="register">Register your team</button></p>' : ''}
          </section>
        </div>`;
    }

    const latest = state.matches.filter((m) => m.played).slice(-4).reverse();
    const next = state.matches.filter((m) => !m.played && m.home && m.away).slice(0, 4);
    const tag = (m) => (m.stage === 'league' ? `${m.groupName}, MD ${m.round}` : TS.slotName(m.slot));
    return `${tiles}
      <div class="two">
        <section class="card">
          <div class="card-head"><div><h2>Main table</h2><p class="hint">Top 10 of ${t.requiredTeams} teams.</p></div>
            <button class="btn ghost small" data-go="table">Full table</button></div>
          ${leagueTableHtml({ limit: 10, compact: true })}
        </section>
        <div class="stack-cards">
          <section class="card">
            <div class="card-head"><h2>Latest results</h2><button class="btn ghost small" data-go="matches">All matches</button></div>
            ${latest.length ? latest.map((m) => matchRow(m, { tag: tag(m) })).join('') : '<p class="empty">No results yet.</p>'}
          </section>
          <section class="card">
            <h2>Coming up</h2>
            ${next.length ? next.map((m) => matchRow(m, { tag: tag(m) })).join('') : '<p class="empty">No more matches to play.</p>'}
          </section>
        </div>
      </div>`;
  }

  function viewTable() {
    const t = state.tournament;
    const hasGroups = state.groups && state.groups.length;
    const seg = hasGroups
      ? `<div class="seg" role="tablist"><button class="${ui.tableView === 'overall' ? 'on' : ''}" data-tv="overall">Overall table</button><button class="${ui.tableView === 'groups' ? 'on' : ''}" data-tv="groups">Groups</button></div>`
      : '';
    if (hasGroups && ui.tableView === 'groups') {
      return `<section class="card">
        <div class="card-head"><div><h2>Groups</h2><p class="hint">${t.status === 'registration'
          ? 'Teams are placed in a group automatically when they are approved.'
          : `Every team plays the other ${t.groupSize - 1} teams in its group. ${RULE_NOTE_GROUP}`}</p></div>${seg}</div>
        <div class="group-grid">${state.groups.map((g) => `
          <div class="group-card">
            <header><h3>${esc(g.name)}</h3>${downloadBtn('group', g.index, 'PNG')}</header>
            <div class="table-wrap">${groupTableHtml(g)}</div>
          </div>`).join('')}</div>
      </section>`;
    }
    const note = t.status === 'registration'
      ? 'Places fill as teams are approved. Positions start counting once the tournament begins.'
      : t.leagueDone
      ? 'Knockout results are added for the teams still in the tournament. Eliminated teams stay as they finished.'
      : 'All teams ranked together. Positions update automatically as group results come in. Colours show where each place leads once every group match is played.';
    return `<section class="card">
      <div class="card-head"><div><h2>Main table</h2><p class="hint">${note}</p></div>${seg}</div>
      ${leagueTableHtml()}
      <ul class="legend">${legendItems().map((l) => `<li><i style="background:${l.color}"></i>${esc(l.label)}</li>`).join('')}</ul>
      <div class="card-foot"><span class="hint">${t.leagueDone ? RULE_NOTE_MAIN : RULE_NOTE_GROUP}</span>${downloadBtn('league')}</div>
    </section>`;
  }

  function stageOptions() {
    const t = state.tournament;
    const opts = [];
    for (let r = 1; r <= t.leagueRounds; r++) opts.push({ key: 'L' + r, label: 'Matchday ' + r, short: 'MD ' + r });
    [['playoff', 'Playoffs'], ['qf', 'Quarter-finals'], ['sf', 'Semi-finals'], ['final', 'Final']].forEach(([k, l]) => opts.push({ key: k, label: k === 'playoff' ? 'Knockout playoffs' : l, short: l }));
    return opts;
  }

  const matchesFor = (key) =>
    key.startsWith('L')
      ? state.matches.filter((m) => m.stage === 'league' && m.round === Number(key.slice(1)))
      : state.matches.filter((m) => m.stage === key);

  function viewMatches() {
    const opts = stageOptions();
    if (!opts.some((o) => o.key === ui.matchSel)) {
      const open = opts.find((o) => matchesFor(o.key).some((m) => !m.played));
      ui.matchSel = (open || opts[opts.length - 1]).key;
    }
    const sel = opts.find((o) => o.key === ui.matchSel);
    const ms = matchesFor(sel.key);
    const league = sel.key.startsWith('L');
    const played = ms.filter((m) => m.played).length;
    const chips = opts.map((o) => {
      const l = matchesFor(o.key);
      const done = l.length > 0 && l.every((m) => m.played);
      return `<button class="chip${o.key === sel.key ? ' on' : ''}${done ? ' done' : ''}" data-sel="${o.key}">${esc(o.short)}</button>`;
    }).join('');
    let list;
    if (league) {
      const gs = [...new Set(ms.map((m) => m.group))].sort((a, b) => a - b);
      list = gs.map((g) => `<h3 class="gh">${esc(state.groups[g].name)}</h3>${ms.filter((m) => m.group === g).map((m) => matchRow(m)).join('')}`).join('');
    } else {
      list = ms.map((m) => matchRow(m, { tag: TS.slotName(m.slot) })).join('');
    }
    return `<section class="card">
      <div class="chips scroll" role="tablist" aria-label="Choose matchday or stage">${chips}</div>
      <div class="card-head"><div><h2>${esc(sel.label)}</h2><p class="hint">${played} of ${ms.length} played. ${league ? RULE_NOTE_GROUP : RULE_NOTE_KO}</p></div>
        ${league ? downloadBtn('md', sel.key.slice(1)) : downloadBtn('stage', sel.key)}</div>
      <div class="mlist">${list}</div>
    </section>`;
  }

  function kcard(m) {
    const row = (id, label, score, win) => {
      const t = byId[id];
      return `<div class="kteam${win ? ' win' : ''}">${t
        ? `<button class="team-link" data-team="${esc(t.id)}">${crest(t)}<span class="nm">${esc(t.name)}</span></button>`
        : `<span class="crest ph">?</span>${tbd(label)}`}<b class="ks">${score === null ? '' : score}</b></div>`;
    };
    return `<article class="kcard${m.played ? ' done' : ''}">
      <header>${esc(TS.slotName(m.slot))}</header>
      ${row(m.home, m.homeLabel, m.played ? m.homeScore : null, m.winner && m.winner === m.home)}
      ${row(m.away, m.awayLabel, m.played ? m.awayScore : null, m.winner && m.winner === m.away)}
      ${m.played && m.penWinner && byId[m.winner] ? `<footer>${esc(byId[m.winner].name)} win on penalties</footer>` : ''}
    </article>`;
  }

  function viewKnockouts() {
    const stages = [['playoff', 'Knockout playoffs'], ['qf', 'Quarter-finals'], ['sf', 'Semi-finals'], ['final', 'Final']];
    const cols = stages.map(([k, l]) => `
      <section class="kcol">
        <div class="kcol-head"><h3>${l}</h3>${downloadBtn('stage', k, 'PNG')}</div>
        ${state.matches.filter((m) => m.stage === k).map(kcard).join('')}
      </section>`).join('');
    return `<section class="card">
      <div class="card-head"><div><h2>Knockout stage</h2><p class="hint">Teams fill in by themselves as results arrive. ${RULE_NOTE_KO}</p></div></div>
      <div class="bracket">${cols}</div>
    </section>`;
  }

  function viewTeams() {
    const t = state.tournament;
    const groups = state.groups || [];
    const chips = groups.length
      ? `<div class="chips scroll"><button class="chip${ui.teamGroup === 'all' ? ' on' : ''}" data-tg="all">All teams</button>${groups.map((g) => `<button class="chip${String(ui.teamGroup) === String(g.index) ? ' on' : ''}" data-tg="${g.index}">${esc(g.name)}</button>`).join('')}</div>`
      : '';
    const list = state.teams.filter((tm) => ui.teamGroup === 'all' || String(tm.group) === String(ui.teamGroup));
    const cards = list.map((tm) => `<button class="team-card" data-team="${esc(tm.id)}">
        <span class="badge">${esc(tm.code)}</span>
        <span class="tn">${esc(tm.name)}</span>
        ${tm.groupName ? `<span class="grp-tag">${esc(tm.groupName)}</span>` : ''}
        <span class="ts ${esc(tm.status.code)}">${esc(tm.status.text)}</span>
        ${tm.phone ? `<span class="tphone">${TS.flag(phoneIso(tm))}${esc(TS.formatPhone(tm.phone, tm.countryIso))}</span>` : ''}</button>`).join('');
    const empty = t.status === 'registration' && ui.teamGroup === 'all'
      ? Array.from({ length: Math.max(0, t.requiredTeams - state.teams.length) }, () => '<div class="team-card ghost"><span class="badge">---</span><span class="tn">Open place</span></div>').join('')
      : '';
    return `<section class="card">
      <div class="card-head"><div><h2>Teams</h2><p class="hint">Tap a team to see its contact number, fixtures and results.</p></div>${state.teams.length ? downloadBtn('teams') : ''}</div>
      ${chips}
      <div class="team-grid">${cards}${empty}</div>
    </section>`;
  }

  function viewRules() {
    return `
      <section class="card"><h2>How the tournament works</h2>${stepsHtml()}</section>
      <section class="card">
        <h2>Match rules</h2>
        <div class="rule-cards">
          <div class="rule"><span class="tag">90&prime;</span><b>Group stage</b><p>${RULE_GROUP}</p></div>
          <div class="rule"><span class="tag">ET + PEN</span><b>Knockouts</b><p>${RULE_KO}</p></div>
        </div>
      </section>`;
  }

  function viewRegister() {
    const t = state.tournament;
    if (!t.registrationOpen || state.archived) {
      return '<section class="card narrow"><h2>Registration</h2><p class="hint">Registration is closed.</p></section>';
    }
    return `
      <section class="card narrow">
        <div class="card-head"><div><h2>Register your team</h2>
          <p class="hint">Fill in the form. The admin reviews every registration, and approved teams appear on this site.</p></div></div>
        <form id="register-form" class="form" autocomplete="off" novalidate>
          <label>Your name<input name="ownerName" maxlength="40" required placeholder="Full name"></label>
          <label>Team name<input name="teamName" maxlength="40" required placeholder="e.g. Manchester United"></label>
          <label>Short code<input name="teamCode" maxlength="4" required placeholder="e.g. MUN">
            <small>2 to 4 letters or numbers.</small></label>
          ${TS.phoneFieldHtml()}
          <p class="notice wide"><b>Your WhatsApp number is shown on your team profile.</b> It is part of joining the tournament, so opponents can message you directly to arrange matches.</p>
          <div class="form-actions"><button class="btn primary" type="submit">Register team</button>
          <p class="form-msg" role="alert"></p></div>
        </form>
      </section>`;
  }

  function viewHistory() {
    const list = state.archived ? [] : state.archives || [];
    return `<section class="card">
      <div class="card-head"><div><h2>Past tournaments</h2><p class="hint">Results of earlier tournaments, kept for reference.</p></div></div>
      <div class="archive-list">${list.map((a) => `
        <div class="archive-card"><strong>${esc(a.name)}</strong>
          <span>${a.championName ? 'Champions: ' + esc(a.championName) : 'Not finished'}</span>
          <span>${a.teamCount} teams, saved ${TS.fmtDate(a.savedAt)}</span>
          <button class="btn small ghost" data-act="open-archive" data-id="${esc(a.id)}">View tables</button></div>`).join('')}
      </div>
    </section>`;
  }

  function viewHtml() {
    switch (ui.tab) {
      case 'table': return viewTable();
      case 'matches': return viewMatches();
      case 'knockouts': return viewKnockouts();
      case 'teams': return viewTeams();
      case 'rules': return viewRules();
      case 'register': return viewRegister();
      case 'history': return viewHistory();
      default: return viewOverview();
    }
  }

  // ---------------------------------------------------------------- banner, footer, render
  function heroHtml() {
    const t = state.tournament;
    const champ = t.championId ? byId[t.championId] : null;
    return `
      <header class="hero">
        <div class="hero-inner">
          ${state.archived ? `<div class="archive-banner"><span>Archived tournament, saved ${TS.fmtDate(state.savedAt)}.</span>
            <button class="btn small ghost" data-act="back-live">Back to the current tournament</button></div>` : ''}
          ${t.demo ? '<div class="demo-banner">Demo mode: sample Premier League clubs are in this tournament, so nothing here is real.</div>' : ''}
          <div class="hero-row">
            <div class="hero-main">
              <div class="hero-meta">${state.archived ? '<span class="pill done">Archived</span>' : statusPill()}${state.archived ? '' : '<span class="xmas">Merry Christmas</span>'}</div>
              <h1>${esc(t.name)}</h1>
              <p class="sub">${t.groupCount
                ? `${t.requiredTeams} clubs in ${t.groupCount} groups. Group stage, then playoffs, quarter-finals, semi-finals and the final.`
                : `${t.requiredTeams} clubs, a league phase and knockouts.`}</p>
              ${t.registrationOpen && !state.archived ? '<a class="btn primary" href="#/register">Register your team</a>' : ''}
            </div>
            ${champ ? `<div class="champion"><span class="trophy" aria-hidden="true">★</span><div><small>Champions</small><strong>${esc(champ.name)}</strong></div></div>` : ''}
          </div>
        </div>
      </header>`;
  }

  function footerHtml() {
    return `<footer class="foot"><div class="foot-inner">
      <span>Website developed by ${TS.devLink()}. Tap the name to chat on WhatsApp.</span>
      <span>Happy holidays and good luck to every team.</span></div></footer>`;
  }

  function renderNav() {
    $('#topnav').hidden = false;
    $('#brand-name').textContent = state.tournament.name;
    const box = $('#nav-links');
    box.innerHTML = availableTabs()
      .map(([id, l]) => `<a href="#/${id}" class="${ui.tab === id ? 'on' : ''}"${ui.tab === id ? ' aria-current="page"' : ''}>${esc(l)}</a>`)
      .join('');
    const on = $('a.on', box);
    if (on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }

  function render() {
    byId = Object.fromEntries(state.teams.map((t) => [t.id, t]));
    document.title = state.tournament.name;
    if (!availableTabs().some(([id]) => id === ui.tab)) ui.tab = 'overview';
    renderNav();
    const kept = captureForm();
    $('#app').innerHTML = `${heroHtml()}<main class="page">${viewHtml()}</main>${footerHtml()}`;
    restoreForm(kept);
    TS.syncCountryButton();
    if (TS.snowResize) TS.snowResize();
    if (openTeamId) {
      if (byId[openTeamId]) showTeam(openTeamId);
      else closeTeam();
    }
  }

  function sections() {
    const t = state.tournament;
    const list = [{ label: 'Overview', go: 'overview' }, { label: 'Main table', go: 'table|overall' }];
    (state.groups || []).forEach((g) => list.push({ label: g.name, go: 'table|groups' }));
    if (t.status !== 'registration') {
      for (let r = 1; r <= t.leagueRounds; r++) list.push({ label: 'Matchday ' + r, go: 'matches|L' + r });
      list.push({ label: 'Knockout stage', go: 'knockouts' });
      ['playoff', 'qf', 'sf', 'final'].forEach((s) => list.push({ label: TS.STAGE_LABEL[s], go: 'knockouts' }));
    }
    list.push({ label: 'Teams', go: 'teams' }, { label: 'Match rules', go: 'rules' });
    if (t.registrationOpen && !state.archived) list.push({ label: 'Register your team', go: 'register' });
    return list;
  }

  function searchResults(q) {
    const needle = q.trim().toLowerCase();
    if (!needle) return null;
    const teams = state.teams
      .filter((t) => t.name.toLowerCase().includes(needle) || t.code.toLowerCase().includes(needle))
      .slice(0, 6);
    const matches = state.matches
      .filter((m) => {
        const h = byId[m.home], a = byId[m.away];
        const hay = [h && h.name, h && h.code, a && a.name, a && a.code, stageText(m), m.groupName].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(needle);
      })
      .slice(0, 8);
    const jump = sections().filter((x) => x.label.toLowerCase().includes(needle)).slice(0, 4);
    return { teams, matches, jump };
  }

  function renderSearch() {
    const input = $('#global-search');
    const panel = $('#search-results');
    const res = state ? searchResults(input.value) : null;
    if (!res) return closeSearch();
    const parts = [];
    if (res.teams.length) {
      parts.push('<p class="sr-h">Teams</p>' + res.teams.map((t) =>
        `<button class="sr-item" role="option" data-sr="team" data-id="${esc(t.id)}"><span class="crest">${esc(t.code)}</span><span class="sr-t">${esc(t.name)}<small>${esc((t.groupName ? t.groupName + ', ' : '') + t.status.text)}</small></span></button>`).join(''));
    }
    if (res.matches.length) {
      parts.push('<p class="sr-h">Matches</p>' + res.matches.map((m) => {
        const h = side(m, 'home').t, a = side(m, 'away').t;
        const go = m.stage === 'league' ? 'matches|L' + m.round : 'knockouts';
        return `<button class="sr-item" role="option" data-sr="go" data-go="${go}"><span class="sr-sc">${m.played ? `${m.homeScore}–${m.awayScore}` : 'v'}</span><span class="sr-t">${esc(h)} v ${esc(a)}<small>${esc(stageText(m))}</small></span></button>`;
      }).join(''));
    }
    if (res.jump.length) {
      parts.push('<p class="sr-h">Pages</p>' + res.jump.map((x) =>
        `<button class="sr-item" role="option" data-sr="go" data-go="${esc(x.go)}"><span class="sr-sc">#</span><span class="sr-t">${esc(x.label)}</span></button>`).join(''));
    }
    panel.innerHTML = parts.length ? parts.join('') : `<p class="sr-empty">Nothing found for “${esc(input.value.trim())}”.</p>`;
    panel.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function closeSearch() {
    const panel = $('#search-results');
    if (panel) panel.hidden = true;
    const input = $('#global-search');
    if (input) input.setAttribute('aria-expanded', 'false');
  }

  function clearSearch() {
    const input = $('#global-search');
    input.value = '';
    closeSearch();
    input.blur();
  }

  function pickResult(btn) {
    if (btn.dataset.sr === 'team') showTeam(btn.dataset.id);
    else navigate(btn.dataset.go);
    clearSearch();
  }

  function bindSearch() {
    const input = $('#global-search');
    input.addEventListener('input', renderSearch);
    input.addEventListener('focus', () => { if (input.value.trim()) renderSearch(); });
    input.addEventListener('keydown', (e) => {
      const items = $$('#search-results .sr-item');
      const cur = items.findIndex((x) => x.classList.contains('active'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!items.length) return;
        const next = e.key === 'ArrowDown' ? (cur + 1) % items.length : (cur - 1 + items.length) % items.length;
        items.forEach((x, i) => x.classList.toggle('active', i === next));
        items[next].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        const target = items[cur] || items[0];
        if (target) { e.preventDefault(); pickResult(target); }
      } else if (e.key === 'Escape') clearSearch();
    });
    document.addEventListener('click', (e) => {
      const item = e.target.closest('.sr-item');
      if (item) return pickResult(item);
      if (!e.target.closest('.search')) closeSearch();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
    });
    $('#brand').addEventListener('click', (e) => {
      e.preventDefault();
      if (viewing) backToLive(); else { navigate('overview'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    });
  }

  function captureForm() {
    const f = document.getElementById('register-form');
    if (!f) return null;
    const e = f.elements;
    return { ownerName: e.ownerName.value, phone: e.phone.value, teamName: e.teamName.value, teamCode: e.teamCode.value };
  }

  function restoreForm(v) {
    const f = document.getElementById('register-form');
    if (!f || !v) return;
    const e = f.elements;
    e.ownerName.value = v.ownerName; e.phone.value = v.phone; e.teamName.value = v.teamName; e.teamCode.value = v.teamCode;
  }

  // ---------------------------------------------------------------- team sheet
  const phoneIso = (tm) => (TS.countryByIso(tm.countryIso) || TS.countryByNumber(tm.phone) || {}).iso;

  function contactHtml(tm) {
    if (!tm.phone) return '';
    const text = `Hi ${tm.name}, I found you on ${state.tournament.name}.`;
    return `<div class="contact">
      <span class="contact-l">${TS.flag(phoneIso(tm))}<b>${esc(TS.formatPhone(tm.phone, tm.countryIso))}</b></span>
      <a class="btn small wa" href="${esc(TS.waLink(tm.phone, text))}" target="_blank" rel="noopener">Message on WhatsApp</a></div>`;
  }

  function oppPhoneHtml(m, id) {
    const opp = byId[m.home === id ? m.away : m.home];
    if (!opp || !opp.phone) return '';
    const text = `Hi ${opp.name}, this is about our ${state.tournament.name} match (${stageText(m)}).`;
    return `<a class="opp-phone" href="${esc(TS.waLink(opp.phone, text))}" target="_blank" rel="noopener" title="Open a WhatsApp chat with ${esc(opp.name)}">
      ${TS.flag(phoneIso(opp))}<span>${esc(TS.formatPhone(opp.phone, opp.countryIso))}</span><em>Message ${esc(opp.name)}</em></a>`;
  }

  function matchLine(m, id) {
    const res = m.played ? resultFor(m, id) : '';
    const h = side(m, 'home'), a = side(m, 'away');
    return `<li class="mline">
      <span class="when">${esc(stageText(m))}</span>
      <span class="fx"><span class="${m.home === id ? 'me' : ''}${h.cls ? ' tbd' : ''}">${esc(h.t)}</span>
        <b>${m.played ? `${m.homeScore} – ${m.awayScore}` : 'v'}</b>
        <span class="${m.away === id ? 'me' : ''}${a.cls ? ' tbd' : ''}">${esc(a.t)}</span></span>
      ${res ? `<span class="res r-${res}">${res}</span>` : '<span class="res"></span>'}
      ${oppPhoneHtml(m, id)}
    </li>`;
  }

  function groupLine(id) {
    const tm = byId[id];
    if (!tm || !tm.groupName || !state.groups) return '';
    const g = state.groups[tm.group];
    const row = g && g.standings.find((r) => r.teamId === id);
    return `<br><span class="ts">${esc(tm.groupName)}${row && state.tournament.status !== 'registration' ? `, ${ordinal(row.rank)} in the group` : ''}</span>`;
  }

  function showTeam(id) {
    const tm = byId[id];
    if (!tm) return;
    openTeamId = id;
    const row = state.standings.find((r) => r.teamId === id);
    const mine = state.matches.filter((m) => m.home === id || m.away === id);
    const done = mine.filter((m) => m.played);
    const next = mine.filter((m) => !m.played);
    const stats = row
      ? `<dl class="stats">
          <div><dt>Position</dt><dd>${row.rank}</dd></div><div><dt>Points</dt><dd>${row.points}</dd></div>
          <div><dt>Played</dt><dd>${row.played}</dd></div><div><dt>W / D / L</dt><dd>${row.won} / ${row.drawn} / ${row.lost}</dd></div>
          <div><dt>Goals</dt><dd>${row.gf} : ${row.ga}</dd></div><div><dt>Goal diff.</dt><dd>${TS.signed(row.gd)}</dd></div>
        </dl>
        <p class="form-line">Last 5 matches ${formHtml(row.form)}</p>`
      : '<p class="hint">Standings appear once the league phase starts.</p>';

    $('#modal-root').innerHTML = `
      <div class="modal-back" data-backdrop>
        <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(tm.name)}">
          <button class="x" data-close aria-label="Close">×</button>
          <div class="modal-head"><span class="badge big">${esc(tm.code)}</span>
            <div><h2>${esc(tm.name)}</h2><span class="ts ${esc(tm.status.code)}">${esc(tm.status.text)}</span>
              ${groupLine(id)}</div></div>
          ${contactHtml(tm)}
          ${stats}
          <h3>Upcoming</h3>
          ${next.length ? `<ul class="mlist">${next.map((m) => matchLine(m, id)).join('')}</ul>` : '<p class="hint">No upcoming matches.</p>'}
          <h3>Finished</h3>
          ${done.length ? `<ul class="mlist">${done.map((m) => matchLine(m, id)).join('')}</ul>` : '<p class="hint">No matches played yet.</p>'}
          ${mine.length ? `<div class="modal-foot">${downloadBtn('team', id, 'Download fixtures PNG')}</div>` : ''}
        </div>
      </div>`;
    document.body.classList.add('modal-open');
  }

  function closeTeam() {
    openTeamId = null;
    $('#modal-root').innerHTML = '';
    document.body.classList.remove('modal-open');
  }

  // ---------------------------------------------------------------- registration form
  async function submitRegistration(form) {
    const btn = $('button[type=submit]', form);
    const msg = $('.form-msg', form);
    const f = form.elements;
    msg.className = 'form-msg err';
    msg.textContent = '';
    const phone = TS.readPhone(form);
    if (phone.error) { msg.textContent = phone.error; return; }
    btn.disabled = true;
    try {
      await api('/api/register', {
        method: 'POST',
        body: { ownerName: f.ownerName.value, whatsapp: phone.number, countryIso: phone.iso, teamName: f.teamName.value, teamCode: f.teamCode.value },
      });
      form.reset();
      msg.className = 'form-msg ok';
      msg.textContent = 'Registration received. Once the admin approves it, your team appears on this page.';
      TS.toast('Registration received');
    } catch (e) {
      msg.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  }
})();
