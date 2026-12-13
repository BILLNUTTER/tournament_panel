(function () {
  const { esc, $, $$, api } = TS;
  let state = null;
  let live = null;
  let viewing = false;
  let lastJson = '';
  let pending = null;
  let openTeamId = null;
  let byId = {};
  const detailsOpen = {};

  // ---------------------------------------------------------------- loading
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
    document.addEventListener('toggle', (e) => {
      const el = e.target;
      if (el.tagName === 'DETAILS' && el.dataset.key) detailsOpen[el.dataset.key] = el.open;
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTeam(); });
    document.addEventListener('focusout', () => setTimeout(applyPending, 250));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

    await load();
    const wanted = new URLSearchParams(location.search).get('archive');
    if (wanted) openArchive(wanted);
    setInterval(load, 20000);
  };

  const signature = (s) => JSON.stringify([s.matches, s.teams, s.tournament, s.archives]);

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
      state = s;
      lastJson = key;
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
    render();
    window.scrollTo(0, 0);
    if (location.search) history.replaceState(null, '', location.pathname);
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
    const items = [{ color: '#35e0a1', label: `1 to ${t.directSpots}: quarter-finals` }];
    if (t.requiredTeams > t.directSpots) items.push({ color: '#ffc24b', label: `${t.directSpots + 1} to ${Math.min(t.playoffLast, t.requiredTeams)}: knockout playoffs` });
    if (t.requiredTeams > t.playoffLast) items.push({ color: '#ff6f7d', label: `${t.playoffLast + 1} to ${t.requiredTeams}: eliminated` });
    return items;
  }

  const RULE_NOTE_GROUP = 'Group matches: 90-minute scores only (no extra time or penalties).';
  const RULE_NOTE_KO = 'Knockouts: scores include extra time; matches still level are decided on penalties.';
  const groupLetter = (team) => (team && team.groupName ? team.groupName.replace('Group ', '') : '');

  function leagueDef() {
    const t = state.tournament;
    const played = state.matches.filter((m) => m.stage === 'league' && m.played).length;
    const status =
      t.status === 'registration'
        ? `${t.approvedCount} of ${t.requiredTeams} teams confirmed`
        : t.leagueDone ? 'Final league standings' : `${played} of ${t.leagueTotal} matches played`;
    return {
      title: 'League table',
      note: RULE_NOTE_GROUP,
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

  function leagueTableHtml() {
    const rows = leagueRows()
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
    return `<div class="table-wrap"><table class="ls">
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

  function groupsHtml() {
    if (!state.groups || !state.groups.length) return '';
    const t = state.tournament;
    return `
      <section id="groups" class="panel">
        <div class="panel-head"><div><h2>Groups</h2>
          <p class="hint">${t.status === 'registration'
            ? 'Teams are placed in a group automatically when they are approved.'
            : `Every team plays the other ${t.groupSize - 1} teams in its group. Results feed the league table above.`}</p></div></div>
        <div class="group-grid">${state.groups.map((g) => `
          <div class="group-card" id="grp-${g.index}">
            <header><h3>${esc(g.name)}</h3>${downloadBtn('group', g.index, 'PNG')}</header>
            <div class="table-wrap">${groupTableHtml(g)}</div>
          </div>`).join('')}</div>
      </section>`;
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

  // ---------------------------------------------------------------- html rendering
  function cellHtml(c, col) {
    let inner;
    if (c && typeof c === 'object') {
      if (c.team) {
        inner = `<button class="team-link" data-team="${esc(c.team)}"><span class="code">${esc(c.code || '')}</span><span class="nm">${esc(c.t)}</span></button>`;
      } else {
        inner = `<span class="${esc(c.cls || '')}">${esc(c.t)}</span>`;
      }
    } else inner = esc(c);
    return `<td class="a-${col.align || 'center'}">${inner}</td>`;
  }

  function tableHtml(def, extraClass = '') {
    const head = def.columns.map((c) => `<th class="a-${c.align || 'center'}">${esc(c.label)}</th>`).join('');
    const body = def.rows
      .map((r) => `<tr${r.zone ? ` class="z-${r.zone}"` : ''}>${r.cells.map((c, i) => cellHtml(c, def.columns[i])).join('')}</tr>`)
      .join('');
    const empty = def.rows.length ? '' : '<p class="empty">Nothing here yet.</p>';
    return `<div class="table-wrap ${extraClass}"><table class="grid"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${empty}`;
  }

  function downloadBtn(kind, arg, label = 'Download PNG') {
    return `<button class="btn ghost small" data-dl="${kind}"${arg !== undefined ? ` data-arg="${esc(arg)}"` : ''}>${label}</button>`;
  }

  function statusPill() {
    const t = state.tournament;
    if (t.status === 'completed') return '<span class="pill done">Completed</span>';
    if (t.status === 'running') return '<span class="pill live">Live</span>';
    return t.registrationOpen
      ? '<span class="pill open">Registration open</span>'
      : '<span class="pill full">Teams confirmed</span>';
  }

  const BAUBLES = `<div class="baubles" aria-hidden="true">
    <div class="bauble"><span class="cord"></span><svg viewBox="0 0 64 70" width="58" height="64"><rect x="26" y="0" width="12" height="9" rx="2" fill="#e9c15a"/><circle cx="32" cy="38" r="26" fill="#d62839"/><path d="M8 33c10 6 38 6 48 0M10 46c12 7 32 7 44 0" stroke="#ffd24a" stroke-width="3" fill="none"/><ellipse cx="22" cy="26" rx="5" ry="10" fill="#fff" opacity=".4" transform="rotate(25 22 26)"/></svg></div>
    <div class="bauble"><span class="cord"></span><svg viewBox="0 0 64 70" width="66" height="73"><rect x="26" y="0" width="12" height="9" rx="2" fill="#e9c15a"/><circle cx="32" cy="38" r="26" fill="#fff8ec" stroke="#0b1d15" stroke-width="2"/><polygon points="32,27 41,33.5 37.6,44 26.4,44 23,33.5" fill="#0b1d15"/><path d="M32 27v-7M41 33.5l7-2.5M37.6 44l5 6M26.4 44l-5 6M23 33.5l-7-2.5" stroke="#0b1d15" stroke-width="2" fill="none"/></svg></div>
    <div class="bauble"><span class="cord"></span><svg viewBox="0 0 64 70" width="54" height="60"><rect x="26" y="0" width="12" height="9" rx="2" fill="#d62839"/><circle cx="32" cy="38" r="26" fill="#ffc94a"/><path d="M32 12l5 10 11 1.5-8 7.5 2 11-10-5.5L22 42l2-11-8-7.5 11-1.5z" fill="#1f8a4c"/><ellipse cx="21" cy="25" rx="4" ry="8" fill="#fff" opacity=".45" transform="rotate(25 21 25)"/></svg></div>
  </div>`;

  function heroHtml() {
    const t = state.tournament;
    const champ = t.championId ? byId[t.championId] : null;
    const started = t.status !== 'registration';
    const pct = Math.min(100, Math.round((t.approvedCount / t.requiredTeams) * 100));
    return `
      <header class="hero">
        ${BAUBLES}
        ${state.archived ? `<div class="archive-banner"><span>Archived tournament, saved ${TS.fmtDate(state.savedAt)}.</span>
          <button class="btn small ghost" data-act="back-live">Back to the current tournament</button></div>` : ''}
        <div class="hero-bar">
          <span class="sponsor">Website by ${TS.devLink()}</span>
          ${state.archived ? '<span class="pill done">Archived</span>' : statusPill()}
        </div>
        <h1>${esc(t.name)}</h1>
        <p class="lede">${t.groupCount
          ? `${t.requiredTeams} clubs in ${t.groupCount} groups of ${t.groupSize}. Everyone plays the other ${t.groupSize - 1} in their group, then the overall top ${t.directSpots} go straight to the quarter-finals and ${t.directSpots + 1}th to ${t.playoffLast}th play the playoffs.`
          : `${t.requiredTeams} clubs, a league phase, playoffs, quarter-finals, semi-finals and a final.`}</p>
        ${state.archived ? '' : '<p class="greeting"><i>★</i> Merry Christmas and good luck to every team <i>★</i></p>'}
        ${t.demo ? '<div class="demo-banner demo-after">Demo mode: sample Premier League clubs are in this tournament, so nothing here is real.</div>' : ''}
        ${started ? '' : `
        <div class="progress" aria-label="Teams confirmed">
          <div class="bar"><i style="width:${pct}%"></i></div>
          <span><b>${t.approvedCount}</b> of ${t.requiredTeams} teams confirmed</span>
        </div>`}
        ${champ ? `<div class="champion"><span class="trophy" aria-hidden="true">★</span><div><small>Champions</small><strong>${esc(champ.name)}</strong></div></div>` : ''}
      </header>`;
  }

  function registerHtml() {
    const t = state.tournament;
    if (state.archived || t.status !== 'registration') return '';
    if (!t.registrationOpen) {
      return `<section id="register" class="panel"><h2>Registration</h2><p class="hint">All ${t.requiredTeams} places are taken. The admin will start the tournament shortly.</p></section>`;
    }
    return `
      <section id="register" class="panel">
        <div class="panel-head"><div><h2>Register your team</h2>
        <p class="hint">Fill in the form. The admin reviews every registration, and approved teams appear on this page.</p></div></div>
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

  const RULE_GROUP = 'Group matches count the 90-minute score only. There is no extra time and no penalties, so a draw stays a draw (1 point each).';
  const RULE_KO = 'Extra time and penalties count from the knockout playoffs onward. A match level after 90 minutes goes to extra time, and if it is still level, to penalties. The score shown includes extra time, and penalties only decide the winner.';

  function rulesHtml() {
    return `
      <section id="rules" class="panel rules">
        <div class="panel-head"><div><h2>Match rules</h2></div></div>
        <div class="rule-cards">
          <div class="rule"><span class="tag">90&prime;</span><b>Group stage</b><p>${RULE_GROUP}</p></div>
          <div class="rule"><span class="tag">ET + PEN</span><b>Knockouts</b><p>${RULE_KO}</p></div>
        </div>
      </section>`;
  }

  function leagueHtml() {
    const t = state.tournament;
    const note =
      t.status === 'registration'
        ? 'Places fill as teams are approved. Positions start counting once the tournament begins.'
        : t.leagueDone
        ? 'Group stage finished. The top 4 are in the quarter-finals; 5th to 12th are in the playoffs.'
        : 'All teams ranked together. Positions update automatically as group results come in. Colours show where each place leads once every group match is played.';
    return `
      <section id="table" class="panel feature">
        <div class="panel-head"><div><h2>League table</h2><p class="hint">${note}</p></div>${downloadBtn('league')}</div>
        ${leagueTableHtml()}
        <ul class="legend">${legendItems().map((l) => `<li><i style="background:${l.color}"></i>${esc(l.label)}</li>`).join('')}</ul>
      </section>`;
  }

  function knockoutHtml() {
    if (state.tournament.status === 'registration') return '';
    const blocks = ['playoff', 'qf', 'sf', 'final']
      .map((stage) => {
        const def = stageDef(stage);
        return `
        <div class="stage" id="ko-${stage}">
          <div class="panel-head"><h3>${esc(def.title)}</h3>${downloadBtn('stage', stage)}</div>
          ${tableHtml(def, 'ko')}
        </div>`;
      })
      .join('');
    return `
      <section id="knockout" class="panel">
        <div class="panel-head"><div><h2>Knockout stage</h2>
        <p class="hint">Teams fill in by themselves as results arrive. Matches level after 90 minutes go to extra time, then penalties.</p></div></div>
        ${blocks}
      </section>`;
  }

  function matchdaysHtml() {
    const t = state.tournament;
    if (t.status === 'registration' || !t.leagueRounds) return '';
    let current = t.leagueRounds;
    for (let r = 1; r <= t.leagueRounds; r++) {
      if (state.matches.some((m) => m.stage === 'league' && m.round === r && !m.played)) { current = r; break; }
    }
    const items = [];
    for (let r = 1; r <= t.leagueRounds; r++) {
      const ms = state.matches.filter((m) => m.stage === 'league' && m.round === r);
      const played = ms.filter((m) => m.played).length;
      const key = 'md' + r;
      const open = key in detailsOpen ? detailsOpen[key] : r === current && !t.leagueDone;
      items.push(`
        <details class="md" data-key="${key}"${open ? ' open' : ''}>
          <summary><span>Matchday ${r}</span><em>${played} of ${ms.length} played</em></summary>
          <div class="md-body">${downloadBtn('md', r)}${tableHtml(matchdayDef(r), 'md')}</div>
        </details>`);
    }
    return `
      <section id="matchdays" class="panel">
        <div class="panel-head"><div><h2>Matchdays</h2><p class="hint">Every group match, home team first. Each team rests on one matchday.</p></div></div>
        ${items.join('')}
      </section>`;
  }

  function teamsHtml() {
    const t = state.tournament;
    const cards = state.teams
      .map(
        (tm) => `<button class="team-card" data-team="${esc(tm.id)}">
          <span class="badge">${esc(tm.code)}</span>
          <span class="tn">${esc(tm.name)}</span>
          ${tm.groupName ? `<span class="grp-tag">${esc(tm.groupName)}</span>` : ''}
          <span class="ts ${esc(tm.status.code)}">${esc(tm.status.text)}</span>
          ${tm.phone ? `<span class="tphone">${TS.flag(phoneIso(tm))}${esc(TS.formatPhone(tm.phone, tm.countryIso))}</span>` : ''}</button>`
      )
      .join('');
    const empty = Array.from({ length: Math.max(0, t.requiredTeams - state.teams.length) }, () => '<div class="team-card ghost"><span class="badge">---</span><span class="tn">Open place</span></div>');
    return `
      <section id="teams" class="panel">
        <div class="panel-head"><div><h2>Teams</h2>
        <p class="hint">Tap a team to see its fixtures, results and standing.</p></div>
        ${state.teams.length ? downloadBtn('teams') : ''}</div>
        <div class="team-grid">${cards}${t.status === 'registration' ? empty.join('') : ''}</div>
      </section>`;
  }

  function historyHtml() {
    const list = state.archived ? [] : state.archives || [];
    if (!list.length) return '';
    return `
      <section id="history" class="panel">
        <div class="panel-head"><div><h2>Past tournaments</h2><p class="hint">Results of earlier tournaments, kept for reference.</p></div></div>
        <div class="archive-list">${list.map((a) => `
          <div class="archive-card"><strong>${esc(a.name)}</strong>
            <span>${a.championName ? 'Champions: ' + esc(a.championName) : 'Not finished'}</span>
            <span>${a.teamCount} teams, saved ${TS.fmtDate(a.savedAt)}</span>
            <button class="btn small ghost" data-act="open-archive" data-id="${esc(a.id)}">View tables</button></div>`).join('')}
        </div>
      </section>`;
  }

  function footerHtml() {
    return `<footer class="foot"><span>Website developed by ${TS.devLink()}</span><span>Tap the name to chat on WhatsApp</span></footer>`;
  }

  function render() {
    byId = Object.fromEntries(state.teams.map((t) => [t.id, t]));
    document.title = state.tournament.name;
    renderNav();
    const kept = captureForm();
    $('#app').innerHTML = [heroHtml(), registerHtml(), rulesHtml(), leagueHtml(), groupsHtml(), knockoutHtml(), matchdaysHtml(), teamsHtml(), historyHtml(), footerHtml()].join('');
    restoreForm(kept);
    TS.syncCountryButton();
    if (openTeamId) {
      if (byId[openTeamId]) showTeam(openTeamId);
      else closeTeam();
    }
  }

  // ---------------------------------------------------------------- top navigation + search
  function navLinks() {
    const t = state.tournament;
    const started = t.status !== 'registration';
    return [
      t.registrationOpen ? ['register', 'Register'] : null,
      ['rules', 'Rules'],
      ['table', 'League table'],
      state.groups && state.groups.length ? ['groups', 'Groups'] : null,
      started ? ['knockout', 'Knockouts'] : null,
      started ? ['matchdays', 'Matchdays'] : null,
      ['teams', 'Teams'],
      !state.archived && (state.archives || []).length ? ['history', 'Past tournaments'] : null,
    ].filter(Boolean);
  }

  let spy = null;
  function renderNav() {
    $('#topnav').hidden = false;
    $('#brand-name').textContent = state.tournament.name;
    $('#nav-links').innerHTML = navLinks().map(([id, l]) => `<a href="#${id}">${esc(l)}</a>`).join('');
    if (spy) spy.disconnect();
    if (!('IntersectionObserver' in window)) return;
    const links = $$('#nav-links a');
    spy = new IntersectionObserver(
      (entries) => entries.forEach((en) => {
        if (en.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + en.target.id));
      }),
      { rootMargin: '-25% 0px -65% 0px' }
    );
    links.forEach((a) => { const el = document.querySelector(a.getAttribute('href')); if (el) spy.observe(el); });
  }

  function sections() {
    const t = state.tournament;
    const list = [{ label: 'League table', go: 'table' }, { label: 'Match rules', go: 'rules' }];
    (state.groups || []).forEach((g) => list.push({ label: g.name, go: 'grp-' + g.index }));
    if (t.status !== 'registration') {
      list.push({ label: 'Knockout stage', go: 'knockout' });
      ['playoff', 'qf', 'sf', 'final'].forEach((st) => list.push({ label: TS.STAGE_LABEL[st], go: 'ko-' + st }));
      for (let r = 1; r <= t.leagueRounds; r++) list.push({ label: 'Matchday ' + r, go: 'md' + r });
    }
    list.push({ label: 'Teams', go: 'teams' });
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
        const go = m.stage === 'league' ? 'md' + m.round : 'ko-' + m.stage;
        return `<button class="sr-item" role="option" data-sr="go" data-go="${go}"><span class="sr-sc">${m.played ? `${m.homeScore}–${m.awayScore}` : 'v'}</span><span class="sr-t">${esc(h)} v ${esc(a)}<small>${esc(stageText(m))}</small></span></button>`;
      }).join(''));
    }
    if (res.jump.length) {
      parts.push('<p class="sr-h">Jump to</p>' + res.jump.map((x) =>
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

  function goTo(target) {
    let el;
    if (/^md\d+$/.test(target)) {
      detailsOpen[target] = true;
      el = document.querySelector(`details[data-key="${target}"]`);
      if (el) el.open = true;
    } else el = document.getElementById(target);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function pickResult(btn) {
    if (btn.dataset.sr === 'team') showTeam(btn.dataset.id);
    else goTo(btn.dataset.go);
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
      if (viewing) backToLive(); else window.scrollTo({ top: 0, behavior: 'smooth' });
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
