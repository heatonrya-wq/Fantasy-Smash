// B.8: commissioner settings, leaving and removing teams before the draft.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { leagueDefaults } from '../src/domain/leagueRules.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('the commissioner runs the league until the draft starts', { timeout: 60_000 }, async () => {
  const db = await freshDb();
  const app = buildApp({ pool: db.pool, now: () => new Date('2026-11-10T12:00:00Z'), devAuth: true, adminToken: 'adm' });
  const call = async (method: string, url: string, as: string | null, payload?: any, headers: Record<string, string> = {}): Promise<{ s: number; b: any }> => {
    const r = await app.inject({ method: method as any, url, headers: { ...(as ? { 'x-user-handle': as } : {}), ...headers }, payload });
    return { s: r.statusCode, b: JSON.parse(r.body) };
  };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); assert.ok(r.s < 300, `${a[0]} ${a[1]} -> ${r.s} ${JSON.stringify(r.b)}`); return r.b; };
  try {
    const admin = { 'x-admin-token': 'adm' };
    const season = await ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' }, admin);
    await ok('POST', `/admin/seasons/${season.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } }, admin);
    const draft = { seasonId: season.id, name: 'X', visibility: 'public', maxTeams: 4, teamName: 'T' };
    for (const [change, error] of [[{ name: ' ' }, 'bad_name'], [{ name: 'x'.repeat(41) }, 'bad_name'], [{ visibility: 'open' }, 'bad_visibility'], [{ teamName: undefined }, 'bad_team_name']] as const) {
      assert.equal((await call('POST', '/v1/leagues', 'boss', { ...draft, ...change })).b.error, error);
    }
    assert.equal((await one(db.pool, 'select count(*)::int n from leagues')).n, 0, 'a refused league leaves nothing behind');
    const { id } = await ok('POST', '/v1/leagues', 'boss', { seasonId: season.id, name: 'Old', visibility: 'public', maxTeams: 12, teamName: 'Boss' });
    const url = `/v1/leagues/${id}`;
    const join = (as: string) => call('POST', `${url}/join`, as, { teamName: as });
    const team = new Map<string, string>();
    for (const u of ['a', 'b', 'c']) team.set(u, (await join(u)).b.id);
    const row = () => one(db.pool, 'select * from leagues where id = $1', [id]);

    // Only the commissioner, and only valid values. A refused change leaves everything as it was.
    const before = await row();
    for (const as of ['a', 'stranger']) assert.equal((await call('PATCH', url, as, { name: 'Mine' })).b.error, 'commissioner_only');
    assert.equal((await call('PATCH', url, null, { name: 'Mine' })).s, 401);
    for (const [change, error] of [[{ name: ' ' }, 'bad_name'], [{ visibility: 'secret' }, 'bad_visibility'], [{ maxTeams: 13 }, 'bad_league_size'], [{ maxTeams: 4.5 }, 'bad_league_size'],
      [{ maxTeams: 3 }, 'too_many_teams'], [{ draftAt: '2026-12-25T00:00:00Z' }, 'bad_draft_time'], [{ draftAt: 'soon' }, 'bad_draft_time'], [{ name: 'New', rosterSize: 9 }, 'unknown_setting']] as const) {
      assert.equal((await call('PATCH', url, 'boss', change)).b.error, error);
    }
    assert.deepEqual(await row(), before);

    // Changes apply, untouched settings stay, and the rules follow the size.
    await ok('PATCH', url, 'boss', { name: 'New', draftAt: '2026-11-15T00:00:00Z' });
    await ok('PATCH', url, 'boss', { maxTeams: 4, visibility: 'private' });
    const l = await row(), d = leagueDefaults(4);
    assert.deepEqual([l.name, l.visibility, l.max_teams, l.draft_at.toISOString()], ['New', 'private', 4, '2026-11-15T00:00:00.000Z']);
    assert.deepEqual([l.roster_size, l.starters, l.playoff_teams, l.trade_veto, l.regular_weeks], [d.rosterSize, d.starters, d.playoffTeams, d.tradeVeto, d.regularWeeks]);
    assert.equal((await call('GET', url, 'stranger')).s, 403);
    await ok('PATCH', url, 'boss', { draftAt: null, visibility: 'public' });
    assert.equal((await row()).draft_at, null);

    // Owners leave, the commissioner removes, nobody else can, and the freed spot can be taken.
    assert.equal((await join('d')).b.error, 'league_full');
    const drop = (as: string, who: string) => call('DELETE', `${url}/teams/${team.get(who)}`, as);
    assert.equal((await drop('b', 'a')).b.error, 'not_your_team');
    const boss0 = (await row()).id; // a real ID that isn't a fighter
    const fighter = (await many(db.pool, 'select id from fighters limit 1'))[0]!.id;
    const queue = `/v1/fantasy-teams/${team.get('a')}/draft-queue`;
    await ok('PUT', queue, 'a', { fighterIds: [fighter] });
    for (const bad of [undefined, [fighter, fighter], [boss0]]) assert.equal((await call('PUT', queue, 'a', { fighterIds: bad })).b.error, 'bad_queue');
    assert.deepEqual((await ok('GET', queue, 'a')).fighterIds, [fighter]);
    for (const method of ['GET', 'PUT']) assert.equal((await call(method, queue, 'boss', method === 'PUT' ? { fighterIds: [] } : undefined)).b.error, 'not_your_team');
    assert.equal((await drop('a', 'a')).s, 200);
    assert.equal((await drop('boss', 'b')).s, 200);
    const boss = (await ok('GET', url, null)).teams.find((t: any) => t.handle === 'boss').id;
    assert.equal((await call('DELETE', `${url}/teams/${boss}`, 'boss')).b.error, 'commissioner_cannot_leave');
    for (const u of ['d', 'a']) { const r = await join(u); assert.equal(r.s, 200); team.set(u, r.b.id); }
    assert.deepEqual((await many(db.pool, 'select waiver_priority n from fantasy_teams where league_id = $1 order by 1', [id])).map(t => t.n), [1, 2, 3, 4]);

    // Everything is fixed once the draft starts.
    await ok('POST', `${url}/draft/start`, 'boss');
    assert.equal((await call('PATCH', url, 'boss', { name: 'Late' })).b.error, 'draft_started');
    assert.equal((await drop('a', 'a')).b.error, 'draft_started');
    assert.equal((await drop('boss', 'c')).b.error, 'draft_started');
  } finally {
    await app.close();
    await db.drop();
  }
});
