// Live fantasy points (1.10): shown while a match is played, and never part of a score until the whole match is recorded.

import http from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { rng } from '../src/domain/odds.js';
import { mockGame } from '../src/sim/mockGame.js';
import { league, MINUTE } from './league.js';

test('a fantasy score changes once per match, when it is complete', { timeout: 120_000 }, async () => {
  const L = await league();
  const { ok, call, db, run } = L;
  const rand = rng(11);
  /** Everything one viewer is sent, in order. */
  const watch = async () => {
    const url = await L.listen(), got: Array<{ event: string; data: any }> = [];
    let rest = '', open = false;
    const stream = http.get(`${url}/v1/live/stream`, r => r.setEncoding('utf8').on('data', chunk => {
      open = true;
      const parts = (rest + chunk).split('\n\n');
      rest = parts.pop()!;
      for (const p of parts) if (p.includes('data: ')) got.push({ event: /^event: (.*)$/m.exec(p)?.[1] ?? 'stats', data: JSON.parse(/^data: (.*)$/m.exec(p)![1]!) });
    })).on('error', () => {});
    const until = async (found: () => boolean) => { for (const end = Date.now() + 5000; !found(); await new Promise(r => setTimeout(r, 10))) assert.ok(Date.now() < end, 'nothing arrived'); };
    await until(() => open);
    return { got, until, stop: () => stream.destroy() };
  };
  try {
    const l = await ok('POST', '/v1/leagues', 'boss', { seasonId: L.season.id, name: 'Duo', visibility: 'public', maxTeams: 2, teamName: 'One' });
    await ok('POST', `/v1/leagues/${l.id}/join`, 'kenji', { teamName: 'Two' });
    let draft = await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const owners = await many(db.pool, 'select t.id, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1', [l.id]);
    while (draft.status === 'live') draft = await ok('POST', `/v1/leagues/${l.id}/draft/picks`, owners.find(o => o.id === draft.onTheClock.fantasy_team_id)!.handle, {});

    const first = await one(db.pool, `select * from sets where season_id = $1 order by scheduled_at limit 1`, [L.season.id]);
    await L.tickAt(first.scheduled_at.getTime() - MINUTE);
    const job = await ok('POST', '/runner/jobs/claim', null, {}, run);
    const ports = Object.entries<any>(job.ports);
    const matchup = async () => (await ok('GET', `/v1/leagues/${l.id}/matchups?week=1`, null))[0];
    const scores = async () => { const m = await matchup(); return [m.home_points, m.away_points]; };
    const before = await matchup();
    for (const side of ['home', 'away']) assert.deepEqual(before[`${side}_starters`].map((f: any) => f.id).sort(),
      (await ok('GET', `/v1/fantasy-teams/${before[`${side}_team_id`]}`, null)).roster.filter((r: any) => r.starter).map((r: any) => r.fighter_id).sort());
    assert.ok(before.home_starters.every((f: any) => f.name));

    const game = () => {
      const side = (t: string) => ports.map(([, p]) => p).filter(p => p.team === t).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
      return mockGame(side('home'), side('away'), rand, {});
    };
    const send = (n: number, g: any, done = true) => ok('POST', `/runner/jobs/${job.job.id}/live`, null,
      { game: n, done, events: [], lines: ports.map(([port, p], i) => ({ playerIndex: i, port: +port, ...g.lines.find((x: any) => x.fighterId === p.fighterId), stocks: 1, percent: 0 })) }, run);
    const record = (n: number, g: any, expected = 200) => call('POST', `/runner/jobs/${job.job.id}/games/${n}`, null, { stageId: job.stagePoolByGame[n][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, run)
      .then(r => { if (expected === 200) assert.ok(r.s < 300, JSON.stringify(r.b)); else assert.ok(r.s >= 400, 'should be refused'); return r.b; });
    const live = async () => (await ok('GET', '/v1/live', null)).stats;

    let viewer = await watch();
    const dropped = game(); // this one is cut off and played again
    await send(1, dropped);
    await viewer.until(() => viewer.got.length === 1);
    assert.deepEqual([viewer.got[0]!.data.week, viewer.got[0]!.data.over], [1, false]);
    assert.deepEqual(await scores(), [0, 0]);

    let last: any, n = 1, complete = false;
    for (; !complete; n++) {
      const g = game();
      await send(n, g);
      last = await live();
      assert.deepEqual(await scores(), [0, 0], 'live points are never in the score');
      complete = (await record(n, g)).setComplete;
      if (!complete) assert.deepEqual(await scores(), [0, 0], 'nor is a finished game, until the match ends');
      if (n === 1) { // the server restarts, and the viewer's connection with it
        viewer.stop();
        await L.restart();
        viewer = await watch();
        await record(1, g, 400); // the runner sends game 1 again because it never heard back
        assert.deepEqual(await scores(), [0, 0]);
      }
    }
    // What was shown at the end is exactly what is recorded, apart from the bonus for winning the match.
    const official = await many(db.pool, 'select * from fighter_set_points where set_id = $1', [first.id]);
    assert.equal(official.length, 4);
    for (const o of official) assert.equal(last.fighters.find((f: any) => f.id === o.fighter_id).matchPoints, o.avg_game_points);

    await viewer.until(() => viewer.got.some(g => g.event === 'result'));
    assert.deepEqual(viewer.got.slice(-2).map(g => [g.event, g.data.over]), [['stats', true], ['result', undefined]]);
    assert.equal(viewer.got.filter(g => g.event === 'result').length, 1);
    const total = (m: any, side: string) => Math.round(official.filter(o => m[`${side}_starters`].some((f: any) => f.id === o.fighter_id)).reduce((a, o) => a + o.total, 0) * 100) / 100;
    const after = await matchup();
    assert.deepEqual([after.home_points, after.away_points], [total(after, 'home'), total(after, 'away')]);
    assert.ok(after.home_points || after.away_points, 'someone here started one of these fighters');

    // Sent late, after the result: still over, and the score stays.
    await send(n - 1, game());
    assert.equal(viewer.got.at(-1)!.event === 'stats' ? viewer.got.at(-1)!.data.over : true, true);
    assert.equal((await live()).over, true);
    assert.deepEqual(await scores(), [after.home_points, after.away_points]);
    await record(n - 1, game(), 400);
    assert.deepEqual(await scores(), [after.home_points, after.away_points]);
    viewer.stop();

    // Practice has no week, so no page shows it as live points.
    const practice = await ok('POST', '/runner/practice', null, { homeTeamId: first.home_team_id, awayTeamId: first.away_team_id }, run);
    await ok('POST', `/runner/jobs/${practice.job.id}/live`, null, { game: 1, done: false, events: [], lines: [] }, run);
    assert.equal((await live()).week, null);
    assert.equal((await live()).over, false);
  } finally {
    await L.close();
  }
});
