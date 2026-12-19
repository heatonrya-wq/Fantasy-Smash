const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => (Math.round(n * 10) / 10).toFixed(1);
let D, S;
const DAYS = ['Wed','Thu','Fri','Sat','Sun'];
const NOW_DAY = 2, NOW_MIN = 18 * 60 + 30;

const defaults = () => ({lineup: null, ballots: {}, draft: [], claims: [], chat: [], trades: [], swapVotes: {}, tradeVotes: {}});
function save(){ try { localStorage.setItem('fs-arcade-v1', JSON.stringify(S)); } catch(e){} }
function load(){ try { return Object.assign(defaults(), JSON.parse(localStorage.getItem('fs-arcade-v1') || '{}')); } catch(e){ return defaults(); } }
function toast(t){ const el = $('#toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => el.style.display = 'none', 2400); }

const F = id => D.fmap[id], T = id => D.tmap[id], O = id => D.omap[id];
const timeMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const closeAt = t => { const m = timeMin(t) - 2; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const t12 = t => { let [h, m] = t.split(':').map(Number); return `${h > 12 ? h - 12 : h}:${String(m).padStart(2,'0')} PM`; };
const started = s => s.week < D.week || (s.week === D.week && (s.day < NOW_DAY || (s.day === NOW_DAY && timeMin(s.time) <= NOW_MIN)));
const teamTag = id => { const t = T(id); return `<span class="dot" style="background:${esc(t.color)}"></span>`; };
const fLink = id => `<a href="#fighter-${esc(id)}">${esc(F(id).name)}</a>`;
const tLink = id => `<a href="#team-${esc(id)}">${esc(T(id).name)}</a>`;
const lvl = id => `<span class="lvl">L${F(id).level}</span>`;
const fightersOf = (s, side) => s[side + '_fighters'] || T(s[side]).fighters;

function index(){
  D.fmap = Object.fromEntries(D.fighters.map(f => [f.id, f]));
  D.tmap = Object.fromEntries(D.teams.map(t => [t.id, t]));
  D.omap = Object.fromEntries(D.owners.map(o => [o.id, o]));
  D.weekPts = {};
  for (const s of D.sets) if (s.status === 'complete') for (const [f, p] of Object.entries(s.points)) {
    D.weekPts[f] ??= {}; D.weekPts[f][s.week] = (D.weekPts[f][s.week] || 0) + p;
  }
}
const wp = (f, w) => (D.weekPts[f] || {})[w] || 0;
const myRoster = () => D.rosters.you;
const myLineup = () => S.lineup || D.lineups.you[D.week];
const lockedFighter = f => { const first = D.sets.filter(s => s.week === D.week && (fightersOfAny(s).includes(f))).sort((a,b) => a.day - b.day || timeMin(a.time) - timeMin(b.time))[0]; return first ? started(first) : false; };
const fightersOfAny = s => [...fightersOf(s,'home'), ...fightersOf(s,'away')];
function teamScore(owner, w){
  const lu = owner === 'you' && w === D.week ? myLineup() : D.lineups[owner][w];
  return lu.reduce((a, f) => a + wp(f, w), 0);
}
function myShares(){
  const sh = {};
  for (const f of myRoster()) { const t = F(f).team; sh[t] = (sh[t] || 0) + 1; }
  return sh;
}

function standings(){
  const st = Object.fromEntries(D.teams.map(t => [t.id, {id: t.id, w: 0, l: 0, gw: 0, gl: 0}]));
  for (const s of D.sets) if (s.status === 'complete') {
    const h = st[s.home], a = st[s.away];
    h.gw += s.score[0]; h.gl += s.score[1]; a.gw += s.score[1]; a.gl += s.score[0];
    if (s.winner === s.home) { h.w++; a.l++; } else { a.w++; h.l++; }
  }
  return Object.values(st).sort((x, y) => y.w - x.w || (y.gw - y.gl) - (x.gw - x.gl));
}
function fantasyStandings(){
  const st = Object.fromEntries(D.owners.map(o => [o.id, {id: o.id, w: 0, l: 0, pf: 0, pa: 0}]));
  for (const m of D.matchups) if (m.week < D.week) {
    const h = st[m.home], a = st[m.away], hp = teamScore(m.home, m.week), ap = teamScore(m.away, m.week);
    h.pf += hp; h.pa += ap; a.pf += ap; a.pa += hp;
    if (hp >= ap) { h.w++; a.l++; } else { a.w++; h.l++; }
  }
  return Object.values(st).sort((x, y) => y.w - x.w || y.pf - x.pf);
}

// ---------- Views ----------
function setCard(s){
  const done = s.status === 'complete', live = !done && started(s);
  const right = done ? `<b>${s.score[0]}–${s.score[1]}</b>` : `<span class="small muted">${DAYS[s.day]} ${t12(s.time)}</span>`;
  return `<a class="card" href="#set-${esc(s.id)}" style="display:block;text-decoration:none">
    <div class="row small muted"><span>Week ${s.week} · ${DAYS[s.day]}</span>${done ? '<span class="pill" style="margin-left:auto">Final</span>' : live ? '<span class="pill red" style="margin-left:auto">Live</span>' : ''}</div>
    <div class="row" style="margin-top:8px">${teamTag(s.home)}<b>${esc(T(s.home).name)}</b><span class="small muted">home</span><span style="margin-left:auto">${done ? s.score[0] : ''}</span></div>
    <div class="row" style="margin-top:4px">${teamTag(s.away)}<b>${esc(T(s.away).name)}</b><span style="margin-left:auto">${done ? s.score[1] : right}</span></div></a>`;
}

function vFighter(id){
  const f = F(id); if (!f) return vHome();
  const t = T(f.team);
  const log = D.sets.filter(s => s.status === 'complete' && s.points[id] !== undefined);
  const stages = t.stages.filter(s => s.for === id).map(s => s.name);
  const partner = t.fighters.find(x => x !== id);
  return `<a class="back" href="#fighters">‹ Fighters</a>
  <div class="teamhead" style="background:${esc(t.color)}"><div class="small" style="opacity:.85">${esc(t.name)} · ${esc(t.division)}</div>
  <h2 style="font-size:40px;margin-top:6px">${esc(f.name)}</h2><div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><span class="pill" style="background:#fff;color:#121216">Level ${f.level}</span><span class="pill" style="background:rgba(0,0,0,.25);color:#fff">${f.owner ? 'Owned by ' + esc(O(f.owner).handle) : 'Free agent'}</span></div></div>
  <div class="grid" style="margin-top:12px">
    <div class="card"><div class="small muted">Season points</div><div class="big">${fmt(f.season_points)}</div></div>
    <div class="card"><div class="small muted">Preseason projection</div><div class="big">${fmt(f.projection)}<span class="small muted"> / week</span></div></div>
    <div class="card"><div class="small muted">Partner</div><div style="margin-top:6px">${lvl(partner)} <b>${fLink(partner)}</b></div><div class="small muted" style="margin-top:6px">${esc(t.chem.label)}</div></div>
    <div class="card"><div class="small muted">Home stages for ${esc(f.name)}</div><div style="margin-top:6px"><b>${stages.map(esc).join(' · ')}</b></div></div>
  </div>
  <div class="sec"><h2>Game log</h2></div>
  <div class="card scroll"><table><thead><tr><th>Week</th><th>Set</th><th class="n">Result</th><th class="n">KOs</th><th class="n">SDs</th><th class="n">Pts</th></tr></thead><tbody>
  ${log.map(s => { const g = s.games.map(g => g.lines[id]); const won = (fightersOf(s,'home').includes(id)) === (s.winner === s.home); const opp = fightersOf(s,'home').includes(id) ? s.away : s.home;
    return `<tr><td>${s.week}</td><td><a href="#set-${esc(s.id)}">vs ${esc(T(opp).short)}</a></td><td class="n">${won ? 'W' : 'L'} ${Math.max(...s.score)}–${Math.min(...s.score)}</td><td class="n">${g.reduce((a, x) => a + x.kos, 0)}</td><td class="n">${g.reduce((a, x) => a + x.sds, 0)}</td><td class="n"><b>${fmt(s.points[id])}</b></td></tr>`; }).join('')}
  </tbody></table></div>`;
}

function vCpu(){
  const st = standings();
  const confs = ['Sky Conference', 'Ground Conference'];
  const block = c => {
    const divs = [...new Set(D.teams.filter(t => t.conference === c).map(t => t.division))];
    return `<div class="card"><h3 style="font-size:18px;margin-bottom:6px">${esc(c)}</h3>${divs.map(d => `<div class="small muted" style="margin-top:10px;font-weight:700">${esc(d)}</div>
      <table><tbody>${st.filter(r => T(r.id).division === d).map(r => `<tr><td><span class="row">${teamTag(r.id)}${tLink(r.id)}</span></td><td class="n">${r.w}–${r.l}</td><td class="n muted">${r.gw}–${r.gl}</td></tr>`).join('')}</tbody></table>`).join('')}</div>`;
  };
  return `<div class="sec"><h2>CPU league</h2><a class="more" href="#schedule">Schedule</a></div>
  <div class="grid">${confs.map(block).join('')}</div>
  <p class="small muted">Playoffs: in each conference the 2 division winners plus 1 wildcard make it. Top 2 seeds get a bye. Best of five.</p>
  <div class="sec"><h2>Blind swap history</h2></div>
  <div class="card">Week ${D.blind_swap.week}: ${tLink(D.blind_swap.teams[0])} and ${tLink(D.blind_swap.teams[1])} both entered the pool. ${fLink(D.blind_swap.received[D.blind_swap.teams[0]])} went to ${esc(T(D.blind_swap.teams[0]).short)}, ${fLink(D.blind_swap.received[D.blind_swap.teams[1]])} went to ${esc(T(D.blind_swap.teams[1]).short)}. Both pairs are rebuilding chemistry.</div>
  <div class="sec"><h2>Fighters</h2><a class="more" href="#fighters">All 26</a></div>`;
}

function vSchedule(){
  const w = vSchedule.w || D.week;
  const sets = D.sets.filter(s => s.week === w);
  return `<a class="back" href="#cpu">‹ CPU league</a><div class="sec"><h2>Schedule</h2><span class="small muted">Wed–Sun · 7:00, 7:45, 8:30 PM ET</span></div>
  <div class="seg scroll" style="flex-wrap:nowrap">${Array.from({length: 12}, (_, i) => i + 1).map(i => `<button style="flex:none" data-act="wk" data-w="${i}" class="${i === w ? 'on' : ''}">Wk ${i}</button>`).join('')}</div>
  ${[0,1,2,3,4].map(d => { const ds = sets.filter(s => s.day === d); return `<h3 style="font-size:17px;margin:16px 0 8px">${DAYS[d]} · ${esc(ds[0]?.date || '')}</h3><div class="grid">${ds.map(setCard).join('')}</div>`; }).join('')}`;
}

function vTeamPage(id){
  const t = T(id); if (!t) return vCpu();
  const r = standings().find(x => x.id === id);
  const sets = D.sets.filter(s => s.home === id || s.away === id);
  const sh = myShares()[id] || 0;
  const chemPct = t.chem.state === 'full' ? 100 : 25;
  return `<a class="back" href="#cpu">‹ CPU league</a>
  <div class="teamhead" style="background:${esc(t.color)}"><div class="small" style="opacity:.85">${esc(t.conference)} · ${esc(t.division)}</div>
  <h2 style="font-size:38px;margin-top:6px">${esc(t.name)}</h2><div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><span class="pill" style="background:#fff;color:#121216">${r.w}–${r.l}</span>${sh ? `<span class="pill" style="background:rgba(0,0,0,.25);color:#fff">You hold ${sh} share${sh > 1 ? 's' : ''}</span>` : ''}</div></div>
  <div class="grid" style="margin-top:12px">
   <div class="card"><div class="small muted">Partners</div>${t.fighters.map(f => `<div class="row" style="margin-top:8px">${lvl(f)}<b>${fLink(f)}</b><span class="small muted" style="margin-left:auto">${F(f).owner ? esc(O(F(f).owner).handle) : 'FA'}</span></div>`).join('')}</div>
   <div class="card"><div class="small muted">Chemistry</div><div style="margin:8px 0"><b>${esc(t.chem.label)}</b></div><div class="bar"><i style="width:${chemPct}%"></i></div><div class="small muted" style="margin-top:6px">${t.chem.state === 'full' ? '+1 CPU level for both partners' : 'Neutral now · half at 2 weeks, full at 4'}</div></div>
   <div class="card"><div class="small muted">Home stage pool</div>${t.stages.map(s => `<div style="margin-top:6px"><b>${esc(s.name)}</b> <span class="small muted">· for ${esc(F(s.for).name)}${D.hazard[s.name] ? ' · hazards' : ''}</span></div>`).join('')}</div>
   <div class="card"><div class="small muted">Team items (home games)</div><div style="margin-top:6px"><b>${t.items.map(esc).join(' · ')}</b></div></div>
  </div>
  <div class="sec"><h2>Schedule</h2></div><div class="grid">${sets.map(setCard).join('')}</div>`;
}

function vSet(id){
  const s = D.sets.find(x => x.id === id); if (!s) return vHome();
  const h = T(s.home), a = T(s.away);
  const head = `<a class="back" href="#schedule">‹ Schedule</a>
  <div class="card"><div class="small muted">Week ${s.week} · ${DAYS[s.day]} ${esc(s.date)} · ${t12(s.time)} ET · best of 3</div>
  <div class="vs" style="margin-top:10px"><div><div class="row">${teamTag(s.home)}<b>${tLink(s.home)}</b></div><div class="small muted">Home</div></div><div class="big">${s.status === 'complete' ? `${s.score[0]}–${s.score[1]}` : 'vs'}</div><div class="r"><div class="row" style="justify-content:flex-end"><b>${tLink(s.away)}</b>${teamTag(s.away)}</div><div class="small muted">Away</div></div></div>
  </div>`;
  if (s.status !== 'complete') {
    return head + `<div class="grid" style="margin-top:12px">
      <div class="card"><div class="small muted">Stage pool (home)</div>${h.stages.map(x => `<div style="margin-top:6px"><b>${esc(x.name)}</b></div>`).join('')}<div class="small muted" style="margin-top:8px">The stage is revealed when each game loads.</div></div>
      <div class="card"><div class="small muted">Items (home)</div><div style="margin-top:6px"><b>${h.items.map(esc).join(' · ')}</b></div><div class="small muted" style="margin-top:8px">Item frequency set by the game-day vote.</div></div>
      <div class="card"><div class="small muted">Matchup</div>${[s.home, s.away].map(t => `<div class="row" style="margin-top:8px">${teamTag(t)}${T(t).fighters.map(f => `${lvl(f)} ${esc(F(f).name)}`).join(' &amp; ')}</div>`).join('')}</div>
    </div>`;
  }
  const hf = fightersOf(s, 'home'), af = fightersOf(s, 'away');
  const games = s.games.map((g, i) => {
    const winner = g.winner === 'home' ? s.home : s.away;
    const rows = [...hf, ...af].map(f => { const l = g.lines[f]; return `<tr><td><span class="row">${teamTag(hf.includes(f) ? s.home : s.away)}${lvl(f)}${fLink(f)}</span></td><td class="n">${l.kos}</td><td class="n">${l.sds}</td><td class="n">${l.team_kills}</td><td class="n">${l.dmg}%</td><td class="n"><b>${fmt(l.points)}</b></td></tr>`; }).join('');
    const feed = g.events.map(e => { const m = Math.floor(e.frame / 3600), sec = String(Math.floor(e.frame / 60) % 60).padStart(2, '0');
      const what = e.sd ? `<b>${esc(F(e.victim).name)}</b> SD'd` : e.team_kill ? `<b>${esc(F(e.killer).name)}</b> team-killed <b>${esc(F(e.victim).name)}</b>` : `<b>${esc(F(e.killer).name)}</b> KO'd <b>${esc(F(e.victim).name)}</b>${e.spike ? ' with a spike' : ''}${e.item ? ' with the ' + esc(e.item) : ''}`;
      return `<li><span class="muted">${m}:${sec}</span> ${what} at ${e.pct}%</li>`; }).join('');
    return `<div class="card" style="margin-top:12px"><div class="row"><h3 style="font-size:18px">Game ${i + 1} · ${esc(g.stage)}</h3><span class="pill" style="margin-left:auto">${esc(T(winner).short)} win</span></div>
      <div class="scroll" style="margin-top:8px"><table><thead><tr><th>Fighter</th><th class="n">KO</th><th class="n">SD</th><th class="n">TK</th><th class="n">Dmg</th><th class="n">Pts</th></tr></thead><tbody>${rows}</tbody></table></div>
      <details style="margin-top:8px"><summary class="small" style="cursor:pointer;min-height:32px">Stock-by-stock (${g.events.length} stocks)</summary><ul class="feed">${feed}</ul></details></div>`;
  }).join('');
  const pts = [...hf, ...af].map(f => `<tr><td><span class="row">${lvl(f)}${fLink(f)}</span></td><td class="n">${fmt(s.points[f])}</td></tr>`).join('');
  return head + games + `<div class="sec"><h2>Fantasy points</h2><span class="small muted">Per-game average, +5 for the set win</span></div><div class="card"><table><tbody>${pts}</tbody></table></div>`;
}

function vLeague(){
  const fs = fantasyStandings(); if (vLeague.sort) fs.sort((a,b)=>b[vLeague.sort]-a[vLeague.sort]);
  const w = vLeague.w || D.week;
  const ms = D.matchups.filter(m => m.week === w);
  const chat = [...D.chat, ...S.chat];
  return `<div class="sec"><h2>Smash Bros Since 2003</h2><span class="small muted">Private · 6 teams · 4 rostered, 3 starting · top 2 play the final</span></div>
  <div class="card scroll"><table><thead><tr><th>#</th><th>Team</th><th class="n">W–L</th><th class="n">PF</th><th class="n">PA</th></tr></thead><tbody>
  ${fs.map((r, i) => `<tr class="${!vLeague.sort && i === 1 ? 'cut' : ''}"><td>${fantasyStandings().findIndex(x=>x.id===r.id)+1}</td><td><a href="#owner-${esc(r.id)}"><b>${esc(O(r.id).team)}</b></a><div class="small muted">${esc(O(r.id).handle)}</div></td><td class="n">${r.w}–${r.l}</td><td class="n">${fmt(r.pf)}</td><td class="n">${fmt(r.pa)}</td></tr>`).join('')}</tbody></table>
  <div class="small muted" style="margin-top:6px">Top two qualify for the final. <button data-sort="">Reset order</button></div></div>
  <div class="sec"><h2>Matchups</h2></div>
  <div class="seg scroll" style="flex-wrap:nowrap">${Array.from({length: 10}, (_, i) => i + 1).map(i => `<button style="flex:none" data-act="lwk" data-w="${i}" class="${i === w ? 'on' : ''}">Wk ${i}</button>`).join('')}</div>
  <div class="grid">${ms.map(m => { const hp = m.week <= D.week ? teamScore(m.home, m.week) : null, ap = m.week <= D.week ? teamScore(m.away, m.week) : null;
    return `<div class="card"><div class="row"><b>${esc(O(m.home).team)}</b><span style="margin-left:auto">${hp === null ? '' : fmt(hp)}</span></div><div class="row" style="margin-top:4px"><b>${esc(O(m.away).team)}</b><span style="margin-left:auto">${ap === null ? '' : fmt(ap)}</span></div><div class="small muted" style="margin-top:6px">${m.week < D.week ? 'Final' : m.week === D.week ? 'In progress' : 'Upcoming'}</div></div>`; }).join('')}</div>
  <div class="sec"><h2>Draft board</h2><span class="small muted">Snake · 4 rounds</span></div>
  <div class="card scroll"><table><thead><tr><th>Pick</th><th>Team</th><th>Fighter</th></tr></thead><tbody>${D.draft.map(p => `<tr><td>${p.round}.${((p.pick - 1) % 6) + 1}</td><td>${esc(O(p.owner).handle)}</td><td><span class="row">${lvl(p.fighter)}${fLink(p.fighter)}</span></td></tr>`).join('')}</tbody></table></div>
  <div class="sec"><h2>League chat</h2></div>
  <div class="card chat">${chat.map(c => `<div class="msg"><b>${c.who === 'system' ? 'League' : esc(O(c.who)?.handle || c.who)}</b> <span class="small muted">${esc(c.t)}</span><div>${esc(c.text)}</div></div>`).join('')}
  <form class="row" id="chatf" style="margin-top:10px"><input id="chatin" type="text" placeholder="Talk trash" aria-label="Message" style="flex:1"><button class="btn sm" type="submit">Send</button></form></div>`;
}

function vOwner(id){
  const o = O(id); if (!o) return vLeague();
  const ros = D.rosters[id];
  const mine = myRoster();
  const pending = S.trades.find(t => t.with === id);
  return `<a class="back" href="#league">‹ League</a><div class="sec"><h2>${esc(o.team)}</h2><span class="small muted">${esc(o.handle)}</span></div>
  <div class="card list">${ros.map(f => `<div class="item">${lvl(f)}<b>${fLink(f)}</b><span class="small muted" style="margin-left:auto">${fmt(F(f).season_points)} pts</span></div>`).join('')}</div>
  ${id === 'you' ? '' : `<div class="sec"><h2>Propose a trade</h2><span class="small muted">Other owners can veto within 24 hours · deadline week 8</span></div>
  <div class="card">${pending ? `<p>Pending: your <b>${esc(F(pending.give).name)}</b> for their <b>${esc(F(pending.get).name)}</b>. Waiting on ${esc(o.handle)}.</p>` : `
   <div class="row" style="flex-wrap:wrap"><label class="small muted" for="give">You give</label><select id="give">${mine.map(f => `<option value="${esc(f)}">L${F(f).level} ${esc(F(f).name)}</option>`).join('')}</select>
   <label class="small muted" for="get">You get</label><select id="get">${ros.map(f => `<option value="${esc(f)}">L${F(f).level} ${esc(F(f).name)}</option>`).join('')}</select>
   <button class="btn sm" data-act="trade" data-o="${esc(id)}">Send offer</button></div><p class="small muted">Voting shares move with the fighter when a trade completes.</p>`}</div>`}`;
}

const BASE_TALLY = (key, n) => { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return Array.from({length: n}, (_, i) => 20 + ((h >> (i * 5)) % 90)); };
function question(qid, prompt, opts, weight){
  const base = BASE_TALLY(qid, opts.length);
  const pick = S.ballots[qid];
  const tally = base.map((b, i) => b + (pick === i ? weight : 0));
  const tot = tally.reduce((a, b) => a + b, 0);
  return `<div style="margin-top:12px"><div><b>${esc(prompt)}</b></div>${opts.map((o, i) => `<div class="opt ${pick === i ? 'on' : ''}" role="button" tabindex="0" data-act="ballot" data-q="${esc(qid)}" data-i="${i}"><span style="flex:1">${esc(o)}</span><span class="bar"><i style="width:${tally[i] / tot * 100}%"></i></span><span class="small muted" style="width:44px;text-align:right">${Math.round(tally[i] / tot * 100)}%</span></div>`).join('')}</div>`;
}
function vVote(){
  const sh = myShares();
  const tonight = D.sets.filter(s => s.week === D.week && s.day === NOW_DAY && (sh[s.home] || sh[s.away]));
  const gd = tonight.map(s => {
    const mine = sh[s.home] ? s.home : s.away, opp = mine === s.home ? s.away : s.home;
    const w = sh[mine];
    const qs = mine === s.home
      ? question(`${s.id}-protect`, `Protect a stage in your home pool`, T(mine).stages.map(x => x.name), w) + question(`${s.id}-freq`, 'Item frequency for this home set', ['Low', 'Medium', 'High'], w)
      : question(`${s.id}-ban`, `Ban a stage from ${T(opp).name}'s home pool`, T(opp).stages.map(x => x.name), w);
    return `<div class="card" style="margin-top:12px"><div class="row"><span class="pill red">Closes ${t12(closeAt(s.time))}</span><span class="small muted">at the pre-game countdown</span></div>
      <h3 style="font-size:19px;margin-top:10px">${esc(T(s.home).name)} vs ${esc(T(s.away).name)}</h3><div class="small muted">You vote for ${esc(T(mine).name)} with ${w} share${w > 1 ? 's' : ''}</div>${qs}</div>`;
  }).join('') || '<div class="card">None of tonight\'s sets involve your teams.</div>';
  const myTeams = Object.keys(sh);
  const weekly = myTeams.map(t => { const tt = T(t), w = sh[t];
    return `<div class="card" style="margin-top:12px"><div class="row">${teamTag(t)}<h3 style="font-size:19px">${esc(tt.name)}</h3><span class="small muted" style="margin-left:auto">${w} share${w > 1 ? 's' : ''}</span></div>
      ${question(`${t}-swap`, 'Blind swap: throw a fighter into this week\'s pool?', ['Stay put', ...tt.fighters.map(f => `Throw in L${F(f).level} ${F(f).name}`)], w)}
      ${question(`${t}-rival`, 'Declare a rival', ['No rival', ...D.teams.filter(x => x.division === tt.division && x.id !== t).map(x => x.name)], w)}</div>`; }).join('');
  const prop = myTeams[0];
  const other = D.teams.find(t => t.id !== prop && t.conference !== T(prop).conference);
  const tp = `<div class="card" style="margin-top:12px"><div class="small muted">Trade proposal · both teams' shareholders must approve</div>
    <h3 style="font-size:19px;margin-top:6px">${esc(T(prop).name)} send ${esc(F(T(prop).fighters[1]).name)} to ${esc(other.name)} for ${esc(F(other.fighters[0]).name)}</h3>
    <div class="small muted">L${F(T(prop).fighters[1]).level} for L${F(other.fighters[0]).level} · both new pairs play at −1 level for 2 weeks</div>
    ${question(`trade-${prop}`, 'Approve this trade?', ['Approve', 'Reject'], sh[prop])}</div>`;
  return `<div class="sec"><h2>Game-day votes</h2><span class="small muted">Tonight · votes close at each set's countdown</span></div>${gd}
  <div class="sec"><h2>Weekly votes</h2><span class="small muted">Close Sunday after the last set</span></div>
  <div class="card small">Blind swap pool this week: <b>1 team</b> has entered. The swap only happens if 2 or more teams enter, and nobody picks who comes back.</div>${weekly}${tp}
  <p class="small muted">Your shares: ${myTeams.map(t => `${esc(T(t).short)} ${sh[t]}`).join(' · ')}. One share per fighter you roster, counted once across all your leagues.</p>`;
}

