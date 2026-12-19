// Exercise the built offline artifact with no external dependencies.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const html=fs.readFileSync(__dirname+'/index.html','utf8')
const script=html.split('<script>')[1].split('</script>')[0]
const events={},node={classList:{toggle(){}},style:{},setAttribute(){},scrollIntoView(){}}
const context=vm.createContext({
 window:{scrollTo(){}},location:{hash:''},addEventListener(){},setTimeout(){},clearTimeout(){},
 document:{body:node,querySelector:()=>node,querySelectorAll:()=>[],addEventListener:(k,f)=>events[k]=f},
 fire:dataset=>events.click({target:{closest:()=>({dataset})}}),assert
})
vm.runInContext(script,context)
vm.runInContext(`
for(const fn of Object.values(pages))assert.ok(fn().length)
// Every guide section must work as a direct URL without changing practice state.
const guideState=JSON.stringify(S)
for(const section of guideSections){
 location.hash='#about-'+section.id
 render()
 const page=vGuide()
 assert.ok(page.includes('id="guide-title" tabindex="-1">'+section.title))
 assert.equal((page.match(/aria-current="page"/g)||[]).length,1)
 assert.ok(page.includes('href="#about-'+section.id+'" aria-current="page"'))
 assert.equal(render.last,'about-'+section.id)
}
assert.equal(JSON.stringify(S),guideState)
location.hash='#about-unknown'
assert.ok(vGuide().includes(guideSections[0].title))
location.hash=''
render()
for(const f of D.fighters){assert.ok(marks[f.id]);assert.ok(vFighter(f.id).includes(esc(f.name)))}
for(const t of D.teams)assert.ok(vTeamPage(t.id))
for(const o of D.owners)assert.ok(vOwner(o.id))
for(const s of D.sets)assert.ok(vSet(s.id))
const old=myLineup().join()
fire({swap:'samus'})
assert.equal(myLineup().join(),old)
D.sets=D.sets.filter(s=>s.week!==D.week)
fire({swap:'samus'})
assert.ok(myLineup().includes('pikachu'))
for(let i=0;i<4;i++)fire({pick:D.fighters.find(f=>!S.draft.includes(f.id)).id})
assert.equal(new Set(S.draft).size,24)
assert.ok(draft().includes('Practice complete'))
fire({reset:''})
assert.equal(S.draft.length,0)
`,context)
console.log('All guide routes, screen, profile, set, lineup and practice draft checks passed.')

