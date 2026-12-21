// The scoreboard follows the runner, and practice matches never count.

import http from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one, snapshot } from '../src/db.js';
import { mockGame } from '../src/sim/mockGame.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('the scoreboard follows a match, and practice matches never count', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const admin = { 'x-admin-token': 'adm' };
  const call = async (url: string, headers: Record<string, string>, payload: any = {}, expected = 200) => {
    const r = await app.inject({ method: 'POST', url, headers, payload });
    if (expected === 200) assert.ok(r.statusCode < 300, `${url} -> ${r.statusCode} ${r.body}`); else assert.equal(r.statusCode, expected, r.body);
    return JSON.parse(r.body);
  };
  const live = async () => JSON.parse((await app.inject({ method: 'GET', url: '/v1/live' })).body);
  const start = (runner: any, job: any, game: number) => call(`/runner/jobs/${job.job.id}/events`, runner, { type: 'game_started', data: { game, stageId: job.stagePoolByGame[game][0] } });
  const play = async (runner: any, job: any, game: number) => {
    const side = (team: string) => Object.values<any>(job.ports).filter(p => p.team === team).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
    const g = mockGame(side('home'), side('away'), Math.random);
    return call(`/runner/jobs/${job.job.id}/games/${game}`, runner, { stageId: job.stagePoolByGame[game][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events });
  };
  const finish = async (runner: any, job: any) => { for (let game = 1; ; game++) { await start(runner, job, game); if ((await play(runner, job, game)).setComplete) return game; } };
  try {
    assert.equal((await live()).state, 'none');
    const season = await call('/admin/seasons', admin, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' });
    await call(`/admin/seasons/${season.id}/setup`, admin, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } });
    const [a, b] = await Promise.all(['a', 'b'].map(async name => ({ authorization: `Bearer ${(await call('/admin/runners', admin, { name, gameId: 'melee', host: 't', runtimeBuild: 'b', gameImageSha256: 'x' })).token}` })));
    const first = await one(db.pool, 'select * from sets where season_id = $1 order by scheduled_at limit 1', [season.id]);
    let seen = await live();
    assert.deepEqual([seen.state, seen.onNow, seen.set.id, seen.home.fighters.length], ['next', false, first.id, 2]);

    // Practice, before the season starts.
    const teams = await many(db.pool, 'select id from cpu_teams where season_id = $1 order by name limit 2', [season.id]);
    const pair = { homeTeamId: teams[0].id, awayTeamId: teams[1].id };
    await call('/runner/practice', {}, pair, 401);
    await call('/runner/practice', a!, { ...pair, awayTeamId: pair.homeTeamId }, 400);
    await call('/runner/practice', a!, { ...pair, awayTeamId: 'nonsense' }, 400);
    const practice = await call('/runner/practice', a!, pair);
    await call('/runner/practice', b!, pair, 409);
    seen = await live();
    assert.deepEqual([seen.state, seen.onNow, seen.set.id], ['next', true, practice.set.id]);
    await start(a, practice, 1);
    seen = await live();
    const stage = await one(db.pool, 'select name from stages where id = $1', [practice.stagePoolByGame[1][0]]);
    assert.deepEqual([seen.state, seen.set.kind, seen.game.number, seen.game.stage], ['playing', 'exhibition', 1, stage.name]);
    assert.ok(seen.home.items.length && seen.away.items.length);

    // Points while game 1 is being played.
    const idOf = (port: number) => practice.ports[port].fighterId as string;
    const line = (port: number, changes: object = {}) => ({ playerIndex: port - 1, port, kos: 0, ko_assists: 0, stocks_lost: 0, sds: 0, team_kills: 0, stocks_remaining: 0, damage_dealt: 0,
      damage_to_partner: 0, spike_kos: 0, item_kos: 0, last_standing: false, game_win: false, shutout: false, comeback: false, stocks: 4, percent: 0, ...changes });
    const ko = (changes: object) => ({ victim: 2, stockNumber: 1, frame: 900, percent: 80, blastZone: 'bottom', screenKo: false, assists: [], killer: 0, sd: false, teamKill: false, spike: false, killMove: null, itemKo: false, ...changes });
    const state = { game: 1, done: false, lines: [line(1, { kos: 1, spike_kos: 1, damage_dealt: 150 }), line(2, { ko_assists: 1 }), line(3, { stocks_lost: 1, stocks: 3, percent: 12.4 }), line(4, { stocks_lost: 1, sds: 1, stocks: 3 })],
      events: [ko({ spike: true, assists: [1] }), ko({ victim: 3, killer: null, sd: true, blastZone: 'star', screenKo: true })] };
    const url = `/runner/jobs/${practice.job.id}/live`;
    await app.listen({ port: 0, host: '127.0.0.1' });
    let text = '';
    const stream = http.get(`http://127.0.0.1:${(app.server.address() as any).port}/v1/live/stream`, r => r.setEncoding('utf8').on('data', chunk => { text += chunk; }));
    while (!text) await new Promise(done => setTimeout(done, 20));
    await call(url, b!, state, 403);
    await call(url, a!, { ...state, lines: [{ ...state.lines[0], kos: 'x' }] }, 400);
    await call(url, a!, state);
    while (!/data: .*\n/.test(text)) await new Promise(done => setTimeout(done, 20));
    const told = JSON.parse(text.slice(text.indexOf('data: ') + 6).split('\n')[0]!);
    assert.deepEqual(told.fighters.map((f: any) => [f.id, f.points, f.stocks, f.percent]), [[idOf(1), 4.5, 4, 0], [idOf(2), 1, 4, 0], [idOf(3), -1, 3, 12], [idOf(4), -3, 3, 0]]);
    assert.deepEqual(told.knockouts.map((k: any) => [k.style, k.victimId, k.killerId, k.gains.map((g: any) => [g.fighterId, g.points])]), [
      ['bottom', idOf(3), idOf(1), [[idOf(1), 3], [idOf(2), 1], [idOf(3), -1]]], ['screen', idOf(4), null, [[idOf(4), -3]]]]);
    assert.deepEqual({ ...(await live()).stats, delay: 0 }, told); // no video, so nothing waits
    stream.destroy();
    assert.equal((await one(db.pool, 'select count(*)::int n from game_stat_lines')).n, 0); // only shown, never recorded

    const after = await play(a, practice, 1);
    seen = await live();
    assert.deepEqual([seen.state, seen.game.number, seen.home.games, seen.away.games], ['between', 2, ...after.score]); // game 1's announcement is out of date
    for (let game = 2; ; game++) { await start(a, practice, game); if ((await play(a, practice, game)).setComplete) break; }
    seen = await live();
    assert.deepEqual([seen.state, seen.onNow], ['final', false]);
    assert.equal(seen[seen.winner].games, 2);
    assert.ok([...seen.home.fighters, ...seen.away.fighters].every((f: any) => typeof f.points === 'number'));
    assert.equal((await one(db.pool, 'select count(*)::int n from fighter_set_points')).n, 0);
    now = new Date(now.getTime() + 200_000);
    assert.equal((await live()).state, 'next');

    // Connecting the PC again cuts off its old token. Only admins can.
    await call('/admin/runners/connection', { 'x-user-handle': 'kenji' }, {}, 403);
    const [old, fresh] = [await call('/admin/runners/connection', admin), await call('/admin/runners/connection', admin)].map(r => ({ authorization: `Bearer ${r.token}` }));
    await call('/runner/heartbeat', old!, {}, 401);
    await call('/runner/heartbeat', fresh!);

    // What admins see: whether the PC is there, what it plays, and problems it reported.
    const view = async (headers = admin as Record<string, string>) => { const r = await app.inject({ method: 'GET', url: '/admin/runners/connection', headers }); return { code: r.statusCode, ...JSON.parse(r.body) }; };
    assert.equal((await view({ 'x-user-handle': 'kenji' })).code, 403);
    assert.deepEqual([(await view()).status, (await view()).playing, (await view()).problems], ['online', null, []]);
    const shown = await call('/runner/practice', fresh!, pair);
    assert.deepEqual([(await view()).playing.set_id, (await view()).playing.kind], [shown.set.id, 'exhibition']);
    await call(`/runner/jobs/${shown.job.id}/events`, fresh!, { type: 'game_failed', data: { game: 1, error: 'Dolphin exited' } });
    assert.deepEqual((await view()).problems.map((p: any) => [p.type, p.game, p.error]), [['game_failed', 1, 'Dolphin exited']]);
    await call('/runner/practice/drop', fresh!);
    now = new Date(now.getTime() + 150_000);
    assert.equal((await view()).status, 'offline');

    // One that is stopped early is void, and the runner is free again.
    const dropped = await call('/runner/practice', a!, pair);
    assert.equal((await call('/runner/practice/drop', a!)).dropped, 1);
    // The practice list keeps the finished match, newest first, without the dropped ones.
    const listed = JSON.parse((await app.inject({ method: 'GET', url: `/v1/seasons/${season.id}/practice` })).body);
    assert.deepEqual(listed.map((s: any) => [s.id, s.kind, s.status]), [[practice.set.id, 'exhibition', 'complete']]);
    assert.equal((await one(db.pool, 'select status from sets where id = $1', [dropped.set.id])).status, 'void');
    assert.equal((await call('/runner/jobs/claim', a!)).kind, 'idle');

    // A league match does count. Dropping practice doesn't touch it.
    now = new Date(first.scheduled_at.getTime() - 60_000);
    await call('/admin/tick', admin);
    // Once an admin pairs a PC, the scheduled queue requires its explicit session.
    assert.equal((await call('/runner/jobs/claim', a!)).kind, 'idle');
    const session = 'afa943aa-3531-47fd-b25a-35cedecf1042';
    const active = {...fresh!, 'x-match-session':session};
    assert.equal((await call('/runner/lease',active,{session})).role,'active');
    const job = await call('/runner/jobs/claim', active);
    assert.deepEqual([job.set.id, job.set.scheduledAt], [first.id, first.scheduled_at.toISOString()]);
    assert.equal((await call('/runner/practice/drop', active)).dropped, 0);
    await finish(active, job);
    assert.equal((await one(db.pool, 'select count(*)::int n from fighter_set_points')).n, 4);
    const standings = JSON.parse((await app.inject({ method: 'GET', url: `/v1/seasons/${season.id}/standings` })).body);
    assert.equal(standings.reduce((n: number, t: any) => n + t.wins, 0), 1);
  } finally {
    await app.close();
    await db.drop();
  }
});

test('the scoreboard reads one moment of the database, so a result saved meanwhile is all or nothing', { timeout: 60_000 }, async () => {
  const db = await freshDb();
  try {
    await db.pool.query('create table moment (n int)');
    const seen = await snapshot(db.pool, async c => {
      const before = (await one(c, 'select count(*)::int n from moment')).n;
      await db.pool.query('insert into moment values (1)'); // saved by someone else part-way through
      return [before, (await one(c, 'select count(*)::int n from moment')).n];
    });
    assert.deepEqual(seen, [0, 0]);
    assert.equal((await one(db.pool, 'select count(*)::int n from moment')).n, 1);
  } finally {
    await db.drop();
  }
});
