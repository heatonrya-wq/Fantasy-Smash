// A real Slippi doubles replay goes through the runner upload endpoint and becomes stat lines, events and points.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

const replay = fileURLToPath(new URL('./fixtures/doubles.slp', import.meta.url));

test('runner uploads a doubles .slp and the set gets real stats', { skip: !existsSync(replay) && 'run scripts/fetch-fixtures.sh first', timeout: 120_000 }, async () => {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const inject = async (method: string, url: string, headers: Record<string, string>, payload?: any) => {
    const r = await app.inject({ method: method as any, url, headers, payload });
    assert.ok(r.statusCode < 300, `${method} ${url} -> ${r.statusCode} ${r.body}`);
    return JSON.parse(r.body);
  };
  try {
    const season = await inject('POST', '/admin/seasons', { 'x-admin-token': 'adm' }, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' });
    await inject('POST', `/admin/seasons/${season.id}/setup`, { 'x-admin-token': 'adm' }, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } });
    const reg = await inject('POST', '/admin/runners', { 'x-admin-token': 'adm' }, { name: 'r', gameId: 'melee', host: 't', runtimeBuild: 'b', gameImageSha256: 'x' });
    const first = await one(db.pool, `select * from sets where season_id = $1 order by scheduled_at limit 1`, [season.id]);
    now = new Date(first.scheduled_at.getTime() - 60_000);
    await inject('POST', '/admin/tick', { 'x-admin-token': 'adm' });
    const job = await inject('POST', '/runner/jobs/claim', { authorization: `Bearer ${reg.token}` });
    assert.equal(job.kind, 'league_set');
    assert.equal(Object.keys(job.ports).length, 4);
    assert.ok(Number.isInteger(job.rngDelayFrames));
    const ports: any[] = Object.values(job.ports);
    assert.deepEqual(ports.map(p => [p.team, p.handicap]), [['home', 5.1875], ['home', 5.1875], ['away', 5], ['away', 5]], 'the home team gets three sixteenths of a step');
    assert.deepEqual(job.items.map((i: any) => i.owner).sort(), ['away', 'away', 'home', 'home'], 'both teams bring their two items');
    const stageId = job.stagePoolByGame['1'][0];
    const r = await app.inject({
      method: 'POST', url: `/runner/jobs/${job.job.id}/games/1/replay`,
      headers: { authorization: `Bearer ${reg.token}`, 'content-type': 'application/octet-stream', 'x-stage-id': stageId },
      payload: readFileSync(replay),
    });
    assert.equal(r.statusCode, 200, r.body);
    const lines = await many(db.pool, `select l.* from game_stat_lines l join match_games g on g.id = l.game_id where g.set_id = $1`, [first.id]);
    assert.equal(lines.length, 4);
    assert.ok(lines.every(l => l.source === 'slp'));
    const events = await many(db.pool, `select e.* from stock_events e join match_games g on g.id = e.game_id where g.set_id = $1`, [first.id]);
    assert.equal(events.length, lines.reduce((a, l) => a + l.stocks_lost, 0));
    assert.ok(events.some(e => e.is_team_kill));
    // The doubles fixture's winning team played on ports 1-2, which this set assigns to the home team.
    const g = await one(db.pool, 'select winner_team_id from match_games where set_id = $1', [first.id]);
    assert.equal(g.winner_team_id, first.home_team_id);
    const recorded = await many(db.pool, 'select p.handicap from game_participants p join match_games m on m.id = p.game_id where m.set_id = $1 order by p.port', [first.id]);
    assert.deepEqual(recorded.map(p => p.handicap), [5.1875, 5.1875, 5, 5]);
    const dup = await app.inject({
      method: 'POST', url: `/runner/jobs/${job.job.id}/games/1/replay`,
      headers: { authorization: `Bearer ${reg.token}`, 'content-type': 'application/octet-stream', 'x-stage-id': stageId }, payload: readFileSync(replay),
    });
    assert.equal(dup.statusCode, 409, 'a game cannot be recorded twice');
  } finally {
    await app.close();
    await db.drop();
  }
});
