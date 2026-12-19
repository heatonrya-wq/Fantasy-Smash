import { test } from 'node:test';
import assert from 'node:assert/strict';
import { one } from '../src/db.js';
import { league } from './league.js';

test('a changed game-day ballot reaches the next test match and weekly trades stay private', { timeout: 120000 }, async () => {
  const L = await league();
  const { db: { pool }, edit, ok, call } = L;
  try {
    const { id } = await edit('POST','/seasons/new',{ name:'Ballot lab', fromSeason:L.season.id, test:true, regularWeeks:4 });
    const jump = () => edit('POST',`/seasons/${id}/test/jump`,{to:'next'});
    await jump(); // regular season
    await jump(); // first game-day windows
    const match = await one(pool, "select * from sets where season_id=$1 and status='voting' order by scheduled_at limit 1",[id]);
    const me = await ok('GET','/v1/me','boss');
    await pool.query(`insert into vote_eligibility (window_id,user_id,shares)
      select id,$1,2 from vote_windows where season_id=$2 and (set_id=$3 or cadence='weekly')`,[me.id,id,match.id]);
    const read = () => ok('GET','/v1/vote-windows','boss');
    const initial = await read();
    const home = initial.find((w:any)=>w.set_id===match.id && w.cpu_team_id===match.home_team_id);
    assert.equal(home.test_clock,true);
    const q = home.questions.find((x:any)=>x.type==='item_frequency');
    assert.ok(q.options.every((o:any)=>!('votes' in o)));
    const path = '/v1/vote-questions/'+q.id+'/ballot';
    await ok('PUT',path,'boss',{optionId:q.options[0].id});
    await pool.query(`update seasons set config=config || jsonb_build_object('votes',
      coalesce(config->'votes','{}') || '{"liveGameDayTallies":true}'::jsonb) where id=$1`,[id]);
    const counts = async () => (await read()).flatMap((w:any)=>w.questions).find((x:any)=>x.id===q.id).options.map((o:any)=>o.votes);
    assert.deepEqual(await counts(),[2,0,0]);
    await ok('PUT',path,'boss',{optionId:q.options[2].id});
    assert.deepEqual(await counts(),[0,0,2]);
    assert.equal((await call('GET','/v1/vote-questions/'+q.id+'/tally',null)).s,403);
    const w = initial.find((x:any)=>x.cadence==='weekly');
    const a = w.trade_roster.find((f:any)=>f.teamId===w.cpu_team_id);
    const b = w.trade_roster.find((f:any)=>f.teamId!==w.cpu_team_id);
    const offer = {give:a.id,get:b.id,toTeamId:b.teamId};
    const route = (team:string) => '/v1/cpu-teams/'+team+'/trade-proposals';
    assert.equal((await call('POST',route(a.teamId),'visitor',offer)).s,403);
    assert.equal((await call('POST',route(a.teamId),'boss',{...offer,get:a.id})).s,400);
    const proposal = await ok('POST',route(a.teamId),'boss',offer);
    assert.equal((await call('POST',route(b.teamId),'boss',{give:b.id,get:a.id,toTeamId:a.teamId})).s,409);
    const ballots = (await read()).flatMap((x:any)=>x.questions).filter((x:any)=>x.type==='cpu_trade_approve');
    assert.equal(ballots.length,2);
    assert.ok(ballots.find((x:any)=>x.id===proposal.approval_b_question_id).prompt.includes(b.name));
    assert.ok(ballots.every((x:any)=>x.options.every((o:any)=>!('votes' in o))));
    await jump();
    const lock = await one(pool,'select item_frequency from set_locked_settings where set_id=$1',[match.id]);
    assert.equal(lock.item_frequency,'high');
    assert.equal((await L.set(match.id)).status,'complete');
    assert.equal((await call('PUT',path,'boss',{optionId:q.options[0].id})).s,409);
    const result = (await ok('GET','/v1/me/votes/history','boss')).find((x:any)=>x.id===q.id);
    assert.equal(result.winner,'High');
    assert.deepEqual(result.tally.map((o:any)=>o.votes),[0,0,2]);
    assert.equal((await one(pool,'select count(*) n from runner_jobs')).n,0);
  } finally { await L.close(); }
});
