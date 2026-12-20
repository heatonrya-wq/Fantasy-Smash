import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { league } from './league.js';
import { one } from '../src/db.js';

test('manual PC sessions elect one owner, protect an active set, and recover a disconnected set',async () => {
  const l = await league();
  try {
    const pair = async (name:string) => {
      const {id,token} = await l.edit('POST','/runners/connection',{name});
      const session = randomUUID(), headers = {authorization:'Bearer '+token,'x-match-session':session};
      const post = (route:string,data={}) => l.ok('POST','/runner/'+route,null,data,headers);
      return {id,headers,beat:(stop=false)=>post('lease',{session,stop}),claim:()=>post('jobs/claim')};
    };
    const first = await one(l.db.pool,'select id from sets order by scheduled_at limit 1');
    await l.lockAt(first.id);
    const a = await pair('Main PC'), b = await pair('Second PC');
    assert.equal((await a.claim()).kind,'idle');
    assert.equal((await a.beat()).role,'active');
    assert.equal((await b.beat()).role,'standby');
    assert.equal((await l.call('PATCH','/admin/runners/'+a.id+'/priority','visitor',{priority:3})).s,403);
    const job = await a.claim();
    assert.equal(job.kind,'league_set');
    await l.edit('PATCH','/runners/'+a.id+'/priority',{priority:3});
    assert.equal((await a.beat()).role,'active');
    assert.equal((await b.claim()).kind,'idle');
    l.setNow(new Date(+l.at()+40000));
    await b.beat();
    l.setNow(new Date(+l.at()+21000));
    assert.equal((await b.beat()).role,'active');
    assert.equal((await b.claim()).job.id,job.job.id);
    assert.equal((await a.claim()).kind,'idle');
    assert.equal((await l.call('POST','/runner/jobs/'+job.job.id+'/events',null,{type:'game_started'},a.headers)).s,403);
    await b.beat(true);
    assert.equal((await a.beat()).role,'active');
    await b.beat();
    assert.equal((await a.beat()).role,'yield');
    await a.beat(true);
    assert.equal((await b.beat()).role,'active');
    const list = await l.edit('GET','/runners/connection');
    assert.deepEqual(list.computers.map((p:any)=>p.role),['active','off']);
    assert.equal((await l.call('POST','/runner/lease',null,{session:randomUUID()},b.headers)).s,409);
    await b.beat(true);
    await Promise.all([a.beat(),b.beat()]);
    assert.equal((await l.edit('GET','/runners/connection')).computers.filter((p:any)=>p.role==='active').length,1);
  } finally {await l.close();}
});
