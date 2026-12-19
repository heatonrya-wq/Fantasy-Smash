import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { one, tx } from '../src/db.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { closeWindow } from '../src/services/votes.js';
import { flushVotePush } from '../src/services/votePush.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('vote inbox, private choices, share weights, close, push retries and expiry', async () => {
  const db = await freshDb(), pool = db.pool;
  let now = new Date(Date.now()+60000);
  const app = buildApp({ pool, devAuth: true, now: () => now });
  const keys = ['VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'];
  const saved = keys.map(k=>process.env[k]);
  try {
    keys.forEach(k=>process.env[k]='test-only');
    const s = await createSeason(pool,{gameId:'melee',number:1,name:'Vote test',startsOn:'2026-11-18'});
    await setupSeason(pool,s.id,scheduleFile(),TEAM_SPECS,{seed:1});
    const api = async (url:string, payload?:object, who='alex', status=200, method:'GET'|'PUT'|'DELETE'=payload?'PUT':'GET') => {
      const res = await app.inject({ method, url:'/v1/'+url, headers:{'x-user-handle':who}, payload });
      assert.equal(res.statusCode,status,res.body);
      return res.json();
    };
    const alex = await api('me'), jo = await api('me',undefined,'jo');
    const sub={ endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{auth:Buffer.alloc(16).toString('base64url'),p256dh:Buffer.alloc(65).toString('base64url')} };
    await api('me/votes/push',{...sub,endpoint:'https://example.com/'},'alex',400);
    await api('me/votes/push',sub);
    const start=new Date(+now+1000), deadline=new Date(+now+900000);
    const team=await one(pool,'select id from cpu_teams where season_id=$1 limit 1',[s.id]);
    const w=await one(pool,`insert into vote_windows(season_id,cpu_team_id,cadence,opens_at,closes_at,status)
      values($1,$2,'weekly',$3,$4,'open') returning id`,[s.id,team.id,start,deadline]);
    await pool.query('insert into vote_eligibility values ($1,$2,2), ($1,$3,1)',[w.id,alex.id,jo.id]);
    const question=async (kind:string)=>{
      const q=await one(pool,'insert into vote_questions(window_id,type,prompt) values($1,$2,$2) returning id',[w.id,kind]);
      await pool.query(`insert into vote_options(question_id,label,value,position) values ($1,'A','{}',0),($1,'B','{}',1)`,[q.id]);
      return q.id;
    };
    const id=await question('blind_swap_entry');
    await question('rival');
    assert.deepEqual(await api('vote-windows'),[]);
    now=start;
    assert.equal((await api('me/notifications')).length,1);
    assert.deepEqual(await api('vote-windows',undefined,'outsider'),[]);
    assert.deepEqual(await api('me/notifications',undefined,'outsider'),[]);
    assert.equal((await api('me/votes/count')).pending,2);
    const [window]=await api('vote-windows');
    const [a,b]=window.questions.find((q:any)=>q.id===id).options;
    assert.equal(window.shares,2);
    assert.equal('votes' in a,false);
    const ballot='vote-questions/'+id+'/ballot';
    await api(ballot,{optionId:a.id},'outsider',403);
    await api(ballot,{optionId:window.questions.find((q:any)=>q.id!==id).options[0].id},'alex',400);
    await api(ballot,{optionId:a.id});
    assert.equal((await api(ballot,{optionId:b.id})).weight,2);
    await api(ballot,{optionId:a.id},'jo');
    assert.equal((await api('me/votes/count')).pending,1);
    assert.equal((await api('vote-windows'))[0].questions.find((q:any)=>q.id===id).myOptionId,b.id);
    await api('vote-questions/'+id+'/tally',undefined,'alex',403);
    assert.deepEqual(await api('me/votes/history'),[]);
    let calls=0;
    await flushVotePush(pool,now,async()=>{calls++;throw {statusCode:503};});
    await flushVotePush(pool,now,async()=>{calls++;});
    assert.equal(calls,1);
    now=new Date(+now+130000);
    await flushVotePush(pool,now,async(device)=>{assert.equal(device.endpoint,sub.endpoint);calls++;});
    assert.equal(calls,2);
    await question('cpu_trade_approve');
    assert.equal((await api('me/notifications')).length,2);
    await flushVotePush(pool,now,async()=>{throw {statusCode:410};});
    assert.equal((await one(pool,'select count(*) from vote_push_subscriptions')).count,0);
    now=deadline;
    await api(ballot,{optionId:a.id},'alex',409);
    assert.deepEqual(await api('vote-windows'),[]);
    await tx(pool,c=>closeWindow(c,w.id));
    const result=(await api('me/votes/history')).find((q:any)=>q.id===id);
    assert.deepEqual([result.choice,result.winner,result.votes],['B','B',3]);
    assert.deepEqual(await api('me/votes/history',undefined,'outsider'),[]);
  } finally {
    keys.forEach((k,i)=>{if(saved[i]===undefined) delete process.env[k]; else process.env[k]=saved[i];});
    await app.close();
    await db.drop();
  }
});
