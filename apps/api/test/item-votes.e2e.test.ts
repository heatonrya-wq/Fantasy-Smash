import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one, tx } from '../src/db.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { applyWeekly, closeWindow, openWeeklyWindows } from '../src/services/votes.js';
import { computeStandings } from '../src/services/matches.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('shareholders exchange items in weekly windows and preserve history', async () => {
  const db = await freshDb(), pool = db.pool;
  let now = new Date();
  const app = buildApp({ pool, devAuth: true, now: () => now, adminToken: 'adm' });
  try {
    const s = await createSeason(pool, { gameId: 'melee', number: 1, name: 'Items', startsOn: '2026-11-18' });
    await setupSeason(pool, s.id, scheduleFile(), TEAM_SPECS, { seed: 7 });
    const week = await one(pool, 'select * from season_weeks where season_id=$1 and week_number=1', [s.id]);
    now = new Date(+week.starts_at + 3600000); // Custom weekly opening time
    const ws = await openWeeklyWindows(pool, s.id, 1, now, week.ends_at);
    const game = await one(pool, 'select * from sets where week_id=$1 limit 1', [week.id]);
    await pool.query("update sets set status='complete',home_games_won=2,away_games_won=0 where id=$1", [game.id]);
    const [a,b,c,d] = (await computeStandings(pool,s.id,1)).map(r => r.id);
    assert.equal(a,game.home_team_id);
    const path = (team: string) => '/v1/cpu-teams/' + team + '/item-votes';
    async function request(url: string, handle = 'alice', payload?: object, status = 200, method: 'GET'|'POST'|'PUT' = payload ? 'POST' : 'GET') {
      const res = await app.inject({ method, url, headers: { 'x-user-handle': handle }, payload });
      assert.equal(res.statusCode, status, res.body);
      return res.json();
    }
    for (const [handle, team, weight] of [['alice',a,3],['bob',b,1],['carol',c,1],['drew',d,1],['eve',a,1],['fred',d,1]] as const) {
      const u = await one(pool, 'insert into users(auth_subject,handle,display_name,email_verified) values($1,$1,$1,true) returning id',[handle]);
      await pool.query('insert into vote_eligibility values($1,$2,$3)',[ws.find(w => w.cpu_team_id === team).id,u.id,weight]);
    }
    // An admin can give a team a different number of items. One for one exchanges still work, and the number stays.
    const spare = (await request(path(a))).items.filter((i: any) => !i.owner).at(-1);
    await pool.query('insert into item_ownerships (season_id,item_id,cpu_team_id,from_week) values ($1,$2,$3,1)', [s.id, spare.id, b]);
    const { items } = await request(path(a));
    const ids = (team: string|null) => items.filter((i: any) => i.owner === team).map((i: any) => i.id);
    const [x,y] = ids(a), [z,w] = ids(b), [free] = ids(null);
    assert.ok(free);
    const vote = async (team: string, who: string, question: string, yes = true) => {
      const q = (await request(path(team),who)).questions.find((v: any) => v.id === question);
      return request('/v1/vote-questions/'+q.id+'/ballot',who,{ optionId:q.options[Number(yes)].id },200,'PUT');
    };
    await request(path(a),'bob',{give:x,get:z},403);
    await request(path(a),'alice',{give:x,get:y},400);
    await request(path(a),'alice',{give:z,get:x},400);
    const trade = await request(path(a),'alice',{give:x,get:z});
    await request(path(b),'bob',{give:z,get:x},409);
    const reply = (await request(path(b),'bob')).questions[0];
    await vote(a,'eve',trade.questionId,false);
    assert.equal((await vote(a,'alice',trade.questionId)).weight,3);
    await vote(b,'bob',reply.id);
    await request('/v1/vote-questions/'+reply.id+'/tally','bob',undefined,403);
    const windows = await request('/v1/vote-windows');
    assert.ok(windows.flatMap((v:any)=>v.questions).find((q:any)=>q.id===trade.questionId).options.every((o:any)=>!('votes' in o)));
    for (const [team,who,give] of [[a,'alice',y],[b,'bob',w]]) {
      const claim = await request(path(team),who,{give,get:free});
      await vote(team,who,claim.questionId);
    }
    const denied = await request(path(c),'carol',{give:ids(c)[0],get:ids(d)[0]});
    await vote(c,'carol',denied.questionId); // no second approval
    const stale = await request(path(c),'carol',{give:ids(c)[1],get:ids(null)[1]});
    await vote(c,'carol',stale.questionId);
    await pool.query('update item_ownerships set id=gen_random_uuid() where item_id=$1',[ids(c)[1]]);
    const tie = await request(path(d),'drew',{give:ids(d)[1],get:ids(null)[1]});
    await vote(d,'drew',tie.questionId);
    await vote(d,'fred',tie.questionId,false);
    const conflict = await request(path(a),'alice',{give:x,get:ids(null)[1]});
    await vote(a,'alice',conflict.questionId);
    now = week.ends_at;
    await request(path(a),'alice',{give:x,get:free},409);
    for (const win of ws) await closeWindow(pool,win.id,()=>0.999); // the tie goes to Reject
    await tx(pool,client=>applyWeekly(client,s.id,1));
    const roster = async (week: number) => many(pool,`select item_id, cpu_team_id from item_ownerships
      where season_id=$1 and from_week <= $2 and (to_week is null or to_week >= $2)`,[s.id,week]);
    const before = await roster(1), after = await roster(2);
    const owner = (id:string) => after.find(row=>row.item_id===id)?.cpu_team_id;
    assert.equal(before.find(i=>i.item_id===x).cpu_team_id,a);
    assert.equal(owner(x),b);
    assert.equal(owner(z),a);
    assert.equal(owner(free),b);
    assert.equal(owner(w),undefined);
    assert.equal(owner(y),a);
    assert.equal(owner(ids(c)[0]),c);
    assert.equal(owner(ids(c)[1]),c);
    assert.equal(owner(ids(d)[1]),d);
    assert.equal(owner(ids(null)[1]),undefined);
    assert.equal(after.length,27);
    for (const win of ws) assert.equal(after.filter(i=>i.cpu_team_id===win.cpu_team_id).length,win.cpu_team_id===b?3:2);
    assert.deepEqual((await request(path(c),'carol')).history.map((h:any)=>h.outcome).sort(),['rejected','roster changed']);
  } finally {
    await app.close();
    await db.drop();
  }
});
