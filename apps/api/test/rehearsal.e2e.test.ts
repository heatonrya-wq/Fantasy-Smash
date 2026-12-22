import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { league } from './league.js';
import { mockGame } from '../src/sim/mockGame.js';
import { one } from '../src/db.js';

test('private rehearsal follows the show, never synthesizes a game and cannot claim a real match', async () => {
  const l = await league(), { season, run, ok, call } = l, db = l.db.pool;
  const post = (path:string, data:object={}) => ok('POST','/runner/rehearsal/'+path,null,data,run);
  const seasonId = season.id;
  try {
    assert.deepEqual(await post('list'),[]);
    assert.equal((await call('POST','/runner/rehearsal/start',null,{season:seasonId},run)).s,409);
    await db.query('update seasons set test_now=$1 where id=$2',[l.at(),seasonId]);
    assert.equal((await post('list'))[0].id,seasonId);
    let { ticket } = await post('start',{season:seasonId});
    const step = (skip=true,elapsed=0) => post('step',{ticket,skip,elapsed});
    const screen = () => ok('GET','/v1/rehearsal',null,undefined,{'x-show-ticket':ticket});
    assert.equal((await call('GET','/v1/rehearsal',null)).s,403);
    assert.equal((await call('POST','/admin/seasons/'+seasonId+'/test/jump','boss',{to:'end'})).s,409);
    await post('video',{ticket,videoId:'abcdefghijk',delay:4});
    assert.equal((await ok('GET','/v1/live',null)).video,null);
    assert.equal((await ok('GET','/v1/live?season='+seasonId,'boss')).video.id,'abcdefghijk');
    let cue=await step(false);
    while(cue.seeking) cue=await step(false);
    assert.equal((await screen()).show.screen,'opening');
    const t=Date.parse(cue.now);
    assert.equal(Date.parse((await step(false,3)).now),t+3000);
    await step();
    assert.equal((await screen()).show.screen,'pregame');
    await step();
    assert.ok((await screen()).show.votes.results.length);
    // Votes close 2 minutes before a match, and a game is never handed over before that, however long it takes to launch.
    let job=await post('step',{ticket,skip:false,elapsed:1,lead:300});
    for(let i=0;i<60 && !job.set;i++) job=await post('step',{ticket,skip:false,elapsed:10,lead:300});
    assert.ok(job.startsIn>100 && job.startsIn<=120,`${job.startsIn}`);
    const first=job.set.id;
    await post('stop',{season:seasonId});
    assert.equal((await ok('POST','/runner/jobs/claim',null,{},run)).kind,'idle');
    ticket=(await post('start',{season:seasonId})).ticket;
    job=await step();
    assert.equal(job.set.id,first);
    assert.equal((await ok('POST','/runner/jobs/claim',null,{},run)).kind,'idle');
    assert.equal((await one(db,'select count(*) n from match_games')).n,0);
    for(let n=1;n<=3;n++){
      const path='/runner/jobs/'+job.job.id,stageId=job.stagePoolByGame[n][0];
      await ok('POST',path+'/events',null,{type:'game_started',data:{game:n,stageId}},run);
      const playing=await screen();
      assert.equal(playing.state,'playing');
      assert.equal(playing.video,null);
      assert.equal((await ok('GET','/v1/live',null)).state,'none');
      await ok('POST',path+'/live',null,{game:n,lines:[],events:[]},run);
      assert.equal((await screen()).stats.game,n);
      const side=(name:string)=>Object.values<any>(job.ports).filter(p=>p.team===name).map(p=>({id:p.fighterId,level:p.effectiveLevel}));
      const g=mockGame(side('home'),side('away'),Math.random,{});
      const fixture=new URL('./fixtures/doubles.slp',import.meta.url);
      const replay=n===1 && existsSync(fixture);
      const result=replay
        ? await ok('POST',path+'/games/1/replay',null,readFileSync(fixture),{...run,'content-type':'application/octet-stream','x-stage-id':stageId})
        : await ok('POST',path+'/games/'+n,null,{stageId,durationFrames:3600,endReason:'stocks',lines:g.lines,events:g.events},run);
      const saved=await one(db,'select duration_frames,replay_key from match_games where set_id=$1 and game_number=$2',[first,n]);
      if (replay) assert.ok(saved.replay_key);
      const after=await screen();
      assert.equal(Date.parse(after.test.now)-Date.parse(playing.test.now),Math.round(saved.duration_frames*1000/60));
      if(result.setComplete) { assert.equal(after.show.screen,'postgame'); break; }
      assert.equal(after.show.screen,'break');
      job=n===1 ? {} : await step();
      for(let i=0;i<10 && !job.set;i++) job=await post('step',{ticket,skip:false,elapsed:10,lead:45});  // a game that takes long to launch comes early
      assert.equal(job.set.id,first);
      if(n===1) {
        assert.ok(job.startsIn>30 && job.startsIn<=45);
        const before=await screen();
        assert.equal(before.show.screen,'break');
        await post('wait',{ticket,elapsed:3});
        assert.equal(Date.parse((await screen()).test.now)-Date.parse(before.test.now),3000);
      }
    }
    await step();
    assert.equal((await screen()).show.screen,'pregame');
    await post('stop',{season:seasonId});
    assert.equal((await call('GET','/v1/rehearsal',null,undefined,{'x-show-ticket':ticket})).s,403);
  } finally { await l.close(); }
});
