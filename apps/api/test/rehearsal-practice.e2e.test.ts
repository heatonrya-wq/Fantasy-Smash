import test from 'node:test';
import assert from 'node:assert/strict';
import { league } from './league.js';
import { one } from '../src/db.js';

test('a practice match that was cut off never makes a rehearsal wait, and a real match does', async () => {
  const l = await league(), { ok, call, run, season } = l, db = l.db.pool;
  try {
    const { id: test } = await one(db, `insert into seasons select (jsonb_populate_record(s, jsonb_build_object('id', gen_random_uuid(), 'number', 99, 'name', 'Test', 'test_now', now()))).* from seasons s where id=$1 returning id`, [season.id]);
    const set = await one(db, 'select id, home_team_id, away_team_id from sets where season_id=$1 and home_team_id is not null order by scheduled_at limit 1', [season.id]);
    const practice = await ok('POST', '/runner/practice', null, { homeTeamId: set.home_team_id, awayTeamId: set.away_team_id }, run);
    const start = () => call('POST', '/runner/rehearsal/start', null, { season: test }, run);
    const job = () => one(db, 'select j.status job, s.status from runner_jobs j join sets s on s.id=j.set_id where j.id=$1', [practice.job.id]);

    await db.query(`insert into runner_jobs (kind,set_id,status) values ('league_set',$1,'queued')`, [set.id]);
    assert.deepEqual([(await start()).b.error, (await job()).job], ['real_match_pending', 'claimed']); // refused: nothing was touched
    await db.query(`delete from runner_jobs where kind='league_set'`);
    assert.equal((await start()).s, 200);
    assert.deepEqual(await job(), { job: 'cancelled', status: 'void' });
  } finally { await l.close(); }
});
