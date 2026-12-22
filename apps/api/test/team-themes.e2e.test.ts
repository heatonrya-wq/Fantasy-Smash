// Every game's teams belong together and have names that fit them. Needs the test Postgres.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { THEMES } from '../src/seed/themes.js';
import { ULTIMATE_CONFERENCES, ULTIMATE_DIVISION_TEAMS, ULTIMATE_DIVISIONS, ULTIMATE_TEAMS, ultimateConfig } from '../src/seed/teams.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { themeTeams } from '../src/services/teamThemes.js';
import { newSeason } from '../src/services/tools.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

const by = { id: null, now: new Date('2026-12-22T12:00:00Z') };
const rosters = (db: any, season: string) => many(db, `select t.name, t.id, array_agg(c.slug order by c.slug) fighters, array_agg(f.id::text) ids from cpu_teams t
  join cpu_team_memberships m on m.cpu_team_id = t.id and m.to_week is null join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id where t.season_id = $1 group by t.id order by t.name`, [season]);
const wanted = (game: string, list = 0) => THEMES[game]![list]!.map(t => [t.name, [...t.fighters].sort()]).sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
const got = (rows: any[]) => rows.map(r => [r.name, r.fighters]).sort((a, b) => (a[0] < b[0] ? -1 : 1));

test('every game has themed teams that use each fighter once', { timeout: 300_000 }, async () => {
  const db = await freshDb();
  try {
    for (const [game, lists] of Object.entries(THEMES)) for (const list of lists) {
      const all = (await many(db.pool, 'select slug from characters where game_id = $1 and cpu_allowed order by slug', [game])).map(c => c.slug);
      assert.deepEqual(list.flatMap(t => t.fighters).sort(), [...all].sort(), game);
      for (const k of ['name', 'shortName', 'color'] as const) assert.equal(new Set(list.map(t => t[k])).size, list.length, `${game}: every ${k} is different`);
      assert.ok(list.every(t => /^[A-Z0-9]{2,4}$/.test(t.shortName) && t.name.length <= 40), game);
    }

    for (const game of ['melee', 'smash-remix', 'brawl', 'smash4', 'smash4-3ds', 'ultimate']) {
      const big = game === 'ultimate';
      const season = await tx(db.pool, c => createSeason(c, { gameId: game, number: 1, name: game, startsOn: '2027-01-06', config: big ? ultimateConfig() : game === 'melee' ? {} : { alwaysItems: ['smash-ball'] } }));
      const file = scheduleFile();
      await tx(db.pool, c => setupSeason(c, season.id, big ? { divisions: ULTIMATE_DIVISION_TEAMS, sets: [] } : file, big ? ULTIMATE_TEAMS : TEAM_SPECS as any,
        { seed: 7, ...(big ? { conferenceNames: ULTIMATE_CONFERENCES, divisionNames: ULTIMATE_DIVISIONS } : {}) }));
      const levels = await many(db.pool, 'select id, level from fighters where season_id = $1 order by id', [season.id]);
      const pools = await many(db.pool, `select distinct p.stage_id from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1 and p.to_week is null`, [season.id]);
      // A finished exhibition is not a league match, so the season still counts as unplayed.
      await db.pool.query(`insert into sets (season_id, kind, home_team_id, away_team_id, best_of, scheduled_at, status)
        select $1, 'exhibition', min(id::text)::uuid, max(id::text)::uuid, 1, now(), 'complete' from cpu_teams where season_id = $1`, [season.id]);
      assert.equal(await tx(db.pool, c => themeTeams(c, by, season.id)), 'regrouped', game);
      const rows = await rosters(db.pool, season.id);
      assert.deepEqual(got(rows), wanted(game), game);
      assert.deepEqual(await many(db.pool, 'select id, level from fighters where season_id = $1 order by id', [season.id]), levels, 'fighters keep their levels');
      const stages = await many(db.pool, `select p.cpu_team_id, p.stage_id, p.source_fighter_id from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1 and p.to_week is null`, [season.id]);
      assert.equal(stages.length, rows.length * 4);
      assert.ok(stages.every(s => rows.find(r => r.id === s.cpu_team_id).ids.includes(s.source_fighter_id)), 'every home stage belongs to a fighter on the team');
      if (game !== 'melee') assert.equal(new Set(stages.map(s => s.stage_id)).size, pools.length, 'no home stage is lost');
      assert.equal(await tx(db.pool, c => themeTeams(c, by, season.id)), null, 'it happens once');
    }

    const n64 = await tx(db.pool, c => newSeason(c, by, { name: 'N64', gameId: 'ssb64', test: true, regularWeeks: 4 }));
    assert.deepEqual(got(await rosters(db.pool, n64.id)), wanted('ssb64'), 'new seasons start with themed teams');
    assert.equal((await one(db.pool, 'select count(*)::int n from audit_log where season_id = $1', [n64.id])).n, 1);
  } finally {
    await db.drop();
  }
});

test('a season that has played keeps its fighters, and an admin’s names stay', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  try {
    const season = await tx(db.pool, c => createSeason(c, { gameId: 'melee', number: 1, name: 'Season 1', startsOn: '2027-01-06' }));
    await tx(db.pool, c => setupSeason(c, season.id, scheduleFile(), TEAM_SPECS as any, { seed: 7, conferenceNames: {}, divisionNames: {} }));
    const before = await rosters(db.pool, season.id);
    await db.pool.query(`update sets set status = 'complete' where id = (select id from sets where season_id = $1 limit 1)`, [season.id]);
    const did = await tx(db.pool, c => themeTeams(c, by, season.id));
    assert.equal(did, 'named', 'seed 7 is the demo Season 1');
    const after = await rosters(db.pool, season.id);
    for (const t of before) assert.deepEqual(after.find(x => x.id === t.id).fighters, t.fighters);

    const own = await tx(db.pool, c => createSeason(c, { gameId: 'melee', number: 2, name: 'Season 2', startsOn: '2027-01-06' }));
    await tx(db.pool, c => setupSeason(c, own.id, scheduleFile(), TEAM_SPECS as any, { seed: 7 }));
    await db.pool.query(`update cpu_teams set name = 'Mine' where season_id = $1 and name = 'Riptide'`, [own.id]);
    assert.equal(await tx(db.pool, c => themeTeams(c, by, own.id)), null);
  } finally {
    await db.drop();
  }
});
