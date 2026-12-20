import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { one } from '../src/db.js';
import { createSeason, setupSeason } from '../src/services/season.js';

import { flushMobilePush } from '../src/services/mobilePush.js';
import { createLeague } from '../src/services/fantasy.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('mobile alerts are separate, leased, retried and removable', async () => {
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
    await api('me/mobile-push',{...sub,endpoint:'https://example.com/'},'alex',400);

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
    const questionId=await question('rival');
    now = start;
    await api('me/mobile-push',sub);
    assert.equal((await one(pool,'select count(*) from vote_push_subscriptions')).count,0);
    const league=await createLeague(pool,alex.id,{seasonId:s.id,name:'Friends',visibility:'private',maxTeams:4,teamName:'Owls'});
    const soon=new Date(+now+540000);
    await pool.query('update leagues set draft_at=$1 where id=$2',[soon,league.id]);
    const [first,second]=(await pool.query("select id from sets where kind='regular' limit 2")).rows;
    await pool.query("update sets set scheduled_at=$1,status='locked' where id=$2",[soon,first.id]);
    await pool.query("update sets set completed_at=$1,status='complete' where id=$2",[now,second.id]);
    const sent:string[]=[];
    const record=async (device:typeof sub,kind:string,ttl:number)=>{
      assert.equal(device.endpoint,sub.endpoint);
      assert.ok(ttl>0);
      sent.push(kind);
      if(kind==='draft') throw {statusCode:503};
    };
    await pool.query('update seasons set test_now=$1 where id=$2',[now,s.id]);
    await flushMobilePush(pool,now,record);
    assert.deepEqual(sent,[]);
    await pool.query('update seasons set test_now=null where id=$1',[s.id]);
    await Promise.all([flushMobilePush(pool,now,record),flushMobilePush(pool,now,record)]);
    assert.deepEqual(sent.sort(),['deadline','draft','match','result']);
    await flushMobilePush(pool,new Date(+now+121000),record);
    assert.equal(sent.length,5);
    assert.equal(sent[4],'draft');
    await api('me/mobile-push',sub,'jo',200,'DELETE');
    assert.equal((await one(pool,'select count(*) from mobile_push_subscriptions')).count,1);
    await api('me/mobile-push',sub,'alex',200,'DELETE');
    assert.equal((await one(pool,'select count(*) from mobile_push_delivery')).count,0);
    // Jo has a ballot but no team. Once answered, no reminders should go to this device.
    await api('me/mobile-push',sub,'jo');
    const option=await one(pool,'select id from vote_options where question_id=$1 and position=0',[questionId]);
    await pool.query('insert into ballots(question_id,user_id,option_id,weight) values ($1,$2,$3,1)',[questionId,jo.id,option.id]);
    await flushMobilePush(pool,now,record);
    assert.equal(sent.length,5);
    await question('team_name');
    await flushMobilePush(pool,now,async () => { throw { statusCode:410 }; });
    assert.equal((await one(pool,'select count(*) from mobile_push_subscriptions')).count,0);
  } finally {
    keys.forEach((k,i)=>{if(saved[i]===undefined) delete process.env[k]; else process.env[k]=saved[i];});
    await app.close();
    await db.drop();
  }
});
