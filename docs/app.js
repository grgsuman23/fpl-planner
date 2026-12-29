/* FPL Planner — reads data/latest.json and data/team-<id>.json produced by the GitHub Action. */
(() => {
  const CFG = window.APP_CONFIG || {};
  const $ = s => document.querySelector(s);
  const view = $('#view');
  const state = { tab: 'home', teams: [], chart: 'lead', sub: 'lineup', research: 'players', openLeague: null, data: null, team: null, teamId: null, gwSel: null, squadMode: 'after', pFilter: { pos: 0, max: 15, q: '', sort: 'next' }, tickMode: 'def' };
  try { state.teamId = localStorage.getItem('fplTeamId'); } catch (e) { /* storage blocked */ }

  const CLUB = {
    ARS: ['#EF0107', '#fff'], AVL: ['#670E36', '#95BFE5'], BOU: ['#DA291C', '#000'], BRE: ['#E30613', '#fff'], BHA: ['#0057B8', '#fff'],
    BUR: ['#6C1D45', '#99D6EA'], CHE: ['#034694', '#fff'], CRY: ['#1B458F', '#C4122E'], EVE: ['#003399', '#fff'], FUL: ['#ffffff', '#000'],
    LEE: ['#FFFFFF', '#1D428A'], LEI: ['#003090', '#FDBE11'], LIV: ['#C8102E', '#fff'], MCI: ['#6CABDD', '#1C2C5B'], MUN: ['#DA291C', '#FBE122'],
    NEW: ['#241F20', '#fff'], NFO: ['#DD0000', '#fff'], SOU: ['#D71920', '#fff'], SUN: ['#EB172B', '#fff'], TOT: ['#FFFFFF', '#132257'],
    WHU: ['#7A263A', '#1BB1E7'], WOL: ['#FDB913', '#231F20'], IPS: ['#0044AA', '#fff'], NOR: ['#FFF200', '#00A650'], WAT: ['#FBEE23', '#ED2127'],
    MID: ['#E21A23', '#fff'], SHU: ['#EE2737', '#000'], COV: ['#59CBE8', '#fff'], HUL: ['#F5A12D', '#000'], STK: ['#E03A3E', '#fff'],
  };
  const POSN = { 1: 'GK', 2: 'DEF', 3: 'MID', 4: 'FWD' };
  const CHIP_SHORT = { wildcard: 'WC', freehit: 'FH', bboost: 'BB', '3xc': 'TC' };

  let byId = new Map(), teamsById = new Map();
  const P = id => byId.get(id);
  const pts = (p, gw) => (p && p.pts[gw]) || 0;
  const f1 = v => (v == null ? '–' : (Math.round(v * 10) / 10).toFixed(1));
  const money = v => `£${Number(v).toFixed(1)}m`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Same greedy lineup as the engine (optimal under FPL formation rules)
  function bestLineup(ids, gw) {
    const ps = ids.map(P).filter(Boolean);
    const by = pos => ps.filter(p => p.pos === pos).sort((a, b) => pts(b, gw) - pts(a, gw));
    const gks = by(1); const starters = [gks[0]]; const rest = [];
    const min = { 2: 3, 3: 2, 4: 1 }, max = { 2: 5, 3: 5, 4: 3 }, cnt = { 2: 3, 3: 2, 4: 1 };
    for (const pos of [2, 3, 4]) { const l = by(pos); starters.push(...l.slice(0, min[pos])); rest.push(...l.slice(min[pos])); }
    rest.sort((a, b) => pts(b, gw) - pts(a, gw));
    const bench = [];
    for (const p of rest) { if (starters.length < 11 && cnt[p.pos] < max[p.pos]) { starters.push(p); cnt[p.pos]++; } else bench.push(p); }
    const ranked = [...starters].filter(Boolean).sort((a, b) => pts(b, gw) - pts(a, gw));
    const xi = starters.reduce((a, p) => a + pts(p, gw), 0) + pts(ranked[0], gw);
    return { starters: starters.filter(Boolean).map(p => p.id), bench: [gks[1], ...bench].filter(Boolean).map(p => p.id), captain: ranked[0]?.id, vice: ranked[1]?.id, xi, benchPts: [gks[1], ...bench].filter(Boolean).reduce((a, p) => a + pts(p, gw), 0) };
  }

  async function loadJSON(url) {
    const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  }

  async function load() {
    try {
      state.data = await loadJSON('data/latest.json');
    } catch (e) {
      view.innerHTML = `<div class="empty"><h2>No data yet</h2><p>The first update hasn't run. Open the repository's Actions tab and run “Update FPL data”.</p>${repoLink('actions', 'Open Actions')}</div>`;
      $('#deadline').textContent = 'Waiting for the first data update';
      return;
    }
    byId = new Map(state.data.players.map(p => [p.id, p]));
    try { state.news = await loadJSON('data/news.json'); } catch (e) { state.news = null; }
    teamsById = new Map(state.data.teams.map(t => [t.id, t]));
    state.gwSel = state.data.nextGw;
    const ids = (state.data.teamsAnalysed || []).filter(t => t.ok).map(t => t.id);
    state.teams = (await Promise.all(ids.map(i => loadJSON(`data/team-${i}.json`).catch(() => null)))).filter(Boolean);
    if (!state.teamId && ids.length) state.teamId = String(ids[0]);
    await loadTeam();
    header(); render();
  }

  async function loadTeam() {
    state.team = null;
    if (!state.teamId) return;
    state.team = state.teams.find(t => String(t.id) === String(state.teamId)) || null;
    if (state.team) return;
    try { state.team = await loadJSON(`data/team-${state.teamId}.json`); } catch (e) { state.team = null; }
  }

  function header() {
    const d = state.data;
    $('#gwTitle').textContent = `Gameweek ${d.nextGw}`;
    const dl = new Date(d.deadline);
    const diff = dl - Date.now();
    const days = Math.floor(diff / 864e5), hrs = Math.floor((diff % 864e5) / 36e5);
    const when = dl.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const upd = timeAgo(new Date(d.generatedAt));
    $('#count').innerHTML = diff > 0 ? (days > 0 ? `<b>${days}</b>d <b>${hrs}</b>h` : `<b>${hrs}</b>h <b>${Math.floor((diff % 36e5) / 6e4)}</b>m`) : 'Closed';
    $('#deadline').textContent = `Deadline ${when}. Updated ${upd}.`;
  }
  function timeAgo(t) {
    const m = Math.round((Date.now() - t) / 6e4);
    if (m < 1) return 'just now'; if (m < 60) return `${m}m ago`; const h = Math.round(m / 60); if (h < 48) return `${h}h ago`; return `${Math.round(h / 24)}d ago`;
  }
  function repoLink(path, label, cls = 'btn') {
    if (!CFG.repo) return '';
    return `<a class="${cls}" href="https://github.com/${CFG.repo}/${path}" target="_blank" rel="noopener">${label}</a>`;
  }

  // ---------- Tabs ----------
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => goTab(b.dataset.tab)));
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#backdrop').addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

  function render() {
    if (!state.data) return;
    teamBar();
    ({ home: renderHome, plan: state.sub === 'chips' ? renderChips : renderPlan, transfers: renderTransfers, leagues: renderLeagues, research: state.research === 'fixtures' ? renderFixtures : renderPlayers })[state.tab]();
    subNav();
  }


  // ---------- Shared bits ----------
  const TEAM_VAR = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];
  const colorOf = id => TEAM_VAR[Math.max(0, state.teams.findIndex(t => String(t.id) === String(id))) % 4];
  const int = v => Number(v || 0).toLocaleString('en-GB');
  const short = v => (v >= 1e6 ? `${+(v / 1e6).toFixed(2)}m` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : int(v));
  const CHIP_LONG = { wildcard: 'Wildcard', freehit: 'Free Hit', bboost: 'Bench Boost', '3xc': 'Triple Captain' };
  const ord = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return int(n) + (s[(v - 20) % 10] || s[v] || s[0]); };
  const move = (m, fmt = int) => (m == null ? '<span class="mv same">New</span>' : m > 0 ? `<span class="mv up" aria-label="up ${m}">▲ ${fmt(m)}</span>` : m < 0 ? `<span class="mv down" aria-label="down ${-m}">▼ ${fmt(-m)}</span>` : '<span class="mv same" aria-label="no change">No change</span>');

  function shirt(p) {
    const [a, b] = p.pos === 1 ? ['#F2C230', '#1B2A41'] : (CLUB[p.teamShort] || ['#0C4DA1', '#fff']);
    return `<svg class="shirt" viewBox="0 0 48 44" aria-hidden="true"><path d="M15 3 4 9 0 20l8 4 3-5z" fill="${b}"/><path d="M33 3l11 6 4 11-8 4-3-5z" fill="${b}"/><path d="M15 3c2 5 16 5 18 0l5 4-1 35c-8 2-18 2-26 0L10 7z" fill="${a}"/><path d="M15 3c2 6 16 6 18 0l-2.500-1c-2 4-11 4-13 0z" fill="${b}"/><path d="M15 3 4 9 0 20l8 4 3-5v23c8 2 18 2 26 0V19l3 5 8-4L44 9 33 3" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="1"/></svg>`;
  }

  function teamBar() {
    const el = $('#teams');
    el.innerHTML = state.tab === 'home' || state.tab === 'research' || state.teams.length < 2 ? '' : state.teams.map(t => `<button role="tab" aria-selected="${String(t.id) === String(state.teamId)}" data-team="${t.id}"><i style="background:${colorOf(t.id)}"></i>${esc(t.name)}</button>`).join('');
    el.querySelectorAll('[data-team]').forEach(b => b.onclick = () => pickTeam(b.dataset.team));
  }
  function pickTeam(id, tab) {
    state.teamId = String(id); state.team = state.teams.find(t => String(t.id) === state.teamId) || null; state.squadMode = 'after'; state.autoChip = false; state.openLeague = null;
    try { localStorage.setItem('fplTeamId', state.teamId); } catch (e) { /* ignore */ }
    if (tab) goTab(tab); else render();
  }
  function goTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
    render(); window.scrollTo(0, 0);
  }
  function subNav() {
    const sets = { plan: ['sub', [['lineup', 'Line-up'], ['chips', 'Chips']]], research: ['research', [['players', 'Players'], ['fixtures', 'Fixtures']]] }[state.tab];
    if (!sets) return;
    const [key, items] = sets;
    view.insertAdjacentHTML('afterbegin', `<div class="sub-nav">${items.map(([k, l]) => `<button data-sub="${k}" class="${state[key] === k ? 'on' : ''}">${l}</button>`).join('')}</div>`);
    view.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { state[key] = b.dataset.sub; render(); });
  }

  // ---------- Dashboard ----------
  function renderHome() {
    const d = state.data, ts = state.teams;
    if (!ts.length || !ts[0].history) { view.innerHTML = needTeam('The dashboard fills in once at least one team has been analysed.'); bindNeedTeam(); return; }
    const last = d.lastFinished, avg = Object.fromEntries(d.results.map(r => [r.gw, r.avg]));
    const at = (t, g) => t.history.find(h => h.gw === g);
    const total = ts.reduce((a, t) => a + (t.history.at(-1)?.total || 0), 0), gwSum = ts.reduce((a, t) => a + (at(t, last)?.points || 0), 0);
    const avgSeason = d.results.reduce((a, r) => a + r.avg, 0), ahead = total - avgSeason * ts.length;
    const ranked = [...ts].sort((a, b) => b.history.at(-1).total - a.history.at(-1).total);
    const teamRow = t => {
      const h = t.history.at(-1), prev = t.history.at(-2);
      return `<button class="team-row" data-open="${t.id}"><i style="background:${colorOf(t.id)}"></i>
        <span class="tr-name"><b>${esc(t.name)}</b><small>Rank ${short(h.rank)} ${prev ? move(prev.rank - h.rank, short) : ''}</small></span>
        <span class="tr-gw"><b>${h.points}</b><small>GW${h.gw}</small></span><span class="tr-tot"><b>${int(h.total)}</b><small>Total</small></span></button>`;
    };
    const decision = t => {
      const lu = t.chipTeam ? t.chipTeam.lineup : t.lineup, chip = t.chips.schedule.find(s => s.playNow), r = t.transfers.plans.find(p => p.k === t.transfers.recommended);
      const mv = chip && /wildcard|freehit/.test(chip.chip) ? `Use the ${chip.label} squad` : r?.k ? r.moves.map(m => `<span class="nb"><span class="out">${esc(P(m.out)?.name)}</span> → <span class="in">${esc(P(m.in)?.name)}</span></span>`).join('<br>') : 'Save the transfer';
      return `<button class="decide" data-open="${t.id}"><span class="dh"><i style="background:${colorOf(t.id)}"></i><b>${esc(t.name)}</b><small>${t.freeTransfers} free</small></span><span class="dm">${mv}</span>
        <span class="dc"><small>Captain</small><b>${esc(P(lu.captain)?.name)}</b>${chip ? `<span class="pill red">${chip.label}</span>` : ''}</span></button>`;
    };
    const weeks = d.results.map(r => r.gw).reverse();
    view.innerHTML = `<section class="hero"><div class="hero-n">${int(total)}</div><p>points across ${ts.length} team${ts.length > 1 ? 's' : ''}, ${int(Math.abs(ahead))} ${ahead >= 0 ? 'more' : 'fewer'} than ${ts.length > 1 ? `${ts.length} average managers` : 'the average manager'}. GW${last} brought ${gwSum}.</p></section>
      <section class="block flush"><div class="team-rows">${ranked.map(teamRow).join('')}</div></section>
      <section class="block"><h2>GW${d.nextGw} decisions</h2><div class="decides">${ts.map(decision).join('')}</div></section>
      <section class="block"><h2>Season so far</h2>
        <div class="seg">${[['lead', 'Lead on average'], ['gw', 'Weekly'], ['rank', 'Rank']].map(([k, l]) => `<button data-ch="${k}" class="${state.chart === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="legend">${ts.map(t => `<span><i style="background:${colorOf(t.id)}"></i>${esc(t.name)}</span>`).join('')}${state.chart === 'gw' ? '<span><i class="dash"></i>FPL average</span>' : ''}</div>
        <div class="chart" id="chart"></div></section>
      <section class="block"><h2>Points by gameweek</h2>
        <div class="tbl-wrap"><table class="gwt"><thead><tr><th>GW</th>${ts.map(t => `<th class="r"><i class="dot" style="background:${colorOf(t.id)}"></i>${esc(t.name.split(' ')[0])}</th>`).join('')}<th class="r">All</th><th class="r">Avg</th></tr></thead><tbody>
        ${weeks.map(g => { const row = ts.map(t => at(t, g)), best = Math.max(...row.map(h => h?.points ?? -1)); return `<tr><td>${g}</td>${row.map(h => `<td class="r">${h ? `${h.chip ? `<span class="chip-tag" title="${CHIP_LONG[h.chip]}">${CHIP_SHORT[h.chip]}</span>` : ''}${ts.length > 1 && h.points === best ? `<b class="wk">${h.points}</b>` : h.points}` : '–'}</td>`).join('')}<td class="r"><b>${row.reduce((a, h) => a + (h?.points || 0), 0)}</b></td><td class="r muted">${avg[g]}</td></tr>`; }).join('')}
        </tbody><tfoot><tr><td>All</td>${ts.map(t => `<td class="r">${int(t.history.at(-1).total)}</td>`).join('')}<td class="r">${int(total)}</td><td class="r">${int(avgSeason)}</td></tr></tfoot></table></div>
        <p class="sub">Bold marks the best of your teams that week. Points are after any hits.</p></section>
      <section class="block"><h2>Side by side</h2><div class="tbl-wrap"><table class="gwt"><thead><tr><th></th>${ts.map(t => `<th class="r">${esc(t.name.split(' ')[0])}</th>`).join('')}</tr></thead><tbody>
        ${[['Best week', t => { const b = [...t.history].sort((a, c) => c.points - a.points)[0]; return `${b.points} <small class="muted">GW${b.gw}</small>`; }], ['Weeks above average', t => `${t.history.filter(h => h.points > avg[h.gw]).length} of ${t.history.length}`], ['Points left on bench', t => t.history.reduce((a, h) => a + (h.bench || 0), 0)], ['Points lost to hits', t => t.history.reduce((a, h) => a + h.hit, 0)], ['Team value', t => money(t.history.at(-1).value)], ['Chips left', t => t.chips.available.map(c => CHIP_SHORT[c]).join(', ') || 'None']].map(([l, f]) => `<tr><td>${l}</td>${ts.map(t => `<td class="r">${f(t)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></section>`;
    view.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { state.sub = 'lineup'; pickTeam(b.dataset.open, 'plan'); });
    view.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => { const y = window.scrollY; state.chart = b.dataset.ch; render(); window.scrollTo(0, y); });
    drawChart(avg);
  }

  function drawChart(avg) {
    const box = $('#chart'); if (!box) return;
    const gws = state.data.results.map(r => r.gw), mode = state.chart;
    const series = state.teams.map(t => { let run = 0; return { name: t.name, color: colorOf(t.id), v: gws.map(g => { const h = t.history.find(x => x.gw === g); if (!h) return null; run += h.points - avg[g]; return mode === 'lead' ? run : mode === 'gw' ? h.points : h.rank; }) }; });
    if (mode === 'gw') series.push({ name: 'FPL average', color: 'var(--muted)', dash: true, v: gws.map(g => avg[g]) });
    const W = Math.max(300, box.clientWidth), H = 220, L = mode === 'rank' ? 40 : 34, R = 10, T = 10, B = 24;
    const all = series.flatMap(s => s.v).filter(v => v != null), log = mode === 'rank', f = v => (log ? -Math.log10(v) : v);
    let ticks;
    if (log) ticks = [1e3, 1e4, 1e5, 3e5, 1e6, 3e6, 1e7].filter(x => x >= Math.min(...all) / 1.8 && x <= Math.max(...all) * 1.8);
    else { const lo = Math.min(0, ...all), hi = Math.max(...all), st = [5, 10, 20, 25, 50, 100].find(x => (hi - lo) / x <= 5) || 200; ticks = []; for (let x = Math.floor(lo / st) * st; x < hi + st; x += st) ticks.push(x); }
    const lo = Math.min(...ticks.map(f), ...all.map(f)), hi = Math.max(...ticks.map(f), ...all.map(f));
    const X = i => L + (gws.length < 2 ? 0 : i * (W - L - R) / (gws.length - 1)), Y = v => T + (hi - f(v)) / (hi - lo || 1) * (H - T - B);
    const fmt = v => (mode === 'rank' ? short(v) : mode === 'lead' && v > 0 ? `+${v}` : String(v));
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart, one line per team, by gameweek. The same numbers are in the table below.">
      ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? 'zero' : 'grid'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('')}
      ${gws.map((g, i) => ((gws.length - 1 - i) % Math.ceil(gws.length / 8) === 0 ? `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${g}</text>` : '')).join('')}
      ${series.map(s => `<polyline points="${s.v.map((v, i) => (v == null ? '' : `${X(i)},${Y(v)}`)).join(' ')}" fill="none" style="stroke:${s.color}" stroke-width="2" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="4 4"' : ''}/>${s.dash ? '' : `<circle cx="${X(gws.length - 1)}" cy="${Y(s.v.at(-1))}" r="4.500" style="fill:${s.color}" class="ring"/>`}`).join('')}
      <line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/></svg><div class="tip" hidden></div>`;
    const svg = box.firstElementChild, tip = box.querySelector('.tip'), cross = box.querySelector('.cross');
    const show = e => {
      const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(gws.length - 1, Math.round((e.clientX - r.left - L) / ((W - L - R) / Math.max(1, gws.length - 1)))));
      cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible'); tip.hidden = false;
      tip.innerHTML = `<b>GW${gws[i]}</b>${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}<b>${s.v[i] == null ? '–' : fmt(s.v[i])}</b></span>`).join('')}`;
      tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, X(i) > W / 2 ? X(i) - tip.offsetWidth - 10 : X(i) + 10))}px`;
    };
    svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  }

  // ---------- Leagues ----------
  function renderLeagues() {
    const t = state.team;
    if (!t?.leagues) { view.innerHTML = needTeam('League standings need your team ID.'); bindNeedTeam(); return; }
    const ls = t.leagues, mini = ls.filter(l => l.table || (l.type === 'private' && l.kind === 'h2h')), other = ls.filter(l => !mini.includes(l) && l.type === 'private'), global = ls.filter(l => l.type === 'global');
    const moved = ls.filter(l => l.move != null), up = moved.filter(l => l.move > 0).length, down = moved.filter(l => l.move < 0).length;
    const pct = l => (l.size ? Math.max(1, Math.ceil(l.rank / l.size * 100)) : null);
    const row = l => `<li><div><div class="t">${esc(l.name)}</div><div class="s">${l.size ? `of ${int(l.size)}, top ${pct(l)}%` : l.kind === 'h2h' ? 'Head to head' : ''}</div></div><div class="lr"><b>${l.rank < 1e5 ? ord(l.rank) : short(l.rank)}</b>${move(l.move, short)}</div></li>`;
    const card = l => {
      const i = l.table ? l.table.findIndex(r => String(r.id) === String(t.id)) : -1, me = l.table?.[i], above = l.table?.[i - 1], below = l.table?.[i + 1];
      const open = state.openLeague === l.id;
      return `<div class="league"><div class="lg-top"><div class="lg-rank">${ord(l.rank)}</div><div class="lg-name"><b>${esc(l.name)}</b><small>${l.size ? `${l.size} teams` : 'Head to head'}</small></div><div class="lg-mv">${move(l.move)}${l.move ? `<small>was ${ord(l.lastRank)}</small>` : ''}</div></div>
        ${me ? `<p class="gap">${above ? `${above.total - me.total} pts behind ${esc(above.name)}` : 'You lead this league'}${below ? `, ${me.total - below.total} ahead of ${esc(below.name)}` : ''}.</p>
        <button class="link" data-lg="${l.id}" aria-expanded="${open}">${open ? 'Hide table' : 'Show table'}</button>
        ${open ? `<table class="stand"><thead><tr><th>#</th><th>Team</th><th class="r">GW</th><th class="r">Total</th></tr></thead><tbody>${l.table.map(r => `<tr class="${r.id ? 'mine' : ''}"><td>${r.rank}<span class="tiny ${r.move > 0 ? 'up' : r.move < 0 ? 'down' : ''}">${r.move > 0 ? '▲' : r.move < 0 ? '▼' : ''}</span></td><td>${r.id ? `<i class="dot" style="background:${colorOf(r.id)}"></i>` : ''}${esc(r.name)}</td><td class="r">${r.gw}</td><td class="r"><b>${int(r.total)}</b></td></tr>`).join('')}</tbody></table>` : ''}` : ''}</div>`;
    };
    view.innerHTML = `<section class="block"><h2>League movement after GW${t.lastEvent}</h2><p class="big-line"><span class="mv up">▲ ${up}</span> up <span class="mv down">▼ ${down}</span> down <span class="muted">${moved.length - up - down} unchanged</span></p></section>
      ${mini.length ? `<section class="block"><h2>Mini-leagues</h2>${mini.map(card).join('')}</section>` : ''}
      ${other.length ? `<section class="block"><h2>Larger leagues</h2><ul class="list">${other.map(row).join('')}</ul></section>` : ''}
      <section class="block"><h2>Country and global</h2><ul class="list">${global.map(row).join('')}</ul></section>`;
    view.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => { const y = window.scrollY; state.openLeague = state.openLeague === b.dataset.lg ? null : b.dataset.lg; render(); window.scrollTo(0, y); });
  }

  // ---------- Transfer builder ----------
  // Drafts live on this phone only. This app holds no FPL login by design (FPL's terms bar shared access and automation), so the last step happens in FPL itself.
  const draftKey = t => `fplDraft:${t.id}:${state.data.nextGw}`;
  const drafts = {};
  function suggested(t) {
    const pair = (outs, ins) => { const left = [...ins]; return outs.map(o => { const k = left.findIndex(i => P(i)?.pos === P(o)?.pos); return { out: o, in: k < 0 ? null : left.splice(k, 1)[0] }; }).filter(m => m.in); };
    if (t.chipTeam) { const own = t.squad.map(q => q.id), to = t.chipTeam.squad; return { chip: t.chipTeam.chip, moves: pair(own.filter(i => !to.includes(i)), to.filter(i => !own.includes(i))) }; }
    const r = t.transfers.plans.find(p => p.k === t.transfers.recommended);
    const c = t.chips.schedule.find(x => x.playNow);
    return { chip: c?.chip || null, moves: (r?.moves || []).filter(m => m.in).map(m => ({ out: m.out, in: m.in })) };
  }
  function draftOf(t) {
    const k = draftKey(t); if (drafts[k]) return drafts[k];
    let d = null; try { d = JSON.parse(localStorage.getItem(k)); } catch (e) { /* storage blocked */ }
    const own = new Set(t.squad.map(q => q.id));
    if (!d?.edited || !d.moves.every(m => own.has(m.out) && P(m.in) && !own.has(m.in))) d = { ...suggested(t), done: d?.done || [], edited: false };
    return (drafts[k] = d);
  }
  function saveDraft(t) { try { localStorage.setItem(draftKey(t), JSON.stringify(drafts[draftKey(t)])); } catch (e) { /* ignore */ } }
  const sellOf = (t, id) => t.squad.find(q => q.id === id)?.sell ?? P(id)?.price ?? 0;
  function draftCheck(t, moves, chip) {
    const outs = moves.map(m => m.out), ids = [...t.squad.map(q => q.id).filter(i => !outs.includes(i)), ...moves.map(m => m.in)];
    const bank = Math.round((t.bank + moves.reduce((a, m) => a + sellOf(t, m.out) - P(m.in).price, 0)) * 10) / 10;
    const clubs = {}; ids.forEach(i => { const c = P(i)?.teamShort; clubs[c] = (clubs[c] || 0) + 1; });
    const free = chip === 'wildcard' || chip === 'freehit', hit = free ? 0 : 4 * Math.max(0, moves.length - t.freeTransfers);
    const problems = [];
    if (bank < 0) problems.push(`You're ${money(-bank)} over budget.`);
    Object.entries(clubs).filter(([, n]) => n > 3).forEach(([c, n]) => problems.push(`${n} players from ${c}. The limit is 3.`));
    if (new Set(ids).size !== 15) problems.push('The same player is in twice.');
    const g = state.data.nextGw, gws = chip === 'freehit' ? [g] : state.data.gws.slice(0, 6), sum = x => gws.reduce((a, w) => a + bestLineup(x, w).xi, 0);
    return { ids, bank, hit, free, problems, gain: sum(ids) - sum(t.squad.map(q => q.id)) - hit, gws };
  }
  function draftBlock(t) {
    const d = draftOf(t), c = draftCheck(t, d.moves, d.chip), g = state.data.nextGw, closed = new Date(state.data.deadline) < Date.now();
    const sent = d.done.length && d.done.length >= d.moves.length;
    return `<section class="block"><h2>${esc(t.name)}: GW${g} transfers</h2>
      <p class="sub">${d.edited ? 'Your own version.' : 'Filled in with the recommended moves.'} Change anything, then finish in FPL.${d.chip ? ` Uses your <b>${CHIP_LONG[d.chip]}</b>.` : ''}</p>
      ${d.moves.map((m, i) => `<div class="swap"><div><span class="out">${esc(P(m.out)?.name)}</span><small>${P(m.out)?.posName} ${money(sellOf(t, m.out))}</small></div><span class="muted" aria-hidden="true">→</span><div><span class="in">${esc(P(m.in)?.name)}</span><small>${esc(P(m.in)?.teamShort)} ${money(P(m.in)?.price)}</small></div>
        <button class="mini" data-swap="${i}" aria-label="Change ${esc(P(m.in)?.name)}">Edit</button><button class="mini x" data-drop="${i}" aria-label="Keep ${esc(P(m.out)?.name)}">✕</button></div>`).join('') || '<p>No transfers. You save the free one.</p>'}
      <div class="draft-sum"><span><b>${c.free ? 'Unlimited' : `${d.moves.length} of ${t.freeTransfers}`}</b><small>free used</small></span><span><b class="${c.hit ? 'down' : ''}">${c.hit ? `−${c.hit}` : '0'}</b><small>points cost</small></span><span><b class="${c.bank < 0 ? 'down' : ''}">${c.bank < 0 ? '−' : ''}${money(Math.abs(c.bank))}</b><small>bank after</small></span><span><b class="${c.gain > 0 ? 'up' : c.gain < 0 ? 'down' : ''}">${c.gain > 0 ? '+' : ''}${f1(c.gain)}</b><small>${c.gws.length > 1 ? `next ${c.gws.length} GWs` : `GW${g}`}</small></span></div>
      ${c.problems.map(x => `<div class="note">${esc(x)}</div>`).join('')}
      <div class="draft-act"><button class="btn alt" data-add>Add a swap</button>${d.edited ? '<button class="btn alt" data-reset>Use recommended</button>' : ''}<button class="btn go" data-finish ${c.problems.length || closed ? 'disabled' : ''}>${closed ? 'Deadline passed' : sent ? 'Marked done. Open steps' : 'Finish in FPL'}</button></div></section>`;
  }
  function bindDraft(t) {
    const d = draftOf(t), redo = () => { d.edited = true; d.done = []; saveDraft(t); const y = window.scrollY; closeSheet(); render(); window.scrollTo(0, y); };
    const pickIn = (out, i) => {
      const others = d.moves.filter((m, k) => k !== i), base = draftCheck(t, others, d.chip), own = new Set(base.ids), room = base.bank + sellOf(t, out), g = state.data.nextGw;
      const gws = d.chip === 'freehit' ? [g] : state.data.gws.slice(0, 6), six = p => gws.reduce((a, w) => a + pts(p, w), 0);
      const list = q => state.data.players.filter(p => p.pos === P(out).pos && !own.has(p.id) && p.id !== out && p.price <= room + 1e-6 && (!q || p.name.toLowerCase().includes(q) || p.teamShort.toLowerCase() === q)
        && base.ids.filter(x => x !== out && P(x)?.team === p.team).length < 3).sort((a, b) => six(b) - six(a)).slice(0, 30);
      const rows = q => list(q).map(p => `<li class="click" data-in="${p.id}"><div><div class="t">${esc(p.name)} <span class="muted">${esc(p.teamShort)}</span></div><div class="s">${money(p.price)}, ${esc((p.fixtures[g] || []).join(', ') || 'no game')}${p.status !== 'a' ? `. ${esc(p.news || 'Doubtful')}` : ''}</div></div><div class="num" style="font-size:18px">${f1(six(p))}</div></li>`).join('') || '<li>No player fits this budget.</li>';
      openSheet(`<h2>Replace ${esc(P(out).name)}</h2><p class="sub">Up to ${money(room)}. Sorted by expected points${gws.length > 1 ? ' over the next 6 gameweeks' : ` in GW${g}`}.</p><div class="field"><input id="inq" placeholder="Search a player or club" aria-label="Search"></div><ul class="list" id="inlist">${rows('')}</ul>`);
      const bind = () => document.querySelectorAll('[data-in]').forEach(b => b.onclick = () => { const m = { out, in: Number(b.dataset.in) }; if (i == null) d.moves.push(m); else d.moves[i] = m; redo(); });
      bind(); $('#inq').oninput = e => { $('#inlist').innerHTML = rows(e.target.value.trim().toLowerCase()); bind(); };
    };
    view.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => pickIn(d.moves[b.dataset.swap].out, Number(b.dataset.swap)));
    view.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { d.moves.splice(Number(b.dataset.drop), 1); redo(); });
    view.querySelector('[data-reset]')?.addEventListener('click', () => { delete drafts[draftKey(t)]; try { localStorage.removeItem(draftKey(t)); } catch (e) { /* ignore */ } render(); });
    view.querySelector('[data-add]')?.addEventListener('click', () => {
      const gone = new Set(d.moves.map(m => m.out));
      openSheet(`<h2>Who is going out?</h2><ul class="list">${t.squad.filter(q => !gone.has(q.id)).sort((a, b) => P(a.id).pos - P(b.id).pos).map(q => `<li class="click" data-out="${q.id}"><div><div class="t">${esc(P(q.id).name)}</div><div class="s">${P(q.id).posName} ${esc(P(q.id).teamShort)}</div></div><div class="num">${money(q.sell)}</div></li>`).join('')}</ul>`);
      document.querySelectorAll('[data-out]').forEach(b => b.onclick = () => pickIn(Number(b.dataset.out), null));
    });
    view.querySelector('[data-finish]')?.addEventListener('click', () => finishSheet(t));
  }
  function finishSheet(t) {
    const d = draftOf(t), c = draftCheck(t, d.moves, d.chip), g = state.data.nextGw, lu = bestLineup(c.ids, g);
    const line = m => `${P(m.out).name} → ${P(m.in).name}`;
    const chipAt = d.chip === 'wildcard' || d.chip === 'freehit' ? 'On the Transfers page' : 'On the Pick Team page';
    openSheet(`<h2>Finish in FPL: ${esc(t.name)}</h2>
      <p class="sub">This app never asks for your FPL login, so the last step is in FPL. Sign in there as <b>${esc(t.name)}</b>, then tick these off as you go.</p>
      <ol class="steps">${d.chip ? `<li><b>${chipAt}, play ${CHIP_LONG[d.chip]}.</b></li>` : ''}
      ${d.moves.length ? `<li><b>Make ${d.moves.length === 1 ? 'this transfer' : `these ${d.moves.length} transfers`}</b>${d.moves.map((m, i) => `<label class="tick"><input type="checkbox" data-done="${i}" ${d.done.includes(i) ? 'checked' : ''}><span><span class="out">${esc(P(m.out).name)}</span> → <span class="in">${esc(P(m.in).name)}</span> <small class="muted">${esc(P(m.in).teamShort)} ${money(P(m.in).price)}</small></span></label>`).join('')}</li>
      <li><b>Before you confirm,</b> check FPL shows ${c.free ? 'the chip as active' : c.hit ? `a cost of ${c.hit} points` : 'a cost of 0 points'} and about ${money(c.bank)} in the bank.</li>` : ''}
      <li><b>Set your captain:</b> ${esc(P(lu.captain)?.name)}, vice ${esc(P(lu.vice)?.name)}.</li>
      <li><b>Bench, in order:</b> ${lu.bench.map(i => esc(P(i).name)).join(', ')}.</li></ol>
      <div class="draft-act"><button class="btn alt" id="copyT">Copy list</button><a class="btn go" href="https://fantasy.premierleague.com/transfers" target="_blank" rel="noopener">Open FPL</a></div>`);
    document.querySelectorAll('[data-done]').forEach(b => b.onchange = () => { d.done = [...document.querySelectorAll('[data-done]:checked')].map(x => Number(x.dataset.done)); saveDraft(t); render(); });
    $('#copyT').onclick = async e => {
      const text = [`${t.name}, GW${g}`, d.chip ? `Chip: ${CHIP_LONG[d.chip]}` : '', ...d.moves.map(line), `Captain: ${P(lu.captain)?.name}, vice: ${P(lu.vice)?.name}`, `Bench: ${lu.bench.map(i => P(i).name).join(', ')}`].filter(Boolean).join('\n');
      try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch (err) { e.target.textContent = 'Copy blocked by browser'; }
    };
  }

  // ---------- Buy / sell targets ----------
  function targetsBlock(t) {
    const g = t.targets; if (!g) return '';
    const tag = { sell: ['Sell', 'red'], buy: ['Buy', 'green'], consider: ['Consider', 'ghost'] };
    const row = side => x => { const p = P(x.id), s = P(x.swap); if (!p || !s) return ''; const [l, c] = tag[x.level];
      return `<li data-pid="${x.id}" class="click tgt">${shirt(p)}<div><div class="t">${esc(p.name)} <span class="pill ${c}">${l}</span></div><div class="s">${p.posName} ${money(side === 'sell' ? t.squad.find(q => q.id === x.id)?.sell ?? p.price : p.price)}, ${esc((p.fixtures[state.data.nextGw] || []).join(', ') || 'no game')}. ${esc(x.why.join('. '))}.</div>
        <div class="s">${side === 'sell' ? 'Best replacement' : 'In place of'}: <b>${esc(s.name)}</b></div></div><div class="gain pos">+${f1(x.gain)}</div></li>`; };
    return `<section class="block"><h2>Sell targets</h2><p class="sub">Points gained over the next 6 gameweeks by swapping this one player for the best replacement you can afford.</p>
      ${g.sell.length ? `<ul class="list">${g.sell.map(row('sell')).join('')}</ul>` : '<p>Nobody needs to go this week.</p>'}</section>
      <section class="block"><h2>Buy targets</h2>${g.buy.length ? `<ul class="list">${g.buy.map(row('buy')).join('')}</ul>` : '<p>No affordable player improves this squad by a point or more.</p>'}
      <p class="sub">Each gain is for one swap on its own. The plans below work out the best combination.</p></section>`;
  }
  function marketBlock() {
    const m = state.data.market; if (!m) return '';
    const cls = { 'Good buy': 'green', Avoid: 'red', Hold: 'green', Sell: 'red' };
    const col = (title, rows) => `<h3>${title}</h3><ul class="list">${rows.map(x => { const p = P(x.id); return p ? `<li data-pid="${p.id}" class="click"><div><div class="t">${esc(p.name)} <span class="muted">${esc(p.teamShort)}</span></div><div class="s">${short(x.count)} transfers${x.dCost ? `, price ${x.dCost > 0 ? 'up' : 'down'} £${Math.abs(x.dCost).toFixed(1)}m` : ''}</div></div><span class="pill ${cls[x.view]}">${x.view}</span></li>` : ''; }).join('')}</ul>`;
    return `<section class="block"><h2>What other managers are doing</h2><p class="sub">Most transferred players across FPL this week, with the model's view of each.</p>${col('Being bought', m.in)}${col('Being sold', m.out)}</section>`;
  }

  // ---------- Plan ----------
  function renderPlan() {
    const d = state.data, t = state.team, gw = state.gwSel;
    let html = '';
    if (!t) {
      html += `<section class="block"><h2>Best squad from scratch</h2>
        <p class="sub">A £${d.wildcard?.cost ?? 100}m squad optimised over GW${d.gws[0]}–${d.gws[Math.min(5, d.gws.length - 1)]}. Add your team ID to get transfers and chip timing for your own squad.</p>
        <button class="btn" id="addTeam">Add my team ID</button></section>`;
    } else {
      html += planSummary(t);
    }
    const squad = currentSquadIds();
    const chipWeeks = t ? Object.fromEntries(t.chips.schedule.filter(s => s.gw).map(s => [s.gw, s.chip])) : {};
    html += `<section class="block">
      <div class="seg" role="tablist" aria-label="Gameweek">${d.gws.map(g => `<button class="${g === gw ? 'on' : ''} ${chipWeeks[g] ? 'chipwk' : ''}" data-gw="${g}">GW${g}${chipWeeks[g] ? ` · ${CHIP_SHORT[chipWeeks[g]]}` : ''}</button>`).join('')}</div>`;
    if (t) {
      const modes = [['after', 'After transfers'], ['current', 'Current squad']];
      if (t.chipTeam && !(t.chipTeam.chip === 'freehit' && gw !== d.nextGw)) modes.push(['chip', `${t.chipTeam.chip === 'wildcard' ? 'Wildcard' : 'Free Hit'} squad`]);
      html += `<div class="seg">${modes.map(([k, l]) => `<button data-mode="${k}" class="${(modes.some(m => m[0] === state.squadMode) ? state.squadMode : 'after') === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    }
    html += pitch(squad, gw, t ? newIns() : new Set());
    html += `</section>`;
    html += startBench(squad, gw);
    html += teamNews();
    if (!t) html += generalExtras();
    view.innerHTML = html;
    view.querySelectorAll('[data-gw]').forEach(b => b.onclick = () => { state.gwSel = Number(b.dataset.gw); render(); });
    view.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { state.squadMode = b.dataset.mode; render(); });
    view.querySelectorAll('[data-pid]').forEach(b => b.onclick = () => openPlayer(Number(b.dataset.pid)));
    const add = $('#addTeam'); if (add) add.onclick = openSettings;
  }

  function currentSquadIds() {
    const t = state.team;
    if (!t) return state.data.wildcard?.squad || [];
    if (state.squadMode === 'current') return t.squad.map(s => s.id);
    // a Free Hit squad exists for one gameweek only; every other week shows the permanent squad
    if (state.squadMode === 'chip' && t.chipTeam && !(t.chipTeam.chip === 'freehit' && state.gwSel !== state.data.nextGw)) return t.chipTeam.squad;
    const rec = t.transfers.plans.find(p => p.k === t.transfers.recommended);
    return rec ? rec.squad : t.squad.map(s => s.id);
  }
  function newIns() {
    const cur = new Set(state.team.squad.map(s => s.id));
    return new Set(currentSquadIds().filter(i => !cur.has(i)));
  }

  function planSummary(t) {
    const gw = state.data.nextGw;
    const rec = t.transfers.plans.find(p => p.k === t.transfers.recommended);
    const lu = t.chipTeam ? t.chipTeam.lineup : t.lineup;
    const chipNow = t.chips.schedule.find(s => s.playNow);
    const nextChip = t.chips.schedule.filter(s => s.gw && !s.playNow).sort((a, b) => a.gw - b.gw)[0];
    const moves = !rec || rec.k === 0
      ? `<div>Save your transfer. Rolling is worth more than any move this week.</div><div class="s muted">${t.freeTransfers} free transfer${t.freeTransfers > 1 ? 's' : ''} → ${Math.min(5, t.freeTransfers + 1)} next week</div>`
      : rec.moves.map(m => `<div class="move"><span class="out">${esc(P(m.out)?.name)}</span><span class="muted">for</span><span class="in">${esc(P(m.in)?.name)}</span><span class="muted">${money(P(m.in)?.price)}</span></div>`).join('')
        + `<div class="muted" style="font-size:13px">+${f1(rec.gain)} pts over 6 GWs${rec.hits ? ` after a −${rec.hits} hit` : ''} · bank after ${money(rec.bankAfter)}</div>`;
    const chipTxt = chipNow
      ? `<span class="pill red">Play ${chipNow.label}</span> <span class="muted">+${f1(chipNow.value)} pts expected</span>`
      : nextChip ? `None this week. Next: ${nextChip.label} in GW${nextChip.gw}` : 'None this week';
    if (chipNow && (chipNow.chip === 'wildcard' || chipNow.chip === 'freehit') && !state.autoChip) { state.autoChip = true; if (t.chipTeam) state.squadMode = 'chip'; }
    return `<section class="block">
      <h2>${esc(t.name)}</h2>
      ${t.transfers.error ? `<div class="note">${esc(t.transfers.error)}</div>` : ''}
      ${t.locks && (t.locks.include.length || t.locks.exclude.length) ? `<p class="sub">Your rules: ${t.locks.include.length ? `always include ${t.locks.include.map(i => esc(P(i)?.name)).join(', ')}` : ''}${t.locks.include.length && t.locks.exclude.length ? '; ' : ''}${t.locks.exclude.length ? `never include ${t.locks.exclude.map(i => esc(P(i)?.name)).join(', ')}` : ''}.</p>` : ''}
      ${t.locks?.unresolved?.length ? `<div class="note">Couldn't find: ${t.locks.unresolved.map(esc).join(', ')}. Check the spelling in config.json.</div>` : ''}
      <p class="sub">${esc(t.manager)} · rank ${Number(t.overallRank || 0).toLocaleString()} · ${money(t.bank)} in the bank · ${t.freeTransfers} free transfer${t.freeTransfers === 1 ? '' : 's'}</p>
      <div class="verdicts">
        <div class="verdict"><div class="k">Transfers</div><div class="v">${chipNow?.chip === 'wildcard' || chipNow?.chip === 'freehit' ? `Use the ${chipNow.label} squad below instead of single transfers.` : moves}</div></div>
        <div class="verdict"><div class="k">Captain</div><div class="v">${captainBlock(lu, gw)}</div></div>
        <div class="verdict"><div class="k">Chip</div><div class="v">${chipTxt}</div></div>
      </div></section>`;
  }


  // Captain plus the next-best options from the starting XI, so close calls are visible
  function captainBlock(lu, gw) {
    const opts = lu.starters.map(P).filter(Boolean).sort((a, b) => pts(b, gw) - pts(a, gw)).slice(0, 3);
    const top = pts(opts[0], gw);
    const close = opts.length > 1 && top - pts(opts[1], gw) < 0.5;
    return `<b>${esc(opts[0]?.name)}</b> <span class="muted">${f1(top)} xP · vice ${esc(opts[1]?.name)}</span>
      <div class="s muted" style="font-size:13px;margin-top:2px">Options: ${opts.map(p => `${esc(p.name)} ${f1(pts(p, gw))} (${esc((p.fixtures[gw] || []).join(', '))})`).join(' · ')}${close ? '. Very close: any of these is a sound pick.' : ''}</div>`;
  }

  function pitch(ids, gw, fresh) {
    if (!ids.length) return '<div class="empty">No squad data.</div>';
    const lu = bestLineup(ids, gw);
    const chipWeek = state.team?.chips.schedule.find(s => s.gw === gw)?.chip;
    const tc = chipWeek === '3xc', bb = chipWeek === 'bboost';
    const tok = (id, cap) => {
      const p = P(id); if (!p) return '';
      const fx = (p.fixtures[gw] || []).map(f => f.endsWith('(H)') ? f.slice(0, 3) : f.slice(0, 3).toLowerCase()).join(' ') || 'No game';
      const x = pts(p, gw);
      return `<button class="tok ${fresh.has(id) ? 'newin' : ''}" data-pid="${id}" aria-label="${esc(p.name)}, ${f1(x)} expected points">
        ${cap ? `<span class="badge ${cap === 'V' ? 'v' : ''}">${cap}</span>` : ''}
        ${shirt(p)}
        <span class="nm">${esc(p.name)}</span><span class="xp ${p.fixtures[gw]?.length ? '' : 'blank'}">${f1(x)}</span><span class="fx">${esc(fx)}</span></button>`;
    };
    const rows = [1, 2, 3, 4].map(pos => `<div class="row">${lu.starters.filter(i => P(i).pos === pos).map(i => tok(i, i === lu.captain ? (tc ? '3' : 'C') : i === lu.vice ? 'V' : '')).join('')}</div>`).join('');
    const capX = pts(P(lu.captain), gw) * (tc ? 2 : 1);
    const total = lu.xi - pts(P(lu.captain), gw) + capX + (bb ? lu.benchPts : 0);
    return `<div class="pitch">${rows}
      <div class="bench"><div class="lbl">${bb ? 'Bench Boost: these score too' : 'Bench, in order'}</div><div class="row">${lu.bench.map(i => tok(i)).join('')}</div></div></div>
      <div class="pitch-foot"><span>Expected <b class="num" style="font-size:20px">${f1(total)}</b> pts${tc ? ' with Triple Captain' : bb ? ' with Bench Boost' : ''}</span><span class="muted">Lowercase club = away</span></div>`;
  }


  // Explicit start / bench advice for the squad and GW on screen
  function startBench(ids, gw) {
    const lu = bestLineup(ids, gw);
    const x = id => pts(P(id), gw);
    const fx = id => (P(id).fixtures[gw] || []).join(', ') || 'no game';
    const doubt = id => { const p = P(id); return p.status !== 'a' || (p.chance != null && p.chance < 100); };
    const st = lu.starters.map(P), bn = lu.bench.map(P);
    // close calls: a bench outfielder within 0.5 xP of a starter he could legally replace
    const cnt = { 1: 0, 2: 0, 3: 0, 4: 0 }; st.forEach(p => cnt[p.pos]++);
    const min = { 1: 1, 2: 3, 3: 2, 4: 1 };
    const close = [];
    for (const b of bn.filter(p => p.pos !== 1)) {
      const swappable = st.filter(s => s.pos !== 1 && (s.pos === b.pos || cnt[s.pos] > min[s.pos]) && (b.pos === s.pos || cnt[b.pos] < ({ 2: 5, 3: 5, 4: 3 })[b.pos]));
      const weakest = swappable.sort((a, c) => x(a.id) - x(c.id))[0];
      if (weakest && x(weakest.id) - x(b.id) < 0.5) close.push([weakest, b]);
    }
    const gk2 = bn.find(p => p.pos === 1);
    if (gk2 && x(st.find(p => p.pos === 1).id) - x(gk2.id) < 0.5) close.push([st.find(p => p.pos === 1), gk2]);
    const line = (p, i) => `<li data-pid="${p.id}" class="click"><div><div class="t">${i != null ? `${i}. ` : ''}${esc(p.name)}${p.id === lu.captain ? ' <span class="pill red">C</span>' : p.id === lu.vice ? ' <span class="pill">V</span>' : ''}${doubt(p.id) ? ' <span style="color:var(--red)">●</span>' : ''}</div><div class="s">${p.posName} · ${esc(fx(p.id))}${doubt(p.id) && p.news ? ` · ${esc(p.news)}` : ''}</div></div><div class="num" style="font-size:18px">${f1(x(p.id))}</div></li>`;
    const form = `${cnt[2]}-${cnt[3]}-${cnt[4]}`;
    const notes = [];
    const blanks = st.filter(p => !(p.fixtures[gw] || []).length);
    if (blanks.length) notes.push(`${blanks.map(p => esc(p.name)).join(', ')} ${blanks.length > 1 ? 'have' : 'has'} no game: you don't have 11 players with a fixture.`);
    const doubts = st.filter(p => doubt(p.id));
    if (doubts.length) notes.push(`Doubtful starter${doubts.length > 1 ? 's' : ''}: ${doubts.map(p => esc(p.name)).join(', ')}. Check team news before the deadline; your first bench player (${esc(bn.find(p => p.pos !== 1)?.name || '')}) comes on automatically if they don't play.`);
    const byStarter = new Map();
    close.forEach(([a, b]) => byStarter.set(a, [...(byStarter.get(a) || []), b]));
    [...byStarter].slice(0, 2).forEach(([a, bs]) => notes.push(`Close call: ${esc(a.name)} (${f1(x(a.id))}) only just starts ahead of ${bs.map(b => `${esc(b.name)} (${f1(x(b.id))})`).join(' and ')}. Let team news decide.`));
    return `<section class="block"><h2>Start and bench · GW${gw}</h2>
      <p class="sub">Formation ${form}. Expected points shown on the right; tap a player for details.</p>
      ${notes.map(n => `<div class="note ${n.startsWith('Close') ? 'blue' : ''}">${n}</div>`).join('')}
      <h3>Start</h3><ul class="list">${[1, 2, 3, 4].flatMap(pos => st.filter(p => p.pos === pos).sort((a, c) => x(c.id) - x(a.id))).map(p => line(p)).join('')}</ul>
      <h3>Bench, in order</h3><ul class="list">${bn.map((p, i) => line(p, p.pos === 1 ? null : i)).join('')}</ul>
      <p class="sub" style="margin-top:8px">Bench order matters: if a starter doesn't play, FPL brings on the first bench player who keeps the formation legal.</p></section>`;
  }


  // Injury / suspension flag changes picked up by the 30-minute watcher
  function teamNews() {
    const n = state.news; if (!n || !n.changes?.length) return '';
    const cutoff = Date.now() - 48 * 36e5;
    const mine = new Set(state.team ? [...state.team.squad.map(s => s.id), ...currentSquadIds()] : []);
    const list = n.changes.filter(c => new Date(c.time) > cutoff)
      .sort((a, b) => (mine.has(b.id) - mine.has(a.id)) || (new Date(b.time) - new Date(a.time))).slice(0, 15);
    if (!list.length) return '';
    const label = { a: 'Available', d: 'Doubtful', i: 'Injured', s: 'Suspended', u: 'Unavailable', n: 'Not eligible' };
    return `<section class="block"><h2>Team news · last 48 hours</h2>
      <p class="sub">Picked up within about 30 minutes of FPL posting it; advice above already reflects it.</p>
      <ul class="list">${list.map(c => `<li data-pid="${c.id}" class="click"><div><div class="t">${mine.has(c.id) ? '<span style="color:var(--red)">●</span> ' : ''}${esc(c.name)} <span class="muted">${esc(c.team)}</span>${mine.has(c.id) ? ' <span class="pill red">Your squad</span>' : ''}</div>
        <div class="s">${label[c.from] || c.from} → <b>${label[c.to] || c.to}${c.to === 'd' && c.chance != null ? ` (${c.chance}%)` : ''}</b>${c.news ? ` · ${esc(c.news)}` : ''}</div></div><div class="s muted">${timeAgo(new Date(c.time))}</div></li>`).join('')}</ul></section>`;
  }

  function generalExtras() {
    const d = state.data, gw = d.nextGw;
    const caps = [...d.players].sort((a, b) => pts(b, gw) - pts(a, gw)).slice(0, 6);
    return `<section class="block"><h2>Top captain picks · GW${gw}</h2><ul class="list">${caps.map(p => `<li class="click" data-pid="${p.id}"><div><div class="t">${esc(p.name)}</div><div class="s">${esc(p.teamShort)} · ${esc((p.fixtures[gw] || []).join(', '))}</div></div><div class="num" style="font-size:20px">${f1(pts(p, gw))}</div></li>`).join('')}</ul></section>`;
  }

  // ---------- Transfers ----------
  function renderTransfers() {
    const t = state.team;
    if (!t) { view.innerHTML = needTeam('Transfer plans need your squad.'); bindNeedTeam(); return; }
    const gwRange = `GW${state.data.gws[0]}–${state.data.gws[Math.min(5, state.data.gws.length - 1)]}`;
    const plans = t.transfers.plans.map(p => {
      const rec = p.k === t.transfers.recommended;
      const g = p.gain;
      return `<div class="plan ${rec ? 'rec' : ''}">
        <div class="plan-head"><div><b>${p.k === 0 ? 'Roll the transfer' : `${p.k} transfer${p.k > 1 ? 's' : ''}`}</b> ${rec ? '<span class="pill">Recommended</span>' : ''} ${p.hits ? `<span class="pill red">−${p.hits}</span>` : ''}</div>
        <div class="gain ${g > 0 ? 'pos' : g < 0 ? 'neg' : ''}">${g > 0 ? '+' : ''}${f1(g)}</div></div>
        ${p.moves.map(m => `<div class="move"><span class="out">${esc(P(m.out)?.name)}</span><span class="muted">${money(t.squad.find(s => s.id === m.out)?.sell ?? P(m.out)?.price)}</span><span class="muted">for</span><span class="in">${esc(P(m.in)?.name)}</span><span class="muted">${money(P(m.in)?.price)}</span></div>`).join('')}
        <div class="muted" style="font-size:13px">Bank after ${money(p.bankAfter)}</div></div>`;
    }).join('');
    view.innerHTML = `${draftBlock(t)}${targetsBlock(t)}<section class="block"><h2>Transfer plans</h2>
      <p class="sub"><b>${t.freeTransfers} free transfer${t.freeTransfers === 1 ? '' : 's'}</b> and ${money(t.bank)} in the bank.${t.transfers.startGw > state.data.nextGw ? ` You're advised to Free Hit in GW${state.data.nextGw}, so make these in GW${t.transfers.startGw}.` : ''}${t.chips.schedule.some(s => s.bench) ? ` These also strengthen your bench for the GW${t.chips.schedule.find(s => s.bench).gw} Bench Boost.` : ''}</p>
      <p class="sub">Each plan is the best possible squad with exactly that many changes, scored on expected points over ${gwRange} (later weeks count a little less). Gains are after hits, and a hit is only recommended when it wins by 5 extra points. A free transfer saved is valued at about 1.5 pts.</p>
      ${plans}</section>
      ${marketBlock()}
      <section class="block"><h2>Your squad's selling prices</h2>
      <p class="sub">Selling price is what you get back: purchase price plus half of any rise, rounded down.</p>
      <ul class="list">${t.squad.map(s => `<li data-pid="${s.id}" class="click"><div><div class="t">${esc(P(s.id)?.name)}</div><div class="s">${POSN[P(s.id)?.pos]} · bought ${money(s.purchase)} · now ${money(s.now)}</div></div><div class="num">${money(s.sell)}</div></li>`).join('')}</ul></section>`;
    bindDraft(t);
    view.querySelectorAll('[data-pid]').forEach(b => b.onclick = () => openPlayer(Number(b.dataset.pid)));
  }

  // ---------- Chips ----------
  function renderChips() {
    const d = state.data, t = state.team;
    let html = '';
    if (t) {
      const c = t.chips;
      html += `<section class="block"><h2>Chip plan · ${c.half === 1 ? 'first' : 'second'} set</h2>
        <p class="sub">${c.expiring ? `Unused chips from this set are lost at the GW${c.expiresAfter} deadline, so every chip is scheduled into a week before then (one chip per week).` : 'This set lasts until GW38, so a chip is only scheduled when a week clearly beats a typical use.'}</p>
        ${c.schedule.length ? c.schedule.map(s => `<div class="chip-row ${s.playNow ? 'now' : ''}"><div class="chip-ic">${CHIP_SHORT[s.chip]}</div>
          <div><b>${s.label}</b><div class="s muted" style="font-size:13px">${esc(s.note)}${s.bench ? ` Your bench then: ${s.bench.map(i => `${esc(P(i)?.name)} ${f1(pts(P(i), s.gw))}`).join(', ')}.` : ''}${s.bestWeeks.length ? ` Best weeks: ${s.bestWeeks.map(b => `GW${b.gw} (${f1(b.value)})`).join(', ')}` : ''}</div></div>
          <div class="chip-gw">${s.gw ? `<div class="big">GW${s.gw}</div><div class="muted" style="font-size:12.5px">+${f1(s.value)} pts</div>` : '<span class="pill ghost">Hold</span>'}</div></div>`).join('') : '<p>All chips in this set have been used.</p>'}
        ${c.used.length ? `<p class="sub" style="margin-top:10px">Already played: ${c.used.map(u => `${CHIP_SHORT[u.name]} GW${u.event}`).join(', ')}</p>` : ''}
      </section>`;
      html += `<section class="block"><h2>Chip value by week</h2>
        <p class="sub">TC = your best captain's points (the extra you'd gain). BB = your bench's points. FH = a one-week £${f1(t.transfers.budget)}m squad minus your XI. WC = 60% of the gain from a full rebuild over the next 6 weeks.</p>
        <div class="tbl-wrap"><table><thead><tr><th>GW</th><th class="r">TC</th><th class="r">BB</th><th class="r">FH</th><th class="r">WC</th></tr></thead><tbody>
        ${(() => {
          const keys = ['tc', 'bb', 'fh', 'wc'];
          const best = Object.fromEntries(keys.map(k => [k, Math.max(...c.values.map(v => v[k] ?? -99))]));
          return c.values.map(v => `<tr><td>GW${v.gw}</td>${keys.map(k => `<td class="r">${v[k] == null ? '–' : v[k] === best[k] ? `<span class="best">${f1(v[k])}</span>` : f1(v[k])}</td>`).join('')}</tr>`).join('');
        })()}</tbody></table></div></section>`;
    } else {
      html += needTeam('A personal chip plan needs your team ID. Doubles and blanks are listed below.');
    }
    const sw = d.specialWeeks;
    const tn = id => teamsById.get(id)?.short || id;
    html += `<section class="block"><h2>Double and blank gameweeks</h2>
      <p class="sub">From the current fixture list. Doubles suit Bench Boost and Triple Captain; blanks suit Free Hit.</p>
      ${sw.length ? `<ul class="list">${sw.map(s => `<li><div><div class="t">GW${s.gw} · ${s.fixtures} fixtures</div><div class="s">${s.doubles.length ? `Double: ${s.doubles.map(tn).join(', ')}` : ''}${s.doubles.length && s.blanks.length ? '<br>' : ''}${s.blanks.length ? `Blank: ${s.blanks.map(tn).join(', ')}` : ''}</div></div><div>${s.doubles.length ? '<span class="pill">DGW</span>' : ''} ${s.blanks.length ? '<span class="pill red">BGW</span>' : ''}</div></li>`).join('')}</ul>` : '<p class="muted">No doubles or blanks are scheduled yet.</p>'}
      ${d.unscheduled.length ? `<p class="sub" style="margin-top:8px">Not yet scheduled (likely future doubles): ${d.unscheduled.map(u => `${tn(u.h)} v ${tn(u.a)}`).join(', ')}</p>` : ''}
    </section>`;
    view.innerHTML = html; bindNeedTeam();
  }

  // ---------- Players ----------
  function renderPlayers() {
    const d = state.data, f = state.pFilter, gw = d.nextGw;
    const H = d.gws.slice(0, 6);
    const tot = p => H.reduce((a, g) => a + pts(p, g), 0);
    let list = d.players.filter(p => (!f.pos || p.pos === f.pos) && p.price <= f.max && (!f.q || p.name.toLowerCase().includes(f.q.toLowerCase()) || p.teamShort.toLowerCase() === f.q.toLowerCase()));
    const sorters = { next: (a, b) => pts(b, gw) - pts(a, gw), six: (a, b) => tot(b) - tot(a), value: (a, b) => tot(b) / b.price - tot(a) / a.price, own: (a, b) => b.own - a.own };
    list.sort(sorters[f.sort]); list = list.slice(0, 80);
    const owned = new Set(state.team ? state.team.squad.map(s => s.id) : []);
    view.innerHTML = `<section class="block"><h2>Player projections</h2>
      <div class="filters">
        <input class="full" id="q" placeholder="Search a player or club (e.g. LIV)" value="${esc(f.q)}" aria-label="Search">
        <select id="pos" aria-label="Position"><option value="0">All positions</option>${[1, 2, 3, 4].map(p => `<option value="${p}" ${f.pos === p ? 'selected' : ''}>${POSN[p]}</option>`).join('')}</select>
        <select id="sort" aria-label="Sort by"><option value="next" ${f.sort === 'next' ? 'selected' : ''}>Next GW points</option><option value="six" ${f.sort === 'six' ? 'selected' : ''}>Next 6 GWs</option><option value="value" ${f.sort === 'value' ? 'selected' : ''}>Points per £m</option><option value="own" ${f.sort === 'own' ? 'selected' : ''}>Ownership</option></select>
        <label class="full muted" style="font-size:13px">Max price ${money(f.max)}<input id="max" type="range" min="3.5" max="15" step="0.5" value="${f.max}" style="width:100%"></label>
      </div>
      <div class="tbl-wrap"><table><thead><tr><th>Player</th><th class="r">£</th><th class="r">GW${gw}</th><th class="r">6 GW</th><th class="r">Own%</th></tr></thead>
      <tbody>${list.map(p => `<tr class="click" data-pid="${p.id}"><td><span class="pos-tag">${p.posName}</span>${owned.has(p.id) ? '<b>' : ''}${esc(p.name)}${owned.has(p.id) ? '</b>' : ''} <span class="muted">${esc(p.teamShort)}</span>${p.status !== 'a' ? ' <span style="color:var(--red)">●</span>' : ''}</td><td class="r">${p.price.toFixed(1)}</td><td class="r">${f1(pts(p, gw))}</td><td class="r"><b>${f1(tot(p))}</b></td><td class="r">${p.own.toFixed(0)}</td></tr>`).join('')}</tbody></table></div>
      <p class="sub" style="margin-top:8px">Bold names are in your squad. A red dot means an injury, suspension or doubt.</p></section>`;
    const upd = () => { render(); const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); };
    $('#q').oninput = e => { f.q = e.target.value; upd(); };
    $('#pos').onchange = e => { f.pos = Number(e.target.value); render(); };
    $('#sort').onchange = e => { f.sort = e.target.value; render(); };
    $('#max').oninput = e => { f.max = Number(e.target.value); render(); };
    view.querySelectorAll('[data-pid]').forEach(b => b.onclick = () => openPlayer(Number(b.dataset.pid)));
  }

  // ---------- Fixtures ----------
  function renderFixtures() {
    const d = state.data, mode = state.tickMode;
    const metric = g => (mode === 'def' ? g.cs : g.xgf);
    const rows = d.ticker.map(t => ({ t, sum: t.weeks.slice(0, 6).reduce((a, w) => a + w.games.reduce((b, g) => b + metric(g), 0), 0) }))
      .sort((a, b) => b.sum - a.sum);
    const color = v => {
      // mode def: clean-sheet probability 0.1–0.5; att: expected goals 0.8–2.2
      const x = mode === 'def' ? (v - 0.12) / 0.35 : (v - 0.8) / 1.4;
      const c = Math.max(0, Math.min(1, x));
      const lerp = (a, b) => Math.round(a + (b - a) * c);
      return `rgb(${lerp(252, 126)},${lerp(214, 208)},${lerp(214, 158)})`;
    };
    const tn = id => teamsById.get(id)?.short || '';
    view.innerHTML = `<section class="block"><h2>Fixture ticker</h2>
      <div class="seg"><button data-tm="def" class="${mode === 'def' ? 'on' : ''}">Clean-sheet chance</button><button data-tm="att" class="${mode === 'att' ? 'on' : ''}">Expected goals</button></div>
      <p class="sub">Ratings come from each club's season xG, goals and recent form. Greener is better. Clubs are sorted by the next six weeks.</p>
      <div class="tbl-wrap"><table class="ticker"><thead><tr><th>Club</th>${d.gws.map(g => `<th class="r">GW${g}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(({ t }) => `<tr><td class="team">${tn(t.team)}</td>${t.weeks.map(w => `<td>${w.games.length ? w.games.map(g => `<div class="fdr" style="background:${color(metric(g))}">${tn(g.opp)}${g.home ? '' : ' (a)'}<br><b>${mode === 'def' ? Math.round(g.cs * 100) + '%' : g.xgf.toFixed(1)}</b></div>`).join('<div style="height:2px"></div>') : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></section>`;
    view.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { state.tickMode = b.dataset.tm; render(); });
  }

  // ---------- Sheets ----------
  function openSheet(html) {
    const s = $('#sheet'); s.innerHTML = `<div class="grab"></div>${html}`; s.hidden = false; $('#backdrop').hidden = false;
    s.scrollTop = 0; s.tabIndex = -1;
    s.focus({ preventScroll: true });
  }
  function closeSheet() { $('#sheet').hidden = true; $('#backdrop').hidden = true; }

  function openPlayer(id) {
    const p = P(id); if (!p) return;
    const d = state.data;
    const own = state.team?.squad.find(s => s.id === id);
    openSheet(`<h2>${esc(p.full)}</h2><p class="sub">${esc(teamsById.get(p.team)?.name)} · ${p.posName} · ${money(p.price)}${own ? ` · you sell for ${money(own.sell)}` : ''} · ${p.own}% owned</p>
      ${p.news ? `<div class="note">${esc(p.news)}</div>` : ''}
      <div class="stat-grid"><div><span class="num">${p.xg90}</span><small>xG per 90</small></div><div><span class="num">${p.xa90}</span><small>xA per 90</small></div>${p.pos === 1 ? `<div><span class="num">${p.saves90}</span><small>Saves per 90</small></div>` : `<div><span class="num">${p.dc90}</span><small>Def. actions per 90</small></div>`}<div><span class="num">${Math.round(p.share * 100)}%</span><small>Minutes played</small></div></div>
      <table><thead><tr><th>GW</th><th>Opponent</th><th class="r">Expected pts</th></tr></thead><tbody>
      ${d.gws.map(g => `<tr><td>GW${g}</td><td>${esc((p.fixtures[g] || []).join(', ') || 'No game')}</td><td class="r"><b>${f1(pts(p, g))}</b></td></tr>`).join('')}</tbody></table>
      <p class="sub" style="margin-top:10px">Season: ${p.totalPts} pts · form ${p.form}</p>
      <button class="btn alt" id="closeS" style="width:100%;margin-top:6px">Close</button>`);
    $('#closeS').onclick = closeSheet;
  }

  function openSettings() {
    const d = state.data || {};
    const analysed = (d.teamIds || []).map(String);
    const has = state.teamId && analysed.includes(String(state.teamId));
    openSheet(`<h2>Your FPL team</h2>
      <p class="sub">Find your team ID on the FPL website: open Points, and it's the number in the address after /entry/.</p>
      <div class="field"><input id="tid" inputmode="numeric" placeholder="e.g. 1234567" value="${esc(state.teamId || '')}" aria-label="Team ID"><button class="btn" id="saveT">Save</button></div>
      ${state.teamId && !has ? `<div class="note">Team ${esc(state.teamId)} isn't analysed yet. Add it to <b>config.json</b> in your repository (the <code>teamIds</code> list), then run the update. It's ready within about two minutes.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${repoLink('edit/main/config.json', 'Edit config.json')} ${repoLink('actions/workflows/update.yml', 'Run update', 'btn alt')}</div>` : ''}
      ${has ? `<div class="note blue">Team ${esc(state.teamId)} is analysed in every update.</div>` : ''}
      ${(d.teamsAnalysed || []).filter(x => x.ok).length > 1 || ((d.teamsAnalysed || []).some(x => x.ok) && !has) ? `<h3>Switch team</h3>
      <div class="seg" style="flex-wrap:wrap">${(d.teamsAnalysed || []).filter(x => x.ok).map(x => `<button data-switch="${x.id}" class="${String(x.id) === String(state.teamId) ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>` : ''}
      <h3>Model track record</h3>
      <p class="sub">How the model would have done this season, replaying each past gameweek with only the data known at the time.</p>
      <button class="btn alt" id="btBtn">See the backtest</button>
      <h3>Must include / never include</h3>
      <p class="sub">Set players the planner must keep or bring in, or must avoid, for each team. Open config.json, find your team ID under <code>locks</code>, and type names, e.g. <code>"include": ["Isak", "Wirtz"]</code>. Advice updates about 2 minutes after you save.</p>
      ${repoLink('edit/main/config.json', 'Edit my rules', 'btn alt')}
      <h3>Data updates</h3>
      <p class="sub">The model reruns automatically several times a day. Run it yourself after the team news drops or after you make transfers.</p>
      ${repoLink('actions/workflows/update.yml', 'Run update now', 'btn alt')}
      <h3>How the picks are made</h3>
      <p class="sub">Each player gets expected points per fixture from expected goals and assists, minutes, clean-sheet odds, saves, defensive contributions, bonus and cards, adjusted for opponent strength and injury news. A solver then picks the highest-scoring legal squad: £ budget, 2-5-5-3 and max 3 per club.</p>`);
    $('#btBtn').onclick = openBacktest;
    document.querySelectorAll('[data-switch]').forEach(b => b.onclick = () => useTeam(b.dataset.switch));
    $('#saveT').onclick = () => useTeam($('#tid').value);
  }
  async function useTeam(raw) {
    {
      const v = String(raw || '').trim().replace(/\D/g, '');
      state.teamId = v || null;
      try { v ? localStorage.setItem('fplTeamId', v) : localStorage.removeItem('fplTeamId'); } catch (e) { /* ignore */ }
      state.squadMode = 'after'; state.autoChip = false;
      await loadTeam(); render(); openSettings();
    };
  }


  async function openBacktest() {
    let b;
    try { b = await loadJSON('data/backtest.json'); } catch (e) {
      openSheet(`<h2>No backtest yet</h2><p class="sub">Run the “Backtest model” workflow on GitHub. It takes about two minutes.</p>${repoLink('actions/workflows/backtest.yml', 'Open workflow')}`); return;
    }
    const s = b.summary, [g0, g1] = s.window;
    const mgr = b.managers || [];
    const beat = s.sim.total - s.average.total;
    const row = (label, v, best) => `<tr><td>${label}</td><td class="r">${best ? `<span class="best">${v}</span>` : v}</td></tr>`;
    const bestMae = Math.min(s.mae.model, s.mae.form, s.mae.ppg), bestCorr = Math.max(s.corr.model, s.corr.form, s.corr.ppg);
    openSheet(`<h2>Backtest · GW${g0}–${g1}</h2>
      <p class="sub">A simulated manager started with £100m in GW${g0} and followed this app's transfers, lineups, captains and chip rule every week, using only what was known before each deadline.</p>
      <div class="stat-grid" style="grid-template-columns:repeat(${2 + mgr.length},1fr)">
        <div><span class="num">${s.ensemble ? s.ensemble.mean : s.sim.total}</span><small>Model, ${s.ensemble ? 'typical' : 'replay'}</small></div>
        <div><span class="num">${s.average.total}</span><small>FPL average</small></div>
        ${mgr.map(m => `<div><span class="num">${m.total}</span><small>${esc(m.name)}</small></div>`).join('')}
      </div>
      ${s.ensemble ? `<p>Across ${s.ensemble.n} replays with small nudges to the projections, the model scored <b>${s.ensemble.mean}</b> on average (range ${s.ensemble.min}–${s.ensemble.max}) against the average manager's ${s.average.total}. The exact replay below scored ${s.sim.total}${(s.sim.chips || []).length ? ` using ${s.sim.chips.map(c => `${({ wildcard: 'Wildcard', freehit: 'Free Hit', bboost: 'Bench Boost', '3xc': 'Triple Captain' })[c.chip]} in GW${c.gw}`).join(', ')}` : ''}. One season swings a lot on a few captain picks, so the average is the fairer number.</p>`
        : `<p>${beat >= 0 ? `The model beat the average manager by <b>${beat}</b> pts` : `The model trailed the average manager by <b>${-beat}</b> pts`} over ${s.weeks} gameweeks.</p>`}
      <h3>Prediction accuracy</h3>
      <p class="sub">Compared with two simple methods: recent form (points per game over the last 4 GWs) and season points per game.</p>
      <table><thead><tr><th></th><th class="r">Model</th><th class="r">Form</th><th class="r">Season PPG</th></tr></thead><tbody>
        <tr><td>Avg. error per player (lower is better)</td>${['model', 'form', 'ppg'].map(k => `<td class="r">${s.mae[k] === bestMae ? `<span class="best">${s.mae[k]}</span>` : s.mae[k]}</td>`).join('')}</tr>
        <tr><td>Correlation with actual (higher is better)</td>${['model', 'form', 'ppg'].map(k => `<td class="r">${s.corr[k] === bestCorr ? `<span class="best">${s.corr[k]}</span>` : s.corr[k]}</td>`).join('')}</tr>
        <tr><td>Avg. points of its top 20 picks</td>${['model', 'form', 'ppg'].map(k => `<td class="r">${s.top20[k]}</td>`).join('')}</tr>
        <tr><td>Captain points, total</td><td class="r">${s.captain.model}</td><td class="r">${s.captain.form}</td><td class="r">–</td></tr>
      </tbody></table>
      <h3>Week by week</h3>
      <div class="tbl-wrap"><table><thead><tr><th>GW</th><th class="r">Model</th><th class="r">Avg</th>${mgr.map(m => `<th class="r">${esc(m.name.slice(0, 10))}</th>`).join('')}<th>Captain</th><th>Transfers</th></tr></thead><tbody>
      ${b.weeks.map(w => `<tr><td>GW${w.gw}</td><td class="r"><b>${w.sim.points}</b>${w.sim.hits ? ` <span class="muted">(−${w.sim.hits})</span>` : ''}${w.sim.chip ? ` <span class="pill red">${({ wildcard: 'WC', freehit: 'FH', bboost: 'BB', '3xc': 'TC' })[w.sim.chip]}</span>` : ''}</td><td class="r">${w.average ?? '–'}</td>${mgr.map(m => `<td class="r">${m.byGw[w.gw] ?? '–'}</td>`).join('')}<td>${esc(w.sim.captain)} ${w.sim.captainPts}</td><td class="muted">${w.sim.chip === 'wildcard' ? 'Wildcard rebuild' : w.sim.transfers.map(t => `${esc(t.out)}→${esc(t.in)}`).join(', ') || '—'}</td></tr>`).join('')}
      </tbody></table></div>
      <h3>Limits of this test</h3>
      <ul class="sub" style="padding-left:18px">${b.caveats.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      <button class="btn alt" id="closeS" style="width:100%;margin-top:6px">Close</button>`);
    $('#closeS').onclick = closeSheet;
  }

  function needTeam(msg) { return `<section class="block"><h2>Add your team</h2><p class="sub">${msg}</p><button class="btn" data-need>Add my team ID</button></section>`; }
  function bindNeedTeam() { view.querySelectorAll('[data-need]').forEach(b => b.onclick = openSettings); }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  load();
  setInterval(() => state.data && header(), 60000);
})();
