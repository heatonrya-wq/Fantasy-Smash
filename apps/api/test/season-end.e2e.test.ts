// Hiding, ending, reopening and deleting a season (services/stepIn.ts and services/wipe.ts).

import test from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { tick } from '../src/services/tick.js';
import { league } from './league.js';
import { scheduleFile, TEAM_SPECS } from './helpers.js';

test('a season is hidden, ended, reopened and deleted, and the other one keeps everything', { timeout: 600_000 }, async () => {
  const L = await league();
  try {
    const s2 = await L.ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 2, name: 'S2', startsOn: '2026-11-18' }, L.token);
    await L.ok('POST', `/admin/seasons/${s2.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 4 } }, L.token);
    const phase = async (id: string) => (await one(L.db.pool, 'select phase from seasons where id = $1', [id])).phase;
    const act = (id: string, what: string, b: object = {}) => L.edit('POST', `/seasons/${id}/${what}`, b);
    const no = (id: string, what: string, code: string, b: object = {}) => L.refuse('POST', `/seasons/${id}/${what}`, b, code);

    await L.db.pool.query(`update seasons set phase = 'drafting' where id = $1`, [s2.id]);
    await act(s2.id, 'hide');
    assert.equal(await phase(s2.id), 'setup');
    await L.db.pool.query(`update seasons set phase = 'drafting' where id = $1`, [s2.id]);

    // Both seasons get a league, and the first one a played match.
    for (const id of [L.season.id, s2.id]) await L.edit('POST', `/seasons/${id}/leagues`, { name: 'Friends', commissioner: 'boss', visibility: 'private', maxTeams: 4, teamName: 'Mine' });
    const first = await one(L.db.pool, 'select id from sets where season_id = $1 order by scheduled_at, id limit 1', [L.season.id]);
    await L.lockAt(first.id);
    await L.tickAt((await L.set(first.id)).scheduled_at);
    await L.play(1);
    await no(L.season.id, 'end', 'match_is_live');
    await no(L.season.id, 'delete', 'match_is_live', { name: 'S1' });
    const listed = async (id: string) => (await L.edit('GET', '/seasons')).find((s: any) => s.id === id);
    assert.equal((await listed(L.season.id)).blocked, 'match_is_live');
    assert.equal((await L.call('GET', '/admin/seasons', 'guest')).b.error, 'admin_only');
    await L.play();
    assert.equal((await L.set(first.id)).status, 'complete');

    const before = await phase(L.season.id);
    await no(L.season.id, 'reopen', 'season_played_out');
    await act(L.season.id, 'end');
    assert.equal(await phase(L.season.id), 'complete');
    assert.equal((await one(L.db.pool, 'select status from leagues where season_id = $1', [L.season.id])).status, 'complete');
    await no(L.season.id, 'end', 'season_over');
    await act(L.season.id, 'reopen');
    assert.equal(await phase(L.season.id), before);
    assert.notEqual((await one(L.db.pool, 'select status from leagues where season_id = $1', [L.season.id])).status, 'complete');
    assert.ok((await one(L.db.pool, 'select paused_at from seasons where id = $1', [L.season.id])).paused_at);

    // Every row that isn't the first season's has to survive. S2 has the same shape, so each table is compared row by row.
    const tables = (await many(L.db.pool, `select tablename t from pg_tables where schemaname = current_schema() and tablename <> 'audit_log'`)).map(r => r.t as string);
    const all = async () => {
      const rows: Record<string, Set<string>> = {}; // one at a time, on one connection
      for (const t of tables) rows[t] = new Set((await many(L.db.pool, `select to_jsonb(x)::text r from "${t}" x`)).map(r => r.r));
      return rows;
    };
    assert.equal((await L.call('POST', `/admin/seasons/${L.season.id}/delete`, 'guest', { name: 'S1' })).b.error, 'admin_only'); // also makes the guest's account
    const had = await all(), history = (await one(L.db.pool, 'select count(*)::int n from audit_log')).n;
    await no(L.season.id, 'delete', 'wrong_season_name', { name: 'S2' });
    const kept0 = await all();
    assert.deepEqual(Object.values(kept0).map(s => s.size), Object.values(had).map(s => s.size));

    await L.db.pool.query('update season_weeks w set headline_set = (select id from sets where week_id = w.id limit 1)'); // weeks and matches point at each other
    had.season_weeks = (await all()).season_weeks;
    // The same name twice: only the season that was clicked goes, whatever the other is called. Spaces around a pasted name don't matter.
    await L.db.pool.query(`update seasons set name = 'S1' where id = $1`, [s2.id]);
    had.seasons = (await all()).seasons;
    const shown = await listed(L.season.id);
    assert.deepEqual([shown.name, shown.test, shown.blocked, shown.teams, shown.leagues], ['S1', false, null, 13, 1]);
    assert.ok(shown.matches > 0 && shown.votes > 0);
    for (const name of ['', 's1', 'S 1', undefined, ['S1']]) await no(L.season.id, 'delete', 'wrong_season_name', { name });
    await act(L.season.id, 'delete', { name: ' S1\n' });
    const left = await all(), text = Object.values(left).flatMap(s => [...s]).join('\n');
    assert.ok(!text.includes(L.season.id), 'something still names the deleted season');
    assert.equal(left.seasons.size, 1);
    for (const t of ['users', 'runners', 'games', 'characters', 'stages', 'items', 'presets', 'site_settings']) if (had[t]) assert.equal(left[t].size, had[t].size, `${t} lost rows`);
    for (const t of ['cpu_teams', 'cpu_team_memberships', 'season_weeks', 'sets', 'leagues', 'fantasy_teams']) assert.ok(left[t].size > 0 && left[t].size < had[t].size, `${t}: ${had[t].size} -> ${left[t].size}`);
    for (const t of tables) for (const row of left[t]) assert.ok(had[t].has(row) || t === 'users', `${t} was changed: ${row.slice(0, 120)}`);
    const other = async (sql: string) => (await one(L.db.pool, sql, [s2.id])).n;
    assert.equal(await other('select count(*)::int n from sets where season_id = $1'), [...had.sets].filter(r => r.includes(s2.id)).length);
    assert.equal(await other('select count(*)::int n from leagues where season_id = $1'), 1);
    assert.equal((await one(L.db.pool, 'select count(*)::int n from audit_log')).n, history + 1); // the history stays
    assert.equal((await L.call('GET', `/v1/seasons/${s2.id}/standings`, 'boss')).s, 200);
    await L.db.pool.query(`update seasons set phase = 'drafting' where id = $1`, [s2.id]);
    // Nobody sees a season that is still being set up, so it can always go. A test season waits for its automatic run.
    const third = await L.ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 3, name: 'S3', startsOn: '2027-01-06' }, L.token);
    await L.db.pool.query('insert into test_runs (season_id, plan, status) values ($1, $2, $3)', [third.id, {}, 'running']);
    await no(third.id, 'delete', 'run_is_on', { name: 'S3' });
    await L.db.pool.query(`update test_runs set status = 'paused'`);
    await act(third.id, 'delete', { name: 'S3' });
    await no(third.id, 'delete', 'not_found', { name: 'S3' });
    assert.deepEqual((await L.edit('GET', '/seasons')).map((s: any) => s.id), [s2.id]);
    // The last open season can go too. The site keeps working, and an admin starts over from the standard settings.
    assert.equal((await listed(s2.id)).blocked, null);
    await act(s2.id, 'delete', { name: 'S1' });
    assert.deepEqual((await L.call('GET', '/v1/seasons', 'guest')).b, []);
    assert.equal((await L.call('GET', '/v1/live', 'guest')).s, 200);
    await tick(L.db.pool, new Date());
    assert.ok((await L.edit('GET', '/seasons/shapes')).sources['none:melee']);
    const again = await L.edit('POST', '/seasons/new', { name: 'Fresh start', gameId: 'melee', startsOn: '2027-03-03' });
    assert.equal((await listed(again.id)).name, 'Fresh start');
  } finally { await L.close(); }
});
