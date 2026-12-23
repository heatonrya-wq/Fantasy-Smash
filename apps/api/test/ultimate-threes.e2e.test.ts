// Ultimate plays three against three: the season form, a manager season, the match job with six fighters, scoring, and a season made before.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { jobSettings } from '../src/services/runner.js';
import { league } from './league.js';

test('all three of each Ultimate team play every game', { timeout: 420_000 }, async () => {
  const L = await league(), { db, edit, ok, refuse } = L, pool = db.pool;
  const make = async (more: object) => (await edit('POST', '/seasons/new', { gameId: 'ultimate', regularWeeks: 4, startsOn: '2027-09-01', test: true, ...more })).id as string;
  const value = async (id: string) => (await edit('GET', `/seasons/${id}/tools`)).settings.find((s: any) => s.key === 'lineup.together')?.value;
  const locked = async (id: string) => {
    for (let i = 0; i < 40; i++) {
      const s = await one(pool, `select count(*)::int n, min(x.set_id::text) id from set_locked_settings x join sets s on s.id = x.set_id where s.season_id = $1`, [id]);
      if (s.n) return s.id as string;
      await edit('POST', `/seasons/${id}/test/jump`, { to: 'next' });
    }
    throw new Error('no match locked');
  };
  const six = async (set: string) => {
    const ports = Object.values<any>((await jobSettings(pool, set)).ports);
    return { ids: ports.map(p => p.fighterId as string).sort(), sides: ports.map(p => p.team as string).sort(), known: ports.every(p => p.characterInternalId !== null) };
  };
  try {
    const id = await make({ name: 'Threes', teams: 4, teamSize: 3 });
    assert.equal(await value(id), true, 'a new season plays all three');
    const set = await locked(id), row = await one(pool, 'select * from set_locked_settings where set_id = $1', [set]), job = await six(set);
    assert.deepEqual([row.lineup.atOnce, row.home_fighters.length, row.away_fighters.length], [3, 3, 3]);
    assert.deepEqual(job, { ids: [...row.home_fighters, ...row.away_fighters].sort(), sides: ['away', 'away', 'away', 'home', 'home', 'home'], known: true }, 'the match PC gets all six');
    const live = await ok('GET', `/v1/live?season=${id}`, 'boss');
    assert.ok([...live.home.fighters, ...live.away.fighters].every((f: any) => f.plays));
    for (let i = 0; !(await edit('POST', `/seasons/${id}/test/jump`, { to: 'end' })).done; i++) assert.ok(i < 60);
    const games = await many(pool, `select g.id, count(*)::int n from match_games g join sets s on s.id = g.set_id join game_participants p on p.game_id = g.id join game_stat_lines l on l.game_id = g.id and l.fighter_id = p.fighter_id where s.season_id = $1 group by g.id`, [id]);
    assert.ok(games.length > 10 && games.every(g => g.n === 6), 'six play and six are scored in every game');
    assert.ok((await many(pool, `select count(*)::int n from fighter_set_points p join sets s on s.id = p.set_id where s.season_id = $1 group by s.id`, [id])).every(s => s.n === 6));

    // Teams of three made before keep two at a time until the switch is saved, also while their leagues draft.
    const old = await make({ name: 'Before', teams: 4, teamSize: 3 });
    await pool.query(`update seasons set config = jsonb_set(config, '{lineup}', coalesce(config->'lineup', '{}') || '{"together": false}'), phase = 'drafting' where id = $1`, [old]);
    assert.equal(await value(old), false);
    await edit('PATCH', `/seasons/${old}/settings`, { 'lineup.together': true });
    assert.equal((await one(pool, 'select lineup from set_locked_settings where set_id = $1', [await locked(old)])).lineup.atOnce, 3);

    // Manager seasons: teams of three, and none of four yet.
    const grid = { mode: 'manager', owners: 4, squads: 2 };
    await refuse('POST', '/seasons/new', { gameId: 'ultimate', regularWeeks: 4, startsOn: '2027-09-01', test: true, name: 'Fours', teamSize: 4, ...grid }, 'bad_team_size');
    const managed = await make({ name: 'Managed', teamSize: 3, ...grid }), l = await one(pool, 'select * from leagues where season_id = $1', [managed]);
    assert.equal(await value(managed), true);
    const ann = (await ok('POST', `/v1/leagues/${l.id}/join`, 'ann', { teamName: 'ann', inviteCode: l.invite_code })).id;
    await ok('PUT', `/v1/fantasy-teams/${ann}/auto-pick`, 'ann', { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const m = await one(pool, 'select * from set_locked_settings where set_id = $1', [await locked(managed)]);
    assert.deepEqual([m.lineup.atOnce, m.home_fighters.length, m.away_fighters.length], [3, 3, 3]);
  } finally { await L.close(); }
});
