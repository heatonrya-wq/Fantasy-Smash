// A large test season in small: ten leagues whose owners use the real API, from draft to champion.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mockGame } from '../src/sim/mockGame.js';
import { one } from '../src/db.js';
import { audit, overHttp, runSeason } from '../src/sim/bigSeason.js';
import { league } from './league.js';

test('ten leagues play a whole season over HTTP, and the report finds a score that is wrong', { timeout: 600_000 }, async () => {
  const L = await league(), { db: { pool }, edit } = L;
  try {
    const base = await L.listen(), { id } = await edit('POST', '/seasons/new', { name: 'Big', fromSeason: L.season.id, test: true, regularWeeks: 4 });
    await pool.query('insert into test_runs (season_id, plan) values ($1, $2)', [id, { leagues: 10, seed: 7 }]);
    const r: any = await runSeason(pool, overHttp(base), id, m => console.log(new Date().toISOString().slice(14, 19), m), 50);
    console.log(JSON.stringify({ requests: r.requests, seconds: r.seconds, owners: r.owners, matches: r.matches, ballots: r.ballots, trades: r.trades, slowest: r.routes.slice(0, 5), work: r.work.slice(0, 5) }));
    assert.deepEqual([r.errors, r.problems, r.error], [[], [], undefined]);
    assert.ok(r.passed && r.leagues === 10 && r.ballots > 0 && r.trades > 0);
    assert.equal((await one(pool, 'select phase from seasons where id = $1', [id])).phase, 'complete');
    assert.equal((await one(pool, 'select status from test_runs where season_id = $1', [id])).status, 'complete');
    assert.equal((await one(pool, 'select phase from seasons where id = $1', [L.season.id])).phase, 'drafting', 'the other season is untouched');

    // The check has to notice a wrong score, or passing means nothing.
    await pool.query('update fantasy_matchups set home_points = home_points + 1 where id = (select m.id from fantasy_matchups m join leagues l on l.id = m.league_id where l.season_id = $1 limit 1)', [id]);
    assert.equal((await audit(pool, id)).length, 1);
  } finally { await L.close(); }
});

test('an admin starts a run, the match PC plays the chosen match with Games only, and the run goes on by itself', { timeout: 600_000 }, async () => {
  const started: string[] = [], L = await league(id => started.push(id)), { db: { pool }, edit, refuse, ok, run } = L;
  const until = async <T>(what: string, look: () => Promise<T | false | null | undefined>) => { for (let i = 0; i < 1200; i++) { const r = await look(); if (r) return r; await new Promise(x => setTimeout(x, 100)); } throw new Error(`Never came: ${what}`); };
  try {
    const base = await L.listen();
    await refuse('POST', '/test-runs', { leagues: 5000, fromSeason: L.season.id }, 'bad_run_size');
    await refuse('POST', '/test-runs', { leagues: 2, moments: ['tea'], fromSeason: L.season.id }, 'bad_real_match');
    assert.equal((await L.call('POST', '/admin/test-runs', 'someone', { leagues: 2 })).s, 403);
    const { id } = await edit('POST', '/test-runs', { leagues: 2, weeks: 2, moments: ['opening'], fromSeason: L.season.id }), look = async () => (await edit('GET', `/seasons/${id}/run`)).run;
    await refuse('POST', `/seasons/${id}/run/pause`, {}, 'run_not_on');
    await edit('POST', `/seasons/${id}/run/start`);
    await edit('POST', `/seasons/${id}/run/start`); // pressing it twice starts one
    assert.deepEqual(started, [id]);
    await refuse('POST', `/seasons/${id}/test/jump`, { to: 'next' }, 'run_is_on');

    const done = runSeason(pool, overHttp(base), id, () => {}, 50);
    const at = await until('the real match', async () => { const v = await look(); return v.status === 'waiting' && v; });
    assert.equal((await one(pool, 'select count(*)::int n from match_games g join sets s on s.id = g.set_id where s.season_id = $1', [id])).n, 0, 'no result is made up for a real match');
    const post = (path: string, data: object = {}) => ok('POST', `/runner/rehearsal/${path}`, null, data, run), { ticket } = await post('start', { season: id });
    let mine = '';
    for (let over = false; !over;) {
      const job = await until('the job', async () => { const j = await post('step', { ticket, skip: true, elapsed: 0 }); return j.job && j; });
      mine = job.set.id;
      const n = job.set.gamesPlayed.length + 1, side = (t: string) => Object.values<any>(job.ports).filter(p => p.team === t).map(p => ({ id: p.fighterId, level: p.effectiveLevel })), g = mockGame(side('home'), side('away'), Math.random, {});
      await ok('POST', `/runner/jobs/${job.job.id}/events`, null, { type: 'game_started', data: { game: n } }, run);
      over = (await ok('POST', `/runner/jobs/${job.job.id}/games/${n}`, null, { stageId: job.stagePoolByGame[n][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, run)).setComplete;
    }
    assert.equal(mine, at.waitingFor);

    const r: any = await done;
    assert.deepEqual([r.errors, r.problems, r.error, r.passed], [[], [], undefined, true]);
    assert.equal((await post('step', { ticket, skip: true, elapsed: 0 })).finished, true, 'the match PC hears that the season is over');
    await refuse('POST', `/seasons/${id}/run/start`, {}, 'season_over');
  } finally { await L.close(); }
});
