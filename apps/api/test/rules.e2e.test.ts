// Guard rails through the API: lineup locks, voting eligibility and windows, prediction cut-off, league sizes, privacy.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('guard rails', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const call = async (method: string, url: string, as?: string, payload?: any, admin = false) => {
    const headers: Record<string, string> = {};
    if (as) headers['x-user-handle'] = as;
    if (admin) headers['x-admin-token'] = 'adm';
    const r = await app.inject({ method: method as any, url, headers, payload });
    return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
  };
  try {
    assert.equal((await call('POST', '/admin/seasons', undefined, {})).status, 403, 'admin token required');
    assert.equal((await call('GET', '/v1/me')).status, 401, 'sign-in required');
    const season = (await call('POST', '/admin/seasons', undefined, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' }, true)).body;
    await call('POST', `/admin/seasons/${season.id}/setup`, undefined, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 9 } }, true);

    // League sizes
    const two = (await call('POST', '/v1/leagues', 'a', { seasonId: season.id, name: 'duo', visibility: 'public', maxTeams: 2, teamName: 'A' })).body;
    assert.deepEqual([two.roster_size, two.starters, two.playoff_teams, two.trade_veto], [12, 6, 0, false]);
    const twelve = (await call('POST', '/v1/leagues', 'a', { seasonId: season.id, name: 'big', visibility: 'public', maxTeams: 12, teamName: 'A' })).body;
    assert.deepEqual([twelve.roster_size, twelve.starters, twelve.playoff_teams], [2, 2, 4]);
    assert.equal((await call('POST', '/v1/leagues', 'a', { seasonId: season.id, name: 'x', visibility: 'public', maxTeams: 13, teamName: 'A' })).status, 400);
    assert.equal((await call('POST', '/v1/leagues', 'a', { seasonId: season.id, name: 'x', visibility: 'public', maxTeams: 4, teamName: 'A', draftType: 'auction' })).status, 501);

    // Private league: invite code only visible to the commissioner
    const priv = (await call('POST', '/v1/leagues', 'boss', { seasonId: season.id, name: 'p', visibility: 'private', maxTeams: 2, teamName: 'B' })).body;
    assert.ok((await call('GET', `/v1/leagues/${priv.id}`, 'boss')).body.invite_code);
    assert.equal((await call('GET', `/v1/leagues/${priv.id}`, 'stranger')).status, 403);
    await call('POST', `/v1/leagues/join-by-code`, 'pal', { inviteCode: priv.invite_code, teamName: 'P' });
    assert.equal((await call('GET', `/v1/leagues/${priv.id}`, 'pal')).body.invite_code, undefined);

    // Draft the duo league fully (12 rounds) and check exclusivity
    await call('POST', `/v1/leagues/${two.id}/join`, 'b', { teamName: 'B' });
    let d = (await call('POST', `/v1/leagues/${two.id}/draft/start`, 'a')).body;
    const owner = async (teamId: string) => (await one(db.pool, 'select u.handle from fantasy_teams t join users u on u.id = t.user_id where t.id = $1', [teamId])).handle;
    const firstPick = d.onTheClock;
    const takenId = (await many(db.pool, 'select id from fighters where season_id = $1 order by level desc limit 1', [season.id]))[0].id;
    d = (await call('POST', `/v1/leagues/${two.id}/draft/picks`, await owner(firstPick.fantasy_team_id), { fighterId: takenId })).body;
    const again = await call('POST', `/v1/leagues/${two.id}/draft/picks`, await owner(d.onTheClock.fantasy_team_id), { fighterId: takenId });
    assert.equal(again.status, 409, 'a drafted fighter cannot be drafted again in the same league');
    while (d.status === 'live') d = (await call('POST', `/v1/leagues/${two.id}/draft/picks`, await owner(d.onTheClock.fantasy_team_id), {})).body;
    assert.equal((await one(db.pool, 'select count(*)::int n from roster_entries where league_id = $1', [two.id])).n, 24);

    // Lineup lock: once a fighter's first set of the week starts, it can't move
    const teamA = (await call('GET', '/v1/me', 'a')).body.teams.find((t: any) => t.league_id === two.id);
    const roster = (await call('GET', `/v1/fantasy-teams/${teamA.id}`)).body.roster;
    const firstSet = await one(db.pool, `select * from sets where season_id = $1 order by scheduled_at limit 1`, [season.id]);
    const playing = await many(db.pool, `select fighter_id from cpu_team_memberships where cpu_team_id in ($1,$2)`, [firstSet.home_team_id, firstSet.away_team_id]);
    const mineInFirst = roster.filter((r: any) => playing.some(p => p.fighter_id === r.fighter_id)).map((r: any) => r.fighter_id);
    now = new Date(firstSet.scheduled_at.getTime() + 60_000);
    if (mineInFirst.length) {
      const startsNow = roster.filter((r: any) => r.starter).map((r: any) => r.fighter_id);
      const lockedStarter = mineInFirst.find((f: string) => startsNow.includes(f));
      const bench = roster.find((r: any) => !r.starter && !mineInFirst.includes(r.fighter_id));
      if (lockedStarter && bench) {
        const swapped = startsNow.map((f: string) => f === lockedStarter ? bench.fighter_id : f);
        const r = await call('PUT', `/v1/fantasy-teams/${teamA.id}/lineups/1`, 'a', { starters: swapped });
        assert.equal(r.status, 409);
        assert.equal(r.body.error, 'fighter_locked');
      }
    }
    assert.equal((await call('PUT', `/v1/fantasy-teams/${teamA.id}/lineups/1`, 'a', { starters: [roster[0].fighter_id] })).status, 400, 'wrong starter count');

    // Predictions close when the set starts
    assert.equal((await call('POST', `/v1/sets/${firstSet.id}/predictions`, 'a', { teamId: firstSet.home_team_id, stake: 10 })).status, 409);
    const later = await one(db.pool, `select * from sets where season_id = $1 order by scheduled_at offset 5 limit 1`, [season.id]);
    assert.equal((await call('POST', `/v1/sets/${later.id}/predictions`, 'a', { teamId: later.home_team_id, stake: 5000 })).status, 409, 'cannot stake more than the balance');
    assert.equal((await call('POST', `/v1/sets/${later.id}/predictions`, 'a', { teamId: later.home_team_id, stake: 100 })).status, 200);
    assert.equal((await call('POST', `/v1/sets/${later.id}/predictions`, 'a', { teamId: later.away_team_id, stake: 100 })).status, 409, 'one pick per set');

    // Voting: only shareholders, only while open
    now = new Date(later.scheduled_at.getTime() - 10 * 60_000);
    await call('POST', '/admin/tick', undefined, {}, true);
    const w = await one(db.pool, `select * from vote_windows where set_id = $1 and cpu_team_id = $2`, [later.id, later.home_team_id]);
    const qn = await one(db.pool, `select id from vote_questions where window_id = $1 and type = 'item_frequency'`, [w.id]);
    const opt = await one(db.pool, `select id from vote_options where question_id = $1 and position = 2`, [qn.id]);
    assert.equal((await call('PUT', `/v1/vote-questions/${qn.id}/ballot`, 'nobody', { optionId: opt.id })).status, 403);
    const holder = await one(db.pool, `select u.handle, e.shares from vote_eligibility e join users u on u.id = e.user_id where e.window_id = $1 limit 1`, [w.id]);
    const cast = await call('PUT', `/v1/vote-questions/${qn.id}/ballot`, holder.handle, { optionId: opt.id });
    assert.equal(cast.status, 200);
    assert.equal(cast.body.weight, holder.shares);
    now = new Date(later.scheduled_at.getTime() - 60_000);
    await call('POST', '/admin/tick', undefined, {}, true);
    assert.equal((await call('PUT', `/v1/vote-questions/${qn.id}/ballot`, holder.handle, { optionId: opt.id })).status, 409, 'window closed');
    const locked = await one(db.pool, 'select item_frequency from set_locked_settings where set_id = $1', [later.id]);
    assert.equal(locked.item_frequency, 'high', 'the vote result reached the locked settings');
  } finally {
    await app.close();
    await db.drop();
  }
});
