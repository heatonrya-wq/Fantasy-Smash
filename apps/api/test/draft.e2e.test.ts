// B.9 snake draft: scheduled start, pick timer and autopick for absent owners, through the API and the worker.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { tickDrafts } from '../src/services/fantasy.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('a scheduled draft runs itself, with one owner absent', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  const draftAt = new Date('2026-11-16T00:00:00Z');
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const call = async (method: string, url: string, as: string | null, payload?: any, headers: Record<string, string> = {}): Promise<{ s: number; b: any }> => {
    const r = await app.inject({ method: method as any, url, headers: { ...(as ? { 'x-user-handle': as } : {}), ...headers }, payload });
    return { s: r.statusCode, b: JSON.parse(r.body) };
  };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); assert.ok(r.s < 300, `${a[0]} ${a[1]} -> ${r.s} ${JSON.stringify(r.b)}`); return r.b; };
  const later = (seconds: number) => { now = new Date(now.getTime() + seconds * 1000); };
  const work = () => tickDrafts(db.pool, now, m => { if (/:/.test(m)) assert.fail(m); });

  try {
    const admin = { 'x-admin-token': 'adm' };
    const season = await ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' }, admin);
    await ok('POST', `/admin/seasons/${season.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } }, admin);
    const create = (name: string, at?: string) => call('POST', '/v1/leagues', 'u1', { seasonId: season.id, name, visibility: 'public', maxTeams: 6, teamName: 'T1', draftAt: at });
    for (const bad of ['nonsense', '2026-12-25T00:00:00Z']) assert.equal((await create('bad', bad)).b.error, 'bad_draft_time');
    const league = (await create('six', draftAt.toISOString())).b, lonely = (await create('lonely', draftAt.toISOString())).b, early = (await create('early', draftAt.toISOString())).b;
    for (let i = 2; i <= 6; i++) await ok('POST', `/v1/leagues/${league.id}/join`, `u${i}`, { teamName: `T${i}` });
    await ok('POST', `/v1/leagues/${early.id}/join`, 'u2', { teamName: 'T2' });
    const state = (id = league.id) => ok('GET', `/v1/leagues/${id}/draft`, null);

    // The commissioner, and nobody else, can start before the scheduled time.
    assert.equal((await call('POST', `/v1/leagues/${early.id}/draft/start`, 'u2')).s, 403);
    assert.equal((await ok('POST', `/v1/leagues/${early.id}/draft/start`, 'u1')).status, 'live');

    // Nothing starts early. At the scheduled time, even two workers start it once.
    now = new Date(draftAt.getTime() - 1000);
    await work();
    assert.equal((await one(db.pool, 'select status from leagues where id = $1', [league.id])).status, 'forming');
    now = draftAt;
    await Promise.all([tickDrafts(db.pool, now), tickDrafts(db.pool, now)]);
    let d = await state();
    assert.deepEqual([d.status, d.current_pick, d.secondsLeft, d.picks.length], ['live', 1, 90, 24]);
    await work();

    // One team is not enough: the league waits, then starts when a second team joins.
    assert.equal((await one(db.pool, 'select status from leagues where id = $1', [lonely.id])).status, 'forming');
    await ok('POST', `/v1/leagues/${lonely.id}/join`, 'u2', { teamName: 'T2' });
    await work();
    assert.equal((await state(lonely.id)).status, 'live');

    // u4 never shows up, but left a queue of four low-level fighters.
    const handle = new Map((await many(db.pool, 'select t.id, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1', [league.id])).map(t => [t.id, t.handle]));
    const absent = [...handle].find(([, h]) => h === 'u4')![0];
    const fighters = await many(db.pool, 'select f.id, f.level, c.name from fighters f join characters c on c.id = f.character_id order by f.level, c.name desc');
    const queue = fighters.slice(0, 4).map(f => f.id);
    await ok('PUT', `/v1/fantasy-teams/${absent}/draft-queue`, 'u4', { fighterIds: queue });
    const best = (picks: any[]) => fighters.filter(f => !picks.some(p => p.fighter_id === f.id)).sort((a, b) => b.level - a.level || (a.name < b.name ? -1 : 1))[0]!.id;

    let stolen = false, timedOut = false, steps = 0;
    while (d.status === 'live' && steps++ < 100) {
      const turn = d.onTheClock, who = handle.get(turn.fantasy_team_id)!;
      assert.equal(d.secondsLeft, 90, 'every pick gets the full time');
      if (who !== 'u4') {
        const wrong = [...handle.values()].find(h => h !== who)!;
        assert.equal((await call('POST', `/v1/leagues/${league.id}/draft/picks`, wrong, {})).b.error, 'not_your_pick');
      }
      const top = best(d.picks);
      if (who !== 'u4' && (timedOut || turn.pick_number < 3)) {
        later(89); // just in time
        await work();
        // Someone takes the absent owner's second choice, so autopick has to skip it.
        const choice: string = !stolen && turn.round === 1 ? queue[1]! : top;
        if (choice === queue[1]) stolen = true;
        d = await ok('POST', `/v1/leagues/${league.id}/draft/picks`, who, { fighterId: choice });
        assert.equal(d.picks[turn.pick_number - 1].autopicked, false);
        assert.equal((await call('POST', `/v1/leagues/${league.id}/draft/picks`, handle.get(d.onTheClock?.fantasy_team_id) ?? who, { fighterId: choice })).s, 409, 'nobody can take a drafted fighter');
      } else {
        later(89);
        await work();
        assert.equal((await state()).current_pick, turn.pick_number, 'no autopick before time is up');
        later(1);
        if (who !== 'u4') timedOut = true;
        assert.equal((await call('POST', `/v1/leagues/${league.id}/draft/picks`, who, { fighterId: top })).b.error, 'pick_time_expired');
        // Two workers at once still make one pick.
        await Promise.all([tickDrafts(db.pool, now), tickDrafts(db.pool, now)]);
        const next = await state();
        assert.equal(next.current_pick, Math.min(turn.pick_number + 1, 24));
        const made = next.picks[turn.pick_number - 1];
        assert.equal(made.autopicked, true);
        const free = queue.filter(f => !d.picks.some((p: any) => p.fighter_id === f));
        assert.equal(made.fighter_id, who === 'u4' ? free[0] ?? top : top, 'queue first, then the highest level left');
        d = next;
      }
    }

    assert.equal(d.status, 'complete');
    assert.equal(d.secondsLeft, null);
    assert.ok(stolen && timedOut);
    assert.equal(new Set(d.picks.map((p: any) => p.fighter_id)).size, 24, '24 different fighters');
    assert.deepEqual(d.picks.filter((p: any) => p.fantasy_team_id === absent).slice(0, 3).map((p: any) => p.fighter_id), [queue[0], queue[2], queue[3]]);
    const rosters = await many(db.pool, 'select count(*)::int n from roster_entries where league_id = $1 group by fantasy_team_id', [league.id]);
    assert.deepEqual(rosters.map(r => r.n), [4, 4, 4, 4, 4, 4]);
    assert.equal((await one(db.pool, 'select status from leagues where id = $1', [league.id])).status, 'active');
    later(1000);
    await work();
    assert.equal((await state()).picks.filter((p: any) => p.fighter_id).length, 24, 'a finished draft stays finished');
  } finally {
    await app.close();
    await db.drop();
  }
});
