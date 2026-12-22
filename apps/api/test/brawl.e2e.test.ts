// A Brawl season: 39 fighters in 13 teams of three, all 41 stages in the home pools, and the Smash Ball in every match
// without belonging to a team unless the home fans vote it off (Ryan, December 21, 2026). Needs the test Postgres.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { lockSettings } from '../src/services/matches.js';
import { jobSettings } from '../src/services/runner.js';
import { openGameDayWindows } from '../src/services/votes.js';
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
    assert.equal(pools.length, 39, 'three home stages for each team, none shared');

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

    // The next set: its home fans get an On/Off Smash Ball vote, and Off wins.
    const next = await one(db.pool, `select id, home_team_id from sets where season_id = $1 and status = 'scheduled' order by scheduled_at limit 1`, [season.id]);
    await tx(db.pool, c => openGameDayWindows(c, next.id, new Date('2027-01-06T12:00:00Z')));
    const q = await one(db.pool, `select q.id, w.id window_id, w.cpu_team_id from vote_questions q join vote_windows w on w.id = q.window_id where w.set_id = $1 and q.type = 'smash_ball'`, [next.id]);
    assert.equal(q.cpu_team_id, next.home_team_id, 'only the home team’s fans vote on Smash Balls');
    const options = await many(db.pool, `select id, label, value from vote_options where question_id = $1 order by position`, [q.id]);
    assert.deepEqual(options.map(o => o.label), ['On', 'Off']);
    const off = options[1]!;
    await db.pool.query(`update vote_questions set result = $2 where id = $1`, [q.id, { optionId: off.id, label: off.label, value: off.value, totals: { [off.id]: 3 }, votes: 3 }]);
    await db.pool.query(`update vote_windows set status = 'closed' where set_id = $1`, [next.id]);
    await tx(db.pool, c => lockSettings(c, next.id, new Date('2027-01-06T12:00:00Z')));
    const voted = await jobSettings(db.pool, next.id);
    assert.ok(!voted.items.some((i: any) => i.slug === 'smash-ball'), 'the home fans turned Smash Balls off');
    assert.equal(voted.items.length, 4);
  } finally {
    await db.drop();
  }
});
