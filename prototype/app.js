index()
S=load()
const menu=[
 ['about','How to Play','Learn what Fantasy Smash is and how it works.'],
 ['team','My Team','Set your lineup and manage waivers.'],
 ['matchup','Matchup','Compare this week’s starters.'],
 ['league','League','Check standings, results and chat.'],
 ['fighters','Fighters','Browse all 26 fighters.'],
 ['cpu','CPU League','Explore doubles teams and schedules.'],
 ['vote','Voting','Vote on stages, items and trades.'],
 ['draft','Draft Room','Practice a four-round snake draft.']
]
const paths=(n,fn)=>Array.from({length:n},(_,i)=>`<path d="${fn(i)}"/>`).join('')
$('#mesh').innerHTML=paths(54,i=>`M${i*32-100} -20 q${(i-25)*-6} 510 0 960`)+paths(40,i=>`M-20 ${i*31-130} Q650 ${i*23} 1500 ${i*32-150}`)
$('#waves').innerHTML=paths(19,i=>`M-60 ${570+i*13} C340 500 990 ${80+i*14} 1100 190 S450 910 900 ${843-i*9} S1390 350 1580 400`)
let audio
function ping(){
 if(!S.sound||!window.AudioContext)return
 audio??=new AudioContext()
 const a=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime
 a.frequency.value=730;a.frequency.exponentialRampToValueAtTime(1270,t+.045)
 g.gain.value=.045;g.gain.exponentialRampToValueAtTime(.0001,t+.11)
 a.connect(g).connect(audio.destination);a.start();a.stop(t+.12)
}
const opponent=()=>D.matchups.find(m=>m.week===D.week&&[m.home,m.away].includes('you'))
const rival=()=>opponent().home==='you'?opponent().away:opponent().home
const record=id=>{const r=fantasyStandings().find(x=>x.id===id);return r.w+'–'+r.l}
function scoreboard(){
 return `<div class="score">${['you',rival()].map((id,i)=>`<div class="lane"><small>P${i+1}</small><div>${esc(O(id).team)}<small>${record(id)} &nbsp; / &nbsp; ${esc(O(id).handle)}</small></div><strong>${fmt(teamScore(id,D.week))}</strong></div>`).join('')}</div>`
}
// The bar face masks the left side of the concentric end cap.
const menuCap = '<svg class="menu-cap" aria-hidden="true" viewBox="0 0 100 100"><path class="well" d="M50 16a34 34 0 0 1 0 68Z"/><path class="rim" d="M50 27a23 23 0 0 1 0 46Z"/><path class="core" d="M50 40a10 10 0 0 1 0 20Z"/></svg>'
function vHome(){
 const tonight=D.sets.filter(x=>x.week===D.week&&x.day===NOW_DAY)
 return `<section class="console"><h1>Main Menu</h1>
 <div class="choices">${menu.map(([key,label],i)=>`<a href="#${key}" data-index="${i}" class="${i?'':'selected'}"><span>${label}</span>${menuCap}</a>`).join('')}</div>
 <aside><a class="broadcast" href="#matchup"><h3>My Matchup <small>WEEK ${D.week} ▸</small></h3>${scoreboard()}</a>
 <div class="tonight"><h3>Tonight <a href="#schedule">SCHEDULE ▸</a></h3>
 ${tonight.map(s=>`<a class="fixture" href="#set-${s.id}"><b>${teamTag(s.home)}${T(s.home).short}</b><em>VS</em><b>${teamTag(s.away)}${T(s.away).short}</b><time>${t12(s.time)} ET</time></a>`).join('')}</div></aside>
 <div id="hint">${menu[0][2]}</div></section>
 <footer><span><kbd>↑</kbd> <kbd>↓</kbd> Select</span><span><kbd>Enter</kbd> Confirm</span><span><kbd>Esc</kbd> Main menu</span></footer>`
}
// Vector insignia for roster slots
const marks={
 mario:'M9 50Q-1 7 50 9T91 50L98 64Q50 49 2 64ZM29 46H38V30L50 42 62 30V46H71V18H61L50 29 39 18H29ZM8 68Q28 78 50 62Q72 78 92 68Q86 95 50 85Q14 95 8 68Z',
 luigi:'M9 50Q-1 7 50 9T91 50L98 64Q50 49 2 64ZM38 46H66V38H48V18H38ZM8 68Q28 78 50 62Q72 78 92 68Q86 95 50 85Q14 95 8 68Z',
 'dr-mario':'M28 8H72V28H92V72H72V92H28V72H8V28H28ZM44 22V44H22V56H44V78H56V56H78V44H56V22Z',
 'donkey-kong':'M15 6L50 18 85 6 69 35 86 75 50 98 14 75 31 35ZM36 29H64L50 20Z',
 'captain-falcon':'M3 11L42 30 51 48 62 23 98 8 82 37 65 43 94 41 80 56 62 61 76 65 50 94 27 64 42 61 19 55 6 40 34 44 18 36Z',
 falco:'M5 22L50 30 86 4 73 32 96 28 79 50 59 55 87 68 53 72 39 95 27 63ZM27 40L47 56 58 41Z',
 'young-link':'M13 10L87 10 80 69 50 94 20 69ZM50 22L26 64H74ZM50 64L38 43H62Z',
 zelda:'M50 4L94 81H6ZM50 81L28 43H72ZM35 83L50 98 65 83Z',
 peach:'M6 23L32 45 50 7 68 45 94 23 82 78H18ZM50 41L40 58 50 70 60 58ZM18 82H82V91H18Z',
 ganondorf:'M8 6L29 25 50 9 71 25 92 6 86 49 68 76 50 95 32 76 14 49ZM50 19L40 37 50 50 60 37ZM21 40L45 55 33 60ZM79 40L55 55 67 60Z',
 pichu:'M2 6L38 20 44 44 56 44 62 20 98 6 94 43 78 54 84 76 50 96 16 76 22 54 6 43ZM31 57H40V68H31ZM60 57H69V68H60Z',
 roy:'M12 80Q0 55 32 25L28 46Q57 32 50 3Q79 20 75 54L88 37Q106 80 57 97Q72 78 52 52Q51 73 37 72L32 92Z',
 marth:'M50 3L64 25 57 64 84 56 76 72H56L58 94H42L44 72H24L16 56 43 64 36 25ZM48 22H52V57H48Z',
 ness:'M3 50A47 47 0 1 0 97 50A47 47 0 1 0 3 50ZM8 45H35Q50 22 65 45H92V55H65Q50 78 35 55H8ZM42 50A8 8 0 1 0 58 50A8 8 0 1 0 42 50Z',
 jigglypuff:'M8 10L34 20Q50 1 69 20L92 10 87 41Q102 90 50 94Q-2 90 13 41ZM19 54A10 14 0 1 0 39 54A10 14 0 1 0 19 54ZM61 54A10 14 0 1 0 81 54A10 14 0 1 0 61 54ZM37 30Q50 14 60 27Q53 42 44 31Z',
 mewtwo:'M25 6L41 24H59L75 6 84 48 66 69 61 89H39L34 69 16 48ZM23 41L43 52 38 61ZM77 41L57 52 62 61Z',
 sheik:'M4 48L26 29 21 12 40 22 50 4 60 22 79 12 74 29 96 48 59 72 50 98 41 72ZM21 48Q50 13 79 48Q50 83 21 48ZM39 48A11 11 0 1 0 61 48A11 11 0 1 0 39 48Z',
 yoshi:'M50 4C76 4 91 52 88 68C80 106 20 106 12 68C9 52 24 4 50 4ZM29 37A13 13 0 1 0 55 37A13 13 0 1 0 29 37ZM54 66A12 12 0 1 0 78 66A12 12 0 1 0 54 66ZM21 71A8 8 0 1 0 37 71A8 8 0 1 0 21 71Z',
 'mr-game--watch':'M28 5H72V16H63V30L86 45V56H65V68H80V93H55V73H43V93H16V80H28V52H9V39H37V16H28Z',

 samus:'M10 58V39Q11 5 50 5T90 39V58L75 81 62 70 55 94H45L38 70 25 81ZM16 31L26 54 43 58 50 71 57 58 74 54 84 31 50 43Z',
 bowser:'M4 12L29 28 38 9 50 23 62 9 71 28 96 12 87 47 96 61 77 84 50 94 23 84 4 61 13 47ZM17 39L29 58 44 53ZM83 39L71 58 56 53ZM24 66L35 82 40 71 50 78 60 71 65 82 76 66Z',
 'ice-climbers':'M2 80L31 20 46 46 63 9 98 80ZM19 64L31 54 41 64 31 39ZM47 59L63 47 79 59 63 28Z',
 pikachu:'M1 3L34 25 66 25 99 3 87 39 81 44 88 74 64 92H36L12 74 19 44 13 39ZM24 51H35V62H24ZM65 51H76V62H65ZM44 69L50 75 56 69Z',
 fox:'M9 5L39 23 61 23 91 5 84 46 98 43 50 95 2 43 16 46ZM19 42L42 65 39 49ZM81 42L58 65 61 49Z',
 kirby:'M50 3L63 33 97 36 71 59 80 94 50 75 20 94 29 59 3 36 37 33Z',
 link:'M50 5L97 86H3ZM27 46H73L50 85Z'
}
function emblem(f){
 const name=F(f).name,code=name.split(/[ .-]+/).map(x=>x[0]).join('').slice(0,2).toUpperCase()
 return `<svg class="mark" viewBox="0 0 100 100" aria-hidden="true">${marks[f]?`<path fill-rule="evenodd" d="${marks[f]}"/>`:`<text x="50" y="75" text-anchor="middle" font-size="70" font-weight="900" font-style="italic">${esc(code)}</text>`}</svg>`
}
const heading=(title,link='')=>`<div class="sec"><h2>${title}</h2>${link}</div>`
function vTeam(){
 const lineup=myLineup(),bench=myRoster().find(f=>!lineup.includes(f))
 return heading(O('you').team,'<a class="more" href="#matchup">My matchup ▸</a>')+
 `<div class="slots">${[...lineup,bench].map((f,i)=>`<article><small>${i===3?'BENCH':'P'+(i+1)+'　STARTER'}</small><a href="#fighter-${f}">${emblem(f)}<b>${F(f).name}</b></a>
 <div>LV ${F(f).level} <strong>${fmt(wp(f,D.week))} pts</strong></div>
 ${lockedFighter(f)?'<span>Locked</span>':i===3?'<span>Reserve</span>':`<button data-swap="${f}" ${lockedFighter(bench)?'disabled':''}>Swap for ${F(bench).name}</button>`}</article>`).join('')}</div>
 <p class="muted">Week ${D.week} · ${lockedFighter(bench)?F(bench).name+" has played. Bench swaps are locked.":"Fighters lock at their first set."} Select a fighter for stats.</p>`
 +heading('Free agents','<a href="#fighters">All fighters ▸</a>')+
 D.free_agents.map(f=>`<div class="item">${lvl(f)}${fLink(f)}<span class="muted">${fmt(F(f).projection)} proj.</span><button style="margin-left:auto" data-claim="${f}">${S.claims.some(c=>c.add===f)?'Cancel claim':'Claim'}</button></div>`).join('')+
 `<p class="small muted">Claims drop ${F(bench).name} if awarded. Changes stay in this demo.</p>`+
 (S.claims.length||S.trades.length?heading('Pending moves')+S.claims.map(c=>`<p>Claim ${F(c.add).name} / drop ${F(c.drop).name}</p>`).join('')+S.trades.map(t=>`<p>${esc(O(t.with).team)} · Offer ${F(t.give).name} for ${F(t.get).name}</p>`).join(''):'')
}
function matchup(){
 const other=D.lineups[rival()][D.week]
 return heading('Week '+D.week+' • Matchup','<a href="#team">Edit lineup ▸</a>')+scoreboard()+
 `<div class="duels">${myLineup().map((f,i)=>`<div>${[f,other[i]].map(id=>`<section>${emblem(id)}<div>${fLink(id)}<small>${fmt(F(id).projection)} proj.</small></div><strong>${fmt(wp(id,D.week))}</strong></section>`).join('')}</div>`).join('')}</div>`+heading('Scoring')+`<div class="grid">${Object.entries(D.scoring).map(([k,v])=>`<div class="item">${k.replaceAll('_',' ')}<b style="margin-left:auto">${v}</b></div>`).join('')}</div>`
}
let order='season_points',query=''
function fighters(){
 const list=[...D.fighters].sort((a,b)=>b[order]-a[order])
 return heading('Fighters','<a href="#team">My team ▸</a>')+
 `<div class="seg"><input id="search" type="search" placeholder="Find a fighter" aria-label="Find a fighter" value="${esc(query)}">${Object.entries({season_points:'Season points',level:'Level',projection:'Projection'}).map(([k,label])=>`<button data-order="${k}" class="${order===k?'on':''}">${label}</button>`).join('')}</div>
 <div class="scroll"><table><thead><tr><th>Fighter</th><th>CPU</th><th>Owner</th><th class="n">Proj.</th><th class="n">Pts</th></tr></thead><tbody>${list.map(f=>`<tr data-name="${esc(f.name.toLowerCase())}"><td>${lvl(f.id)} ${fLink(f.id)}</td><td>${teamTag(f.team)}${T(f.team).short}</td><td>${f.owner?esc(O(f.owner).handle):'Free agent'}</td><td class="n">${fmt(f.projection)}</td><td class="n">${fmt(f.season_points)}</td></tr>`).join('')}</tbody></table></div><p id="empty" hidden>No fighters found.</p>`
}
function filter(){
 let n=0
 document.querySelectorAll('[data-name]').forEach(row=>{row.hidden=!row.dataset.name.includes(query.toLowerCase().trim());if(!row.hidden)n++})
 $('#empty').hidden=!!n
}
const pickOwner=i=>D.draft[i]?.owner
function draft(){
 const picks=S.draft
 return heading('Draft Room','<button data-reset>Restart practice</button>')+
 `<p>${picks.length===24?'Practice complete':`Round ${pickOwner(picks.length)?D.draft[picks.length].round:4} / 4　·　Pick ${picks.length+1}　·　Your turn`}</p>
 <div class="pool">${D.fighters.map(f=>`<button data-pick="${f.id}" ${picks.includes(f.id)||picks.length===24?'disabled':''}>${emblem(f.id)}${esc(f.name)}<small>${fmt(f.projection)} proj.</small></button>`).join('')}</div>
 <p class="muted">Practice snake draft · Other owners select by projection. Your season roster stays unchanged.</p>
 <div class="grid">${D.owners.map(o=>`<section class="card"><h3>${esc(o.team)}</h3>${picks.map((f,i)=>pickOwner(i)===o.id?`<p>#${i+1}　${fLink(f)}</p>`:'').join('')}</section>`).join('')}</div>`
}
const pages={home:vHome,about:vGuide,team:vTeam,matchup,league:vLeague,cpu:vCpu,fighters,vote:vVote,schedule:vSchedule,draft}
const detail={fighter:vFighter,team:vTeamPage,owner:vOwner,set:vSet}
const route=()=>location.hash.slice(1)||'home'
function render(){
 const key=route(),m=key.match(/^(fighter|team|owner|set)-([a-z0-9-]+)$/),guide=key==='about'||key.startsWith('about-')
 const parent=guide?'about':m?({fighter:'fighters',team:'cpu',owner:'league',set:'cpu'})[m[1]]:key==='schedule'?'cpu':key
 const home=!guide&&!m&&(!Object.hasOwn(pages,key)||key==='home')
 document.body.classList.toggle('home',home)
 $('#sound').textContent=S.sound?'Sound on':'Sound off'
 $('#sound').setAttribute('aria-pressed',!!S.sound)
 $('#tabs').innerHTML=[['home','Main Menu'],...menu].map(([id,title])=>`<a href="#${id}" class="${id===parent?'on':''}">${title}</a>`).join('')
 $('#app').innerHTML=guide?vGuide():m?detail[m[1]](m[2]):home?vHome():pages[key]()
 if($('#search'))filter()
 if(key!==render.last){
 window.scrollTo(0,0);$('#tabs .on')?.scrollIntoView({block:'nearest',inline:'nearest'})
 if(guide&&render.last?.startsWith('about')){
 $('#guide-title')?.scrollIntoView({block:'start'})
 $('.guide-nav [aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'})
 $('#guide-title')?.focus?.({preventScroll:true})
 }
 }
 render.last=key
}
function highlight(a){
 if(!a||a.classList.contains('selected'))return
 $('.selected')?.classList.remove('selected');a.classList.add('selected')
 $('#hint').textContent=menu[a.dataset.index][2];ping()
}
for(const event of ['pointerover','focusin'])document.addEventListener(event,e=>highlight(e.target.closest('[data-index]')))
document.addEventListener('keydown',e=>{
 if(e.target.matches('input,select,textarea'))return
 if(e.key==='Escape'){location.hash='home';return}
 if(['Enter',' '].includes(e.key)&&e.target.matches('.opt')){e.preventDefault();e.target.click();return}
 const a=$('.selected')
 if(!a)return
 if(e.key==='Enter'&&!e.target.closest('button,a'))a.click()
 if(['ArrowUp','ArrowDown'].includes(e.key)){
 e.preventDefault();const i=(+a.dataset.index+(e.key==='ArrowUp'?-1:1)+menu.length)%menu.length
 document.querySelectorAll('[data-index]')[i].focus()
 }
})
document.addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;filter()}})
document.addEventListener('submit',e=>{
 e.preventDefault()
 if(e.target.id==='chatf'&&$('#chatin').value.trim()){
 S.chat.push({who:'you',text:$('#chatin').value.trim(),t:'Fri 6:30 PM'});save();render();$('#chatin').focus()
 }
})
document.addEventListener('click',e=>{
 const b=e.target.closest('button,[data-act]')
 if(!b)return
 const d=b.dataset
 if(b.id==='sound')S.sound=!S.sound
 else if(d.swap){
 const bench=myRoster().find(f=>!myLineup().includes(f))
 if(lockedFighter(bench)||lockedFighter(d.swap))return
 S.lineup=myLineup().map(f=>f===d.swap?bench:f);toast('Lineup saved')
 }else if(d.claim){
 const i=S.claims.findIndex(c=>c.add===d.claim)
 if(i>=0)S.claims.splice(i,1)
 else S.claims.push({add:d.claim,drop:myRoster().find(f=>!myLineup().includes(f))})
 }else if(d.pick){
 if(S.draft.includes(d.pick)||pickOwner(S.draft.length)!=='you')return
 S.draft.push(d.pick)
 while(S.draft.length<24&&pickOwner(S.draft.length)!=='you'){
 S.draft.push(D.fighters.filter(f=>!S.draft.includes(f.id)).sort((a,b)=>b.projection-a.projection)[0].id)
 }
 }else if('reset' in d)S.draft=[]
 else if(d.order)order=d.order
 else if('sort' in d)vLeague.sort=d.sort
 else if(d.act==='wk')vSchedule.w=+d.w
 else if(d.act==='lwk')vLeague.w=+d.w
 else if(d.act==='ballot'){S.ballots[d.q]=+d.i;toast('Vote saved locally')}
 else if(d.act==='trade'){S.trades.push({with:d.o,give:$('#give').value,get:$('#get').value});toast('Practice offer saved to My Team')}
 else return
 ping();save();render()
})
addEventListener('hashchange',render)
render()


