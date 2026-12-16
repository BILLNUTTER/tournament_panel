(function () {
  const { esc, $, $$, api } = TS;
  let st = null;
  let view = 'overview';
  let group = 'L1';
  let scoreQuery = '';
  let scoreFilter = 'all'; // all | todo | done
  let regFilter = null;    // pending | approved | rejected | all
  let regQuery = '';
  const sampleSel = new Set();
  let bound = false;

  const VIEWS = [
    ['overview', 'Overview'],
    ['registrations', 'Registrations'],
    ['setup', 'Tournament setup'],
    ['scores', 'Scores'],
    ['standings', 'Standings and bracket'],
    ['restart', 'New tournament'],
    ['history', 'History'],
  ];

  const VIEW_HEADS = {
    overview: ['Overview', 'Where the tournament stands and what to do next.'],
    registrations: ['Registrations', 'Approve teams. Each approved team is put into a group automatically.'],
    setup: ['Tournament setup', 'Name, number of teams, sample teams, and the start button.'],
    scores: ['Scores', 'Search a team, then enter the result of a match that has been played.'],
    standings: ['Standings and bracket', 'What the public sees: the league table, the groups and the knockouts.'],
    restart: ['New tournament', 'Finish this tournament and begin a new one from registration.'],
    history: ['History', 'Tournaments you chose to keep.'],
  };

  TS.initAdmin = function () {
    document.body.classList.add('admin');
    document.title = 'Admin';
    if (!bound) { bindEvents(); bound = true; }
    if (TS.token.get()) loadState(); else renderLogin();
  };

  const adminApi = async (path, opts = {}) => {
    try {
      return await api(path, { ...opts, admin: true });
    } catch (e) {
      if (e.status === 401) { TS.token.clear(); st = null; renderLogin('Your session ended. Please log in again.'); }
      throw e;
    }
  };

  async function loadState() {
    try {
      st = await adminApi('/api/admin/state');
      render();
    } catch (e) {
      if (e.status !== 401) $('#app').innerHTML = `<div class="boot">${esc(e.message)}</div>`;
    }
  }

  // Runs an action, refreshes the screen, and reports the outcome with a toast.
  async function act(fn, okMsg) {
    try {
      const res = await fn();
      if (res) st = res;
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
      if (okMsg) TS.toast(typeof okMsg === 'function' ? okMsg(res) : okMsg);
      return true;
    } catch (e) {
      if (e.status !== 401) TS.toast(e.message, 'err');
      return false;
    }
  }

  const go = (v) => {
    view = v;
    document.body.classList.remove('nav-open');
    render();
    window.scrollTo(0, 0);
  };

  // ---------------------------------------------------------------- login
  function renderLogin(message) {
    $('#app').innerHTML = `
      <div class="login">
        <form id="login-form" class="login-card" autocomplete="on">
          <p class="sponsor">Website by ${TS.devLink()}</p>
          <h1>Admin login</h1>
          <label>Username<input name="username" autocomplete="username" required autofocus></label>
          <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
          <p class="form-msg ${message ? 'err' : ''}" role="alert">${esc(message || '')}</p>
          <button class="btn primary" type="submit">Log in</button>
          <a class="back" href="/">Back to the public page</a>
        </form>
      </div>`;
  }

  // ---------------------------------------------------------------- shell with sidebar
  function statusText() {
    const s = st.tournament.status;
    return s === 'registration' ? 'Registration' : s === 'running' ? 'Tournament live' : 'Completed';
  }

  function render() {
    const t = st.tournament;
    const pending = st.registrations.filter((r) => r.status === 'pending').length;
    const badge = { registrations: pending, history: st.archives.length };
    const label = VIEWS.find(([k]) => k === view)[1];
    const body = {
      overview: overviewHtml, registrations: regHtml, setup: setupHtml, scores: scoresHtml,
      standings: standingsHtml, restart: restartHtml, history: historyHtml,
    }[view]();
    const head = VIEW_HEADS[view];
    $('#app').innerHTML = `
      <div class="adm">
        <aside class="side" id="side" aria-label="Admin menu">
          <div class="side-brand">
            <p class="sponsor">Admin console</p>
            <h2>${esc(t.name)}</h2>
            <span class="pill ${t.status === 'running' ? 'live' : t.status === 'completed' ? 'done' : 'open'}">${esc(statusText())}</span>
            ${t.demo ? '<span class="pill demo">Demo</span>' : ''}
          </div>
          <nav class="side-nav">
            ${VIEWS.map(([k, l]) => `<button class="${view === k ? 'on' : ''}" data-view="${k}"><span>${esc(l)}</span>${badge[k] ? `<em>${badge[k]}</em>` : ''}</button>`).join('')}
          </nav>
          <div class="side-foot">
            <a class="btn ghost small" href="/" target="_blank" rel="noopener">View public page</a>
            <button class="btn ghost small" data-a="logout">Log out</button>
            <p class="sponsor">Website by ${TS.devLink()}</p>
          </div>
        </aside>
        <div class="side-backdrop" data-a="menu"></div>
        <div class="adm-main">
          <div class="adm-bar"><button class="btn ghost small" data-a="menu" aria-label="Open menu">Menu</button><b>${esc(label)}</b></div>
          <main class="adm-content"><div class="view-head"><h1>${esc(head[0])}</h1><p>${esc(head[1])}</p></div>${body}</main>
        </div>
      </div>`;
    if (view === 'scores') $$('.score-row').forEach(updatePen);
  }

  const teamOptions = (selected) =>
    st.tournament.teamOptions.map((n) => `<option value="${n}"${n === selected ? ' selected' : ''}>${n} teams (${n / st.tournament.groupSize} groups of ${st.tournament.groupSize})</option>`).join('');
  const teamById = () => Object.fromEntries(st.teams.map((x) => [x.id, x]));
  const ord = (n) => { const x = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (x[(v - 20) % 10] || x[v] || x[0]); };
  const stageText = (m) => (m.stage === 'league' ? `${m.groupName ? m.groupName + ', ' : ''}Matchday ${m.round}` : TS.slotName(m.slot));

  // ---------------------------------------------------------------- overview
  function progress() {
    const t = st.tournament;
    const ms = st.matches;
    const league = ms.filter((m) => m.stage === 'league');
    const ko = ms.filter((m) => m.stage !== 'league');
    let stage = 'Registration';
    if (t.status === 'completed') stage = 'Completed';
    else if (t.status === 'running') {
      if (!t.leagueDone) {
        const r = Math.min(...league.filter((m) => !m.played).map((m) => m.round));
        stage = `Group stage, matchday ${r} of ${t.leagueRounds}`;
      } else {
        const next = ['playoff', 'qf', 'sf', 'final'].find((s) => ms.some((m) => m.stage === s && !m.played));
        stage = TS.STAGE_LABEL[next] || 'Knockouts';
      }
    }
    return {
      stage,
      leaguePlayed: league.filter((m) => m.played).length, leagueTotal: league.length,
      koPlayed: ko.filter((m) => m.played).length, koTotal: ko.length,
    };
  }

  function stepperHtml() {
    const t = st.tournament;
    const phase = t.status === 'registration' ? 0 : t.status === 'completed' ? 4 : !t.leagueDone ? 1 : 2;
    const steps = [['Registration', `${t.approvedCount} of ${t.requiredTeams} teams`], ['Group stage', `${t.groupCount} groups`], ['Knockouts', 'Playoffs to final'], ['Finished', 'Champions']];
    return `<ol class="stepper">${steps.map(([h, p], i) => `<li class="${i < phase ? 'done' : i === phase ? 'now' : ''}"><b>${h}</b>${p}</li>`).join('')}</ol>`;
  }

  function overviewHtml() {
    const t = st.tournament;
    const p = progress();
    const pending = st.registrations.filter((r) => r.status === 'pending');
    const champ = t.championId ? st.teams.find((x) => x.id === t.championId) : null;
    const canStart = t.status === 'registration' && t.approvedCount === t.requiredTeams;

    const steps = [];
    if (t.status === 'registration') {
      steps.push([t.approvedCount === t.requiredTeams, `Approve teams: ${t.approvedCount} of ${t.requiredTeams}`, 'registrations', 'Open registrations']);
      steps.push([false, 'Want to try it first? Add sample Premier League teams', 'setup', 'Open setup']);
      steps.push([false, canStart ? 'Everything is ready. Start the tournament' : 'Start the tournament once all places are filled', 'setup', 'Open setup']);
    } else if (t.status === 'running') {
      steps.push([t.leagueDone, `League matches: ${p.leaguePlayed} of ${p.leagueTotal} played`, 'scores', 'Enter scores']);
      steps.push([false, `Knockout matches: ${p.koPlayed} of ${p.koTotal} played`, 'scores', 'Enter scores']);
    } else {
      steps.push([true, `Champions: ${champ ? champ.name : ''}`, 'standings', 'See the bracket']);
      steps.push([false, 'Start a new tournament and choose whether to keep this one', 'restart', 'New tournament']);
    }

    return `
      <section class="panel">
        <h2>Progress</h2>
        ${stepperHtml()}
        <div class="cards">
          <div class="stat"><span>Teams approved</span><b>${t.approvedCount}<small> / ${t.requiredTeams}</small></b></div>
          <div class="stat"><span>Waiting for approval</span><b>${pending.length}</b></div>
          <div class="stat"><span>Current stage</span><b class="txt">${esc(p.stage)}</b></div>
          <div class="stat"><span>Matches played</span><b>${p.leaguePlayed + p.koPlayed}<small> / ${p.leagueTotal + p.koTotal}</small></b></div>
        </div>
      </section>
      <section class="panel">
        <h2>What to do next</h2>
        <ul class="todo">${steps.map(([done, text, v, label]) => `
          <li class="${done ? 'done' : ''}"><span class="tick" aria-hidden="true">${done ? '✓' : ''}</span><span>${esc(text)}</span>
            <button class="btn small ghost" data-view="${v}">${esc(label)}</button></li>`).join('')}</ul>
      </section>
      ${groupsPanel()}
      ${pending.length ? `<section class="panel"><h2>Newest registrations</h2>
        ${pending.slice(0, 5).map((r) => `<div class="hist"><div><b>${esc(r.name)}</b> <span class="badge">${esc(r.code)}</span><br><span class="muted">${esc(r.ownerName)}, ${TS.fmtDateTime(r.createdAt)}</span></div>
          <div class="actions"><button class="btn small primary" data-a="approve" data-id="${r.id}">Approve</button><button class="btn small ghost danger" data-a="reject" data-id="${r.id}">Reject</button></div></div>`).join('')}
      </section>` : ''}`;
  }

  function groupsPanel() {
    if (!st.groups || !st.groups.length) return '';
    const teams = teamById();
    const size = st.tournament.groupSize;
    return `<section class="panel"><h2>Groups</h2>
      <p class="hint">Each approved team is placed in a group automatically (groups of ${size}, filled evenly).</p>
      <div class="group-boxes">${st.groups.map((g) => {
        const names = g.standings.map((r) => teams[r.teamId] ? teams[r.teamId].name : '');
        while (names.length < size) names.push(null);
        return `<div class="group-box"><b>${esc(g.name)}</b><ol>${names.map((n) => (n ? `<li>${esc(n)}</li>` : '<li class="empty-slot">Open place</li>')).join('')}</ol></div>`;
      }).join('')}</div></section>`;
  }

  // ---------------------------------------------------------------- registrations
  function regRow(r, started) {
    const wa = r.whatsapp.replace(/\D/g, '');
    const contact = r.isSample ? '<span class="muted">Sample team</span>' : `<a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">${esc(r.whatsapp)}</a>`;
    const actions = started
      ? '<span class="muted">Locked</span>'
      : r.status === 'pending'
      ? `<button class="btn small primary" data-a="approve" data-id="${r.id}">Approve</button>
         <button class="btn small ghost danger" data-a="reject" data-id="${r.id}">Reject</button>`
      : r.status === 'approved'
      ? `<button class="btn small ghost danger" data-a="reject" data-id="${r.id}">Remove</button>`
      : `<button class="btn small ghost" data-a="approve" data-id="${r.id}">Approve</button>
         <button class="btn small ghost danger" data-a="delete" data-id="${r.id}">Delete</button>`;
    return `<tr>
      <td><b>${esc(r.name)}</b></td><td><span class="badge">${esc(r.code)}</span></td>
      <td>${esc(r.ownerName)}</td><td>${r.groupName ? `<span class="grp">${esc(r.groupName.replace('Group ', ''))}</span>` : '<span class="muted">-</span>'}</td><td>${contact}</td>
      <td class="muted">${TS.fmtDateTime(r.createdAt)}</td>
      <td class="actions">${actions}</td></tr>`;
  }

  function regTable(rows, started) {
    return `<div class="table-wrap"><table class="grid admin-grid"><thead><tr>
        <th class="a-left">Team</th><th>Code</th><th class="a-left">Name</th><th>Group</th><th class="a-left">WhatsApp</th><th class="a-left">Registered</th><th class="a-left"></th>
      </tr></thead><tbody>${rows.map((r) => regRow(r, started)).join('')}</tbody></table></div>`;
  }

  function regResultsHtml() {
    const started = st.tournament.status !== 'registration';
    const q = regQuery.trim().toLowerCase();
    const rows = st.registrations.filter((r) =>
      (regFilter === 'all' || r.status === regFilter) &&
      (!q || [r.name, r.code, r.ownerName, r.whatsapp].some((v) => String(v || '').toLowerCase().includes(q))));
    if (!rows.length) {
      return `<p class="empty">${st.registrations.length ? 'No registrations match this view.' : 'No registrations yet. They appear here as soon as someone signs up on the public page.'}</p>`;
    }
    return regTable(rows, started);
  }

  function regHtml() {
    const t = st.tournament;
    const started = t.status !== 'registration';
    const count = (s) => st.registrations.filter((r) => r.status === s).length;
    if (regFilter === null) regFilter = count('pending') ? 'pending' : 'all';
    const chip = (k, l, n) => `<button class="chip${regFilter === k ? ' on' : ''}" data-rfilter="${k}">${l} <b>${n}</b></button>`;
    return `
      <section class="panel">
        <div class="panel-head"><div><h2>All registrations</h2>
          <p class="hint"><b>${t.approvedCount}</b> of ${t.requiredTeams} teams approved.${started ? ' The tournament has started, so teams are locked.' : ''}</p></div></div>
        <div class="filters">
          <div class="chips" role="group" aria-label="Filter">${chip('pending', 'Waiting', count('pending'))}${chip('approved', 'Approved', count('approved'))}${chip('rejected', 'Rejected', count('rejected'))}${chip('all', 'All', st.registrations.length)}</div>
          <input id="reg-search" type="search" placeholder="Search team, code, name or number" value="${esc(regQuery)}" autocomplete="off" aria-label="Search registrations">
        </div>
        <div id="reg-results">${regResultsHtml()}</div>
      </section>`;
  }

  // ---------------------------------------------------------------- tournament setup
  function sampleHtml() {
    const t = st.tournament;
    const locked = t.status !== 'registration';
    const list = st.sampleTeams;
    const addedCount = list.filter((s) => s.added).length;
    const free = list.filter((s) => !s.added);
    return `
      <section class="panel">
        <h2>Sample teams</h2>
        <p class="hint">Try the whole tournament first. Tick Premier League clubs and add them as sample teams: they join already approved,
          so you can press Start and watch the fixtures, table and knockouts arrange themselves. The public page is marked Demo while sample teams are in.
          Remove them, or use New tournament, when you are ready for real teams.</p>
        <div class="sample-grid">${list.map((s) => `
          <label class="sample${s.added ? ' added' : ''}">
            <input type="checkbox" data-sample="${s.code}" ${s.added || locked ? 'disabled' : ''} ${sampleSel.has(s.code) ? 'checked' : ''}>
            <span class="crest">${esc(s.code)}</span><span class="sn">${esc(s.name)}</span>${s.added ? '<em>Added</em>' : ''}</label>`).join('')}</div>
        <div class="row-btns">
          <button class="btn small ghost" data-a="sample-all" ${locked || !free.length ? 'disabled' : ''}>Tick all</button>
          <button class="btn small ghost" data-a="sample-none" ${locked ? 'disabled' : ''}>Untick all</button>
          <button class="btn small primary" data-a="sample-add" ${locked ? 'disabled' : ''}>Add ticked teams (${sampleSel.size})</button>
          ${addedCount ? `<button class="btn small ghost danger" data-a="sample-remove" ${locked ? 'disabled' : ''}>Remove sample teams (${addedCount})</button>` : ''}
        </div>
        ${locked ? '<p class="hint">Locked while a tournament is running.</p>' : ''}
      </section>`;
  }

  function setupHtml() {
    const t = st.tournament;
    const locked = t.status !== 'registration';
    const canStart = t.status === 'registration' && t.approvedCount === t.requiredTeams;
    const champ = t.championId ? st.teams.find((x) => x.id === t.championId) : null;
    const out = Math.max(0, t.requiredTeams - t.playoffLast);
    return `
      <section class="panel">
        <h2>Tournament name</h2>
        <p class="hint">Shown at the top of the public page, in the browser tab and on every downloaded table.</p>
        <form class="inline-form" data-form="name">
          <input name="tournamentName" value="${esc(t.name)}" maxlength="60" required>
          <button class="btn primary" type="submit">Save name</button>
        </form>
      </section>

      <section class="panel">
        <h2>Number of teams</h2>
        <p class="hint">Pick how many teams play. Teams are put into groups of ${t.groupSize} automatically as you approve them, and each team plays the other ${t.groupSize - 1} in its group. Then the overall league table decides: the top 4 go straight to the quarter-finals, 5th to 12th play the playoffs${out ? `, and the bottom ${out} are eliminated` : ''}.</p>
        <form class="inline-form" data-form="teams">
          <select name="requiredTeams" ${locked ? 'disabled' : ''}>${teamOptions(t.requiredTeams)}</select>
          <button class="btn primary" type="submit" ${locked ? 'disabled' : ''}>Save</button>
        </form>
        ${locked ? '<p class="hint">Locked while a tournament is running. Use New tournament to change it.</p>' : ''}
      </section>

      ${sampleHtml()}

      <section class="panel">
        <h2>Start the tournament</h2>
        ${t.status === 'registration' ? `
          <p>${t.approvedCount} of ${t.requiredTeams} teams approved.
          ${canStart ? 'Everything is ready. Starting draws the fixtures and locks the team list.' : `Approve or add ${t.requiredTeams - t.approvedCount} more to start.`}</p>
          <p><button class="btn primary" data-a="start" ${canStart ? '' : 'disabled'}>Start tournament</button></p>` : ''}
        ${t.status === 'running' ? '<p>The tournament is live. Enter results in Scores, everything else is automatic.</p>' : ''}
        ${t.status === 'completed' ? `<p class="champion-line">Champions: <b>${esc(champ ? champ.name : '')}</b></p>` : ''}
      </section>`;
  }

  // ---------------------------------------------------------------- scores
  function groups() {
    const out = [];
    for (let r = 1; r <= st.tournament.leagueRounds; r++) out.push([`L${r}`, `Matchday ${r}`]);
    out.push(['playoff', 'Knockout playoffs'], ['qf', 'Quarter-finals'], ['sf', 'Semi-finals'], ['final', 'Final']);
    return out;
  }

  function scoreRow(m, teams) {
    const name = (w) => (m[w] && teams[m[w]] ? teams[m[w]].name : m[w + 'Label']);
    const ready = m.home && m.away;
    const ko = m.stage !== 'league';
    return `<div class="score-row${m.played ? ' played' : ''}" data-id="${m.id}" data-ko="${ko ? 1 : 0}">
      <span class="row-tag">${esc(stageText(m))}${m.played ? ' <em>Played</em>' : ''}</span>
      <span class="t home">${esc(name('home'))}</span>
      <input class="hs" type="number" min="0" max="99" inputmode="numeric" value="${m.played ? m.homeScore : ''}" ${ready ? '' : 'disabled'} aria-label="Home score">
      <span class="dash">–</span>
      <input class="as" type="number" min="0" max="99" inputmode="numeric" value="${m.played ? m.awayScore : ''}" ${ready ? '' : 'disabled'} aria-label="Away score">
      <span class="t away">${esc(name('away'))}</span>
      <div class="row-actions">
        ${ko ? `<select class="pen" aria-label="Penalty winner">
          <option value="">Penalty winner (if level after extra time)</option>
          <option value="home"${m.penWinner === 'home' ? ' selected' : ''}>${esc(name('home'))}</option>
          <option value="away"${m.penWinner === 'away' ? ' selected' : ''}>${esc(name('away'))}</option></select>` : ''}
        ${ready ? `<button class="btn small primary" data-a="save" data-id="${m.id}">Save result</button>` : '<span class="muted">Waiting for earlier results</span>'}
        ${m.played ? `<button class="btn small ghost danger" data-a="clear" data-id="${m.id}">Clear</button>` : ''}
      </div></div>`;
  }

  function scoreResultsHtml() {
    const teams = teamById();
    const q = scoreQuery.trim().toLowerCase();
    let list;
    let head = '';
    if (q) {
      const partial = st.teams.filter((t) => t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q));
      const exact = partial.filter((t) => t.name.toLowerCase() === q || t.code.toLowerCase() === q);
      const found = exact.length === 1 ? exact : partial; // a full name or code picks that one team
      if (!found.length) return `<p class="empty">No team matches “${esc(scoreQuery.trim())}”.</p>`;
      const ids = new Set(found.map((t) => t.id));
      list = st.matches.filter((m) => ids.has(m.home) || ids.has(m.away));
      if (found.length > 1) {
        head = `<p class="hint">${found.length} teams match. Tap one to narrow it down.</p>
          <div class="chips">${found.slice(0, 14).map((t) => `<button class="chip" data-pick="${esc(t.name)}">${esc(t.name)}</button>`).join('')}</div>`;
      } else {
        const t = found[0];
        const row = st.standings.find((r) => r.teamId === t.id);
        head = `<div class="team-summary"><span class="crest">${esc(t.code)}</span>
          <div><b>${esc(t.name)}</b><span>${row ? `${ord(row.rank)} in the league, ${row.points} pts, ${row.played} played` : ''}</span></div></div>`;
      }
    } else {
      if (!groups().some(([k]) => k === group)) group = 'L1';
      list = st.matches.filter((m) => (group.startsWith('L') ? m.stage === 'league' && m.round === Number(group.slice(1)) : m.stage === group));
    }
    if (scoreFilter === 'todo') list = list.filter((m) => !m.played);
    if (scoreFilter === 'done') list = list.filter((m) => m.played);
    const rows = list.length ? list.map((m) => scoreRow(m, teams)).join('') : '<p class="empty">No matches to show with this filter.</p>';
    return `${head}<div class="score-list">${rows}</div>`;
  }

  function scoresHtml() {
    const t = st.tournament;
    if (t.status === 'registration') {
      return `<section class="panel"><h2>Scores</h2><p class="empty">Scores open once the tournament starts. Approve all ${t.requiredTeams} teams (or add sample teams), then start it from Tournament setup.</p>
        <button class="btn primary" data-view="setup">Open Tournament setup</button></section>`;
    }
    const chip = (k, l) => `<button class="chip${scoreFilter === k ? ' on' : ''}" data-filter="${k}">${l}</button>`;
    return `
      <section class="panel">
        <div class="panel-head"><div><h2>Enter scores</h2>
          <p class="hint">Search a team to see all of its matches, then fill in the ones that have been played. Standings, qualification and the bracket update by themselves. Changing a result resets any match that depended on it.</p>
          <p class="notice"><b>Group matches:</b> enter the 90-minute score only. <b>Knockout matches (playoffs onward):</b> enter the score after extra time, and if it is still level, choose the penalty winner.</p></div></div>
        <div class="score-tools">
          <input id="score-search" type="search" placeholder="Search a team name or code" value="${esc(scoreQuery)}" autocomplete="off" aria-label="Search a team">
          <div class="chips" role="group" aria-label="Filter">${chip('all', 'All')}${chip('todo', 'To play')}${chip('done', 'Played')}</div>
          <label class="inline">Or browse <select id="group" ${scoreQuery.trim() ? 'disabled' : ''}>${groups().map(([k, l]) => `<option value="${k}"${k === group ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        </div>
        <div id="score-results">${scoreResultsHtml()}</div>
      </section>`;
  }

  function refreshScoreResults() {
    const box = $('#score-results');
    if (!box) return;
    box.innerHTML = scoreResultsHtml();
    $$('.score-row', box).forEach(updatePen);
    const sel = $('#group');
    if (sel) sel.disabled = !!scoreQuery.trim();
  }

  function updatePen(row) {
    const sel = $('.pen', row);
    if (!sel) return;
    const hs = $('.hs', row).value, as = $('.as', row).value;
    sel.style.display = hs !== '' && as !== '' && hs === as ? '' : 'none';
  }

  // ---------------------------------------------------------------- standings and bracket
  function standingsHtml() {
    const t = st.tournament;
    const teams = teamById();
    const table = st.standings.length
      ? `<div class="table-wrap"><table class="grid"><thead><tr><th>#</th><th class="a-left">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead><tbody>
        ${st.standings.map((r) => `<tr${r.zone ? ` class="z-${r.zone}"` : ''}><td>${r.rank}</td><td class="a-left"><b>${esc(teams[r.teamId].name)}</b></td><td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${TS.signed(r.gd)}</td><td><b>${r.points}</b></td></tr>`).join('')}
        </tbody></table></div>`
      : '<p class="empty">No teams yet.</p>';
    const nameOf = (m, w) => (m[w] && teams[m[w]] ? teams[m[w]].name : m[w + 'Label']);
    const ko = ['playoff', 'qf', 'sf', 'final'].map((stage) => `
      <h3>${esc(TS.STAGE_LABEL[stage])}</h3>
      <div class="table-wrap"><table class="grid"><tbody>
        ${st.matches.filter((m) => m.stage === stage).map((m) => `<tr><td class="a-left muted">${esc(TS.slotName(m.slot))}</td>
          <td class="a-right">${esc(nameOf(m, 'home'))}</td><td><b>${m.played ? `${m.homeScore} – ${m.awayScore}` : 'v'}</b></td><td class="a-left">${esc(nameOf(m, 'away'))}</td>
          <td class="a-left winner">${m.winner && teams[m.winner] ? esc(teams[m.winner].name) + (m.penWinner ? ' (pens)' : '') : ''}</td></tr>`).join('')}
      </tbody></table></div>`).join('');
    const groupTables = (st.groups || []).map((g) => `
      <h3>${esc(g.name)}</h3>
      <div class="table-wrap"><table class="grid"><thead><tr><th>#</th><th class="a-left">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead><tbody>
        ${g.standings.map((r) => `<tr><td>${r.rank}</td><td class="a-left"><b>${esc(teams[r.teamId].name)}</b></td><td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${TS.signed(r.gd)}</td><td><b>${r.points}</b></td></tr>`).join('')}
      </tbody></table></div>`).join('');
    return `
      <section class="panel"><h2>League table</h2>
        <p class="hint">${t.leagueDone ? 'League phase finished.' : 'Colours show where each place leads once the league phase is over.'} This is what the public sees.</p>${table}</section>
      <section class="panel"><h2>Groups</h2>
        <p class="hint">Each team plays the other ${t.groupSize - 1} in its group. Group results feed the league table above.</p>${groupTables}</section>
      <section class="panel"><h2>Knockout bracket</h2>
        <p class="hint">Teams fill in automatically from the results. Go to Scores to enter or correct a result.</p>${ko}</section>`;
  }

  // ---------------------------------------------------------------- new tournament
  function restartHtml() {
    const t = st.tournament;
    return `
      <section class="panel">
        <h2>Start fresh</h2>
        <p class="hint">Finish "${esc(t.name)}" and begin again from registration with an empty team list.
          Choose whether the finished tournament is kept in History or deleted.</p>
        <form class="stack" data-form="new">
          <label>New tournament name<input name="tournamentName" placeholder="e.g. Nutterx Champions Cup 2" maxlength="60" required></label>
          <label>Number of teams<select name="requiredTeams">${teamOptions(t.requiredTeams)}</select></label>
          <label class="check"><input type="checkbox" name="keepPrevious" checked>
            <span>Keep the current tournament in History<br><small class="muted">Its tables, fixtures and results stay available to view on the public page. Untick to delete them for good.</small></span></label>
          <div><button class="btn danger" type="submit">Start new tournament</button></div>
        </form>
      </section>`;
  }

  // ---------------------------------------------------------------- history
  function historyHtml() {
    const list = st.archives;
    return `
      <section class="panel">
        <div class="panel-head"><div><h2>Saved tournaments</h2>
          <p class="hint">Tournaments you chose to keep. They also appear on the public page under Past tournaments.</p></div></div>
        ${list.length ? list.map((a) => `
          <div class="hist"><div><b>${esc(a.name)}</b><br><span class="muted">${a.championName ? 'Champions: ' + esc(a.championName) + ', ' : ''}${a.teamCount} teams, saved ${TS.fmtDate(a.savedAt)}</span></div>
            <div class="actions"><a class="btn small ghost" href="/?archive=${esc(a.id)}" target="_blank" rel="noopener">View</a>
            <button class="btn small ghost danger" data-a="delete-archive" data-id="${a.id}" data-name="${esc(a.name)}">Delete</button></div></div>`).join('')
          : '<p class="empty">Nothing saved yet. When you start a new tournament, keep "Keep the current tournament in History" ticked to save it here.</p>'}
      </section>`;
  }

  // ---------------------------------------------------------------- events
  function bindEvents() {
    const isAdmin = () => document.body.classList.contains('admin');

    document.addEventListener('submit', async (e) => {
      if (!isAdmin()) return;
      const form = e.target;
      if (form.id === 'login-form') {
        e.preventDefault();
        const msg = $('.form-msg', form);
        try {
          const res = await api('/api/admin/login', {
            method: 'POST',
            body: { username: form.elements.username.value, password: form.elements.password.value },
          });
          TS.token.set(res.token);
          loadState();
        } catch (err) {
          msg.className = 'form-msg err';
          msg.textContent = err.message;
        }
      } else if (form.dataset.form === 'name') {
        e.preventDefault();
        act(() => adminApi('/api/admin/settings', { method: 'PUT', body: { tournamentName: form.elements.tournamentName.value } }), 'Tournament name saved');
      } else if (form.dataset.form === 'teams') {
        e.preventDefault();
        act(() => adminApi('/api/admin/settings', { method: 'PUT', body: { requiredTeams: Number(form.elements.requiredTeams.value) } }), 'Number of teams saved');
      } else if (form.dataset.form === 'new') {
        e.preventDefault();
        const f = form.elements;
        const keep = f.keepPrevious.checked;
        const name = f.tournamentName.value;
        const ok = await TS.confirm({
          title: keep ? 'Start a new tournament?' : 'Delete everything and start fresh?',
          message: keep
            ? `"${st.tournament.name}" is saved to History, then "${name}" starts from registration with an empty team list.`
            : `All teams, fixtures and results of "${st.tournament.name}" are deleted for good, then "${name}" starts from registration.`,
          confirmText: keep ? 'Start new tournament' : 'Delete and start',
          danger: !keep,
          requireText: keep ? '' : 'RESET',
        });
        if (!ok) return;
        const done = await act(
          () => adminApi('/api/admin/new-tournament', {
            method: 'POST',
            body: { tournamentName: name, requiredTeams: Number(f.requiredTeams.value), keepPrevious: keep, confirm: true },
          }),
          (res) => (res.archivedPrevious ? 'Previous tournament saved to History. New tournament ready.' : 'New tournament ready for registrations.')
        );
        if (done) { sampleSel.clear(); scoreQuery = ''; go('registrations'); }
      }
    });

    document.addEventListener('input', (e) => {
      if (!isAdmin()) return;
      if (e.target.id === 'score-search') { scoreQuery = e.target.value; refreshScoreResults(); return; }
      if (e.target.id === 'reg-search') { regQuery = e.target.value; const box = $('#reg-results'); if (box) box.innerHTML = regResultsHtml(); return; }
      const row = e.target.closest('.score-row');
      if (row) updatePen(row);
    });

    document.addEventListener('change', (e) => {
      if (!isAdmin()) return;
      if (e.target.id === 'group') { group = e.target.value; refreshScoreResults(); }
      if (e.target.dataset && e.target.dataset.sample) {
        if (e.target.checked) sampleSel.add(e.target.dataset.sample); else sampleSel.delete(e.target.dataset.sample);
        const btn = $('[data-a=sample-add]');
        if (btn) btn.textContent = `Add ticked teams (${sampleSel.size})`;
      }
    });

    document.addEventListener('click', async (e) => {
      if (!isAdmin()) return;
      const nav = e.target.closest('[data-view]');
      if (nav) return go(nav.dataset.view);
      const rf = e.target.closest('[data-rfilter]');
      if (rf) { regFilter = rf.dataset.rfilter; render(); return; }
      const filter = e.target.closest('[data-filter]');
      if (filter) { scoreFilter = filter.dataset.filter; render(); return; }
      const pick = e.target.closest('[data-pick]');
      if (pick) { scoreQuery = pick.dataset.pick; const i = $('#score-search'); if (i) i.value = scoreQuery; refreshScoreResults(); return; }
      const btn = e.target.closest('[data-a]');
      if (!btn) return;
      const id = btn.dataset.id;
      switch (btn.dataset.a) {
        case 'menu': document.body.classList.toggle('nav-open'); break;
        case 'logout': TS.token.clear(); st = null; document.body.classList.remove('nav-open'); renderLogin(); break;
        case 'approve': act(() => adminApi(`/api/admin/teams/${id}/approve`, { method: 'POST' }), 'Team approved'); break;
        case 'reject': act(() => adminApi(`/api/admin/teams/${id}/reject`, { method: 'POST' }), 'Team rejected'); break;
        case 'delete':
          if (await TS.confirm({ title: 'Delete this registration?', message: 'It is removed permanently.', confirmText: 'Delete', danger: true })) {
            act(() => adminApi(`/api/admin/teams/${id}`, { method: 'DELETE' }), 'Registration deleted');
          }
          break;
        case 'sample-all': st.sampleTeams.filter((s) => !s.added).forEach((s) => sampleSel.add(s.code)); render(); break;
        case 'sample-none': sampleSel.clear(); render(); break;
        case 'sample-add': {
          if (!sampleSel.size) return TS.toast('Tick at least one sample team first.', 'err');
          const ok = await act(
            () => adminApi('/api/admin/sample-teams', { method: 'POST', body: { codes: [...sampleSel] } }),
            (res) => `${res.sampleAdded} sample team${res.sampleAdded === 1 ? '' : 's'} added and approved`
          );
          if (ok) sampleSel.clear();
          break;
        }
        case 'sample-remove':
          if (await TS.confirm({ title: 'Remove sample teams?', message: 'All sample teams are taken out of the tournament. Real registrations are not affected.', confirmText: 'Remove', danger: true })) {
            act(() => adminApi('/api/admin/sample-teams', { method: 'DELETE' }), 'Sample teams removed');
          }
          break;
        case 'start':
          if (await TS.confirm({ title: 'Start the tournament?', message: `The fixtures are drawn for ${st.tournament.requiredTeams} teams and the team list is locked.`, confirmText: 'Start tournament' })) {
            if (await act(() => adminApi('/api/admin/start', { method: 'POST' }), 'Tournament started. Fixtures are ready.')) go('scores');
          }
          break;
        case 'save': {
          const row = btn.closest('.score-row');
          const body = { homeScore: $('.hs', row).value, awayScore: $('.as', row).value };
          if (row.dataset.ko === '1') body.penWinner = $('.pen', row).value;
          act(() => adminApi(`/api/admin/matches/${id}`, { method: 'PUT', body }), 'Result saved');
          break;
        }
        case 'clear':
          if (await TS.confirm({ title: 'Clear this result?', message: 'Any match that depends on it is reset as well.', confirmText: 'Clear result', danger: true })) {
            act(() => adminApi(`/api/admin/matches/${id}/clear`, { method: 'POST' }), 'Result cleared');
          }
          break;
        case 'delete-archive':
          if (await TS.confirm({ title: 'Delete saved tournament?', message: `"${btn.dataset.name}" is removed from History for good.`, confirmText: 'Delete', danger: true })) {
            act(() => adminApi(`/api/admin/archives/${id}`, { method: 'DELETE' }), 'Removed from History');
          }
          break;
      }
    });
  }
})();
