// A Brawl season: 39 fighters in 13 teams of three, all 41 stages in the home pools, and the Smash Ball in every match
// without belonging to a team (Ryan, December 21, 2026). Needs the test Postgres.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { lockSettings } from '../src/services/matches.js';
import { jobSettings } from '../src/services/runner.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('a Brawl season has trio teams, every stage, and the Smash Ball in every match', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  try {
    const season = await tx(db.pool, c => createSeason(c, { gameId: 'brawl', number: 1, name: 'Brawl Season 1', startsOn: '2027-01-06', config: { alwaysItems: ['smash-ball'] } }));
    const setup = await tx(db.pool, c => setupSeason(c, season.id, scheduleFile(), TEAM_SPECS, { seed: 7 }));
    assert.deepEqual(setup, { fighters: 39, teams: 13, sets: 156 });

    const sizes = await many(db.pool, `select count(*)::int n from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1 group by t.id`, [season.id]);
    assert.ok(sizes.length === 13 && sizes.every(r => r.n === 3), 'thirteen teams of three');

    const pools = await many(db.pool, `select distinct stage_id from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1`, [season.id]);
    assert.equal(pools.length, 41, 'every Brawl stage is somebody’s home stage');

    const owned = await many(db.pool, `select i.slug from item_ownerships o join items i on i.id = o.item_id where o.season_id = $1`, [season.id]);
    assert.equal(owned.length, 26);
    assert.ok(!owned.some(r => r.slug === 'smash-ball'), 'no team owns the Smash Ball');

    const set = await one(db.pool, `select id from sets where season_id = $1 order by scheduled_at limit 1`, [season.id]);
    await tx(db.pool, c => lockSettings(c, set.id, new Date('2027-01-06T12:00:00Z')));
    const job = await jobSettings(db.pool, set.id);
    const items = new Map(job.items.map((i: any) => [i.slug, i]));
    assert.equal(items.size, 5, 'two items from each team and the Smash Ball');
    assert.equal(items.get('smash-ball')?.internal_id, 63, 'the runner writes item bit 63');
    assert.equal(items.get('smash-ball')?.owner, null);
    assert.ok(Object.values<any>(job.ports).every(p => Number.isInteger(p.characterInternalId)), 'every fighter has Brawl’s character kind');
    assert.ok(job.stages.every((s: any) => Number.isInteger(s.internal_id)));
  } finally {
    await db.drop();
  }
});
