// A Project M season: 39 of its 41 fighters in 13 teams of three, its 41 arenas in the home pools, and the Smash Ball in every
// match without belonging to a team, as in Brawl (provisional, December 22, 2026). Needs the test Postgres.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { lockSettings } from '../src/services/matches.js';
import { jobSettings } from '../src/services/runner.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('a Project M season has trio teams, every stage, and the Smash Ball in every match', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  try {
    const season = await tx(db.pool, c => createSeason(c, { gameId: 'project-m', number: 1, name: 'Project M Season 1', startsOn: '2027-01-06', config: { alwaysItems: ['smash-ball'] } }));
    const setup = await tx(db.pool, c => setupSeason(c, season.id, scheduleFile(), TEAM_SPECS, { seed: 7 }));
    assert.deepEqual(setup, { fighters: 39, teams: 13, sets: 156 });

    const pools = await many(db.pool, `select distinct stage_id from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1`, [season.id]);
    assert.equal(pools.length, 39, 'three home stages for each team, none shared, of the 41');

    const added = await many(db.pool, `select c.slug, c.internal_id from fighters f join characters c on c.id = f.character_id where f.season_id = $1 and c.slug in ('mewtwo','roy') order by c.slug`, [season.id]);
    assert.deepEqual(added.map(r => [r.slug, r.internal_id]), [['mewtwo', 0x33], ['roy', 0x32]]);

    const owned = await many(db.pool, `select i.slug from item_ownerships o join items i on i.id = o.item_id where o.season_id = $1`, [season.id]);
    assert.equal(owned.length, 26);
    assert.ok(!owned.some(r => r.slug === 'smash-ball'), 'no team owns the Smash Ball');

    const set = await one(db.pool, `select id from sets where season_id = $1 order by scheduled_at limit 1`, [season.id]);
    await tx(db.pool, c => lockSettings(c, set.id, new Date('2027-01-06T12:00:00Z')));
    const job = await jobSettings(db.pool, set.id);
    const items = new Map(job.items.map((i: any) => [i.slug, i]));
    assert.equal(items.size, 5, 'two items from each team and the Smash Ball');
    assert.equal(items.get('smash-ball')?.internal_id, 63, 'the runner writes item bit 63');
    assert.ok(Object.values<any>(job.ports).every(p => Number.isInteger(p.characterInternalId) && p.characterInternalId <= 0x33), 'every fighter has a character kind');
  } finally {
    await db.drop();
  }
});
