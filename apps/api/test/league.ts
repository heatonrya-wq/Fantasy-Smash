// A season in a fresh database, with an admin and a runner, for the admin tests.

import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { one } from '../src/db.js';
import { rng } from '../src/domain/odds.js';
import { mockGame } from '../src/sim/mockGame.js';
import { freshDb, scheduleFile, TEAM_SPECS, withSynergy } from './helpers.js';

export const MINUTE = 60_000;

export async function league(launchRun?: (seasonId: string) => void) {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const open = () => buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm', launchRun });
  let app = open();
  const call = async (method: string, url: string, as: string | null, payload?: any, headers: Record<string, string> = {}): Promise<{ s: number; b: any }> => {
    const r = await app.inject({ method: method as any, url, headers: { ...(as ? { 'x-user-handle': as } : {}), ...headers }, payload });
    return { s: r.statusCode, b: r.body ? JSON.parse(r.body) : null };
  };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); assert.ok(r.s < 300, `${a[0]} ${a[1]} -> ${r.s} ${JSON.stringify(r.b)}`); return r.b; };
  const token = { 'x-admin-token': 'adm' };
  const season = await ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' }, token);
  await ok('POST', `/admin/seasons/${season.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } }, token);
  await withSynergy(db.pool, season.id);
  await ok('GET', '/v1/me', 'boss');
  await ok('POST', '/admin/users/boss/admin', null, {}, token);
  const runner = await ok('POST', '/admin/runners', null, { name: 'r', gameId: 'melee', host: 'h', runtimeBuild: 'b', gameImageSha256: 's' }, token);
  const run = { authorization: `Bearer ${runner.token}` };
  const rand = rng(5);
  const edit = (method: string, url: string, b?: any) => ok(method, `/admin${url}`, 'boss', b);
  const refuse = async (method: string, url: string, b: any, code: string) => assert.equal((await call(method, `/admin${url}`, 'boss', b)).b.error, code, `${method} ${url} ${JSON.stringify(b)}`);
  /** Joins a league as someone does on the site. In a manager season an admin lets them in. Returns their team. */
  const join = async (leagueId: string, who: string, input: { teamName: string; inviteCode?: string }) => {
    const r = await ok('POST', `/v1/leagues/${leagueId}/join`, who, input);
    if (!r.waiting) return r;
    const { asks } = await edit('GET', `/leagues/${leagueId}`);
    await edit('POST', `/league-asks/${asks.find((a: any) => a.handle === who).id}`, { letIn: true });
    return one(db.pool, 'select t.* from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 and u.handle = $2', [leagueId, who]);
  };
  const view = () => edit('GET', `/seasons/${season.id}/editor`);
  const lastChange = async () => (await edit('GET', `/seasons/${season.id}/changes`))[0];
  const tickAt = async (t: number | Date) => { now = new Date(t); await ok('POST', '/admin/tick', null, {}, token); };
  const set = (id: string) => one(db.pool, 'select * from sets where id = $1', [id]);
  const lockAt = async (id: string) => tickAt((await set(id)).scheduled_at.getTime() - MINUTE);
  /** Plays games of the runner's current job until the set ends, or only `games` of them. */
  const play = async (games = 9) => {
    const job = await ok('POST', '/runner/jobs/claim', null, {}, run);
    if (job.kind === 'idle') return job;
    const side = (t: string) => Object.values<any>(job.ports).filter(p => p.team === t).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
    for (let n = job.set.gamesPlayed.length + 1, done = false; games-- > 0 && !done; n++) {
      await ok('POST', `/runner/jobs/${job.job.id}/events`, null, { type: 'game_started' }, run);
      const g = mockGame(side('home'), side('away'), rand, {});
      done = (await ok('POST', `/runner/jobs/${job.job.id}/games/${n}`, null, { stageId: job.stagePoolByGame[n][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, run)).setComplete;
    }
    return job;
  };
  return { db, season, call, ok, join, edit, refuse, view, lastChange, tickAt, lockAt, play, set, run, token, setNow: (d: Date) => { now = d; }, at: () => now,
    restart: async () => { await app.close(); app = open(); }, listen: (port = 0) => app.listen({ port, host: '127.0.0.1' }), close: async () => { await app.close(); await db.drop(); } };
}
