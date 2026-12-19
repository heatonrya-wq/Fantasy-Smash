// A runner that goes silent loses its set to the queue, and no finished game is lost or counted twice.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { mockGame } from '../src/sim/mockGame.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('a silent runner is replaced without losing a finished game', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const admin = { 'x-admin-token': 'adm' };
  const call = async (url: string, headers: Record<string, string>, payload: any = {}, expected = 200) => {
    const r = await app.inject({ method: 'POST', url, headers, payload });
    if (expected === 200) assert.ok(r.statusCode < 300, `${url} -> ${r.statusCode} ${r.body}`); else assert.equal(r.statusCode, expected, r.body);
    return JSON.parse(r.body);
  };
  const play = (runner: Record<string, string>, job: any, game: number, expected = 200) => {
    const side = (team: string) => Object.values<any>(job.ports).filter(p => p.team === team).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
    const g = mockGame(side('home'), side('away'), Math.random);
    return call(`/runner/jobs/${job.job.id}/games/${game}`, runner, { stageId: job.stagePoolByGame[game][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, expected);
  };
  try {
    const season = await call('/admin/seasons', admin, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' });
    await call(`/admin/seasons/${season.id}/setup`, admin, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } });
    const [a, b] = await Promise.all(['a', 'b'].map(async name => ({ authorization: `Bearer ${(await call('/admin/runners', admin, { name, gameId: 'melee', host: 't', runtimeBuild: 'b', gameImageSha256: 'x' })).token}` })));
    const first = await one(db.pool, 'select * from sets where season_id = $1 order by scheduled_at limit 1', [season.id]);
    now = new Date(first.scheduled_at.getTime() - 60_000);
    await call('/admin/tick', admin);
    const job = await call('/runner/jobs/claim', a!);
    await call(`/runner/jobs/${job.job.id}/events`, a!, { type: 'game_started', data: { game: 1 } });
    await play(a!, job, 1);

    // One minute of silence is fine. The runner that holds the set keeps it.
    now = new Date(now.getTime() + 60_000);
    await call('/admin/tick', admin);
    assert.equal((await call('/runner/jobs/claim', b!)).kind, 'idle');

    // After two minutes the watchdog gives the set to another runner, which carries on at game 2.
    now = new Date(now.getTime() + 90_000);
    await call('/admin/tick', admin);
    assert.equal((await one(db.pool, `select status from runners where name = 'a'`)).status, 'offline');
    const resumed = await call('/runner/jobs/claim', b!);
    assert.deepEqual([resumed.job.id, resumed.set.gamesPlayed], [job.job.id, [1]]);

    // The first runner comes back late. It can't record into a set it no longer holds.
    await play(a!, job, 2, 403);
    let score = resumed.set.score;
    for (let game = 2; Math.max(...score) < 2; game++) score = (await play(b!, resumed, game)).score;
    const games = await many(db.pool, 'select game_number, count(*)::int n from match_games where set_id = $1 group by 1 order by 1', [first.id]);
    assert.ok(games.every((g, i) => g.game_number === i + 1 && g.n === 1));
    assert.equal((await one(db.pool, 'select status from sets where id = $1', [first.id])).status, 'complete');
  } finally {
    await app.close();
    await db.drop();
  }
});
