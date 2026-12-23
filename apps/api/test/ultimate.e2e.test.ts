// An Ultimate season: 96 fighters in 32 teams of three, two conferences of four divisions, 384 matches on the late slots
// after Brawl's (11:30 pm to 1:30 am ET), the Smash Ball in every match, and a trio match's result in the standings.
// Ryan, December 21, 2026. Needs the test Postgres.

import { BRINGS } from '../src/seed/summons/index.js';
import { matchSummons, seedSummons } from '../src/services/summons.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { computeStandings } from '../src/services/matches.js';
import { claim, completeGameFromLines, jobSettings, logEvent, registerRunner } from '../src/services/runner.js';
import { tick } from '../src/services/tick.js';
import { mockGame } from '../src/sim/mockGame.js';
import { rng } from '../src/domain/odds.js';
import { datedGame, makeSchedule } from '../src/domain/schedule.js';
import { ULTIMATE_CONFERENCES, ULTIMATE_DIVISION_TEAMS, ULTIMATE_DIVISIONS, ULTIMATE_MATCH_DAYS, ULTIMATE_SLOT_TIMES, ULTIMATE_TEAMS, ultimateConfig } from '../src/seed/teams.js';
import { freshDb } from './helpers.js';

const ultimateSchedule = (startsOn: string) => ({
  divisions: ULTIMATE_DIVISION_TEAMS,
  sets: makeSchedule(32, 12, 2, ULTIMATE_MATCH_DAYS, ULTIMATE_SLOT_TIMES, rng(7), Array.from({ length: 12 }, (_, i) => i + 1))!.map(g => datedGame(startsOn, g, ULTIMATE_SLOT_TIMES)),
});

test('an Ultimate season: 32 trios, 384 matches after Brawl each night, the Smash Ball and a result in the standings', { timeout: 300_000 }, async () => {
  const db = await freshDb();
  try {
    const season = await tx(db.pool, c => createSeason(c, { gameId: 'ultimate', number: 1, name: 'Ultimate Season 1', startsOn: '2027-01-06', config: ultimateConfig() }));
    const setup = await tx(db.pool, c => setupSeason(c, season.id, ultimateSchedule('2027-01-06'), ULTIMATE_TEAMS, { seed: 7, conferenceNames: ULTIMATE_CONFERENCES, divisionNames: ULTIMATE_DIVISIONS }));
    assert.deepEqual(setup, { fighters: 96, teams: 32, sets: 384 });

    const sizes = await many(db.pool, `select count(*)::int n from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1 group by t.id`, [season.id]);
    assert.ok(sizes.length === 32 && sizes.every(r => r.n === 3), 'thirty-two teams of three');
    const divisions = await many(db.pool, `select c.name conference, d.name division, count(*)::int n from cpu_teams t join divisions d on d.id = t.division_id
      join conferences c on c.id = d.conference_id where t.season_id = $1 group by 1, 2`, [season.id]);
    assert.equal(divisions.length, 8);
    assert.ok(divisions.every(d => d.n === 4), 'four teams in every division');
    assert.equal(new Set(divisions.map(d => d.conference)).size, 2);

    // Every team: 24 matches, 12 at home, 24 different opponents, one home and one away each week on different nights.
    const sets = await many(db.pool, `select s.home_team_id h, s.away_team_id a, w.week_number week, s.scheduled_at, w.starts_at, w.ends_at,
        to_char(s.scheduled_at at time zone 'America/New_York', 'HH24:MI') et,
        ((s.scheduled_at at time zone 'America/New_York') - interval '12 hours')::date night
      from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1`, [season.id]);
    const teams = new Set(sets.flatMap(s => [s.h, s.a]));
    for (const t of teams) {
      const mine = sets.filter(s => s.h === t || s.a === t);
      assert.equal(mine.length, 24);
      assert.equal(mine.filter(s => s.h === t).length, 12);
      assert.equal(new Set(mine.map(s => (s.h === t ? s.a : s.h))).size, 24);
      for (let w = 1; w <= 12; w++) {
        const week = mine.filter(s => s.week === w);
        assert.equal(week.filter(s => s.h === t).length, 1);
        assert.equal(week.filter(s => s.a === t).length, 1);
      }
      const nights = mine.map(s => String(s.night));
      assert.equal(new Set(nights).size, nights.length, 'never twice in a night');
    }
    // Only Ultimate's late slots, one match at a time, and each match inside its own week.
    assert.ok(sets.every(s => ['23:30', '00:00', '00:30', '01:00', '01:30'].includes(s.et)), 'after Brawl’s 11:00 pm match');
    assert.equal(new Set(sets.map(s => +s.scheduled_at)).size, 384, 'one match at a time');
    assert.ok(sets.every(s => s.scheduled_at >= s.starts_at && s.scheduled_at <= s.ends_at));
    assert.ok(sets.filter(s => s.et === '01:30').length <= 4 * 12, 'no more than four 1:30 am matches a week');

    const pools = await many(db.pool, `select distinct stage_id from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1`, [season.id]);
    assert.equal(pools.length, 96, 'three home stages for each team, none shared');
    const owned = await many(db.pool, `select i.slug from item_ownerships o join items i on i.id = o.item_id where o.season_id = $1`, [season.id]);
    assert.equal(owned.length, 64);
    assert.ok(!owned.some(r => r.slug === 'smash-ball'), 'no team owns the Smash Ball');

    // The first match: the Smash Ball with no owner, Ultimate's fighter kinds, a Mii build's own ID.
    const first = await one(db.pool, `select id, scheduled_at from sets where season_id = $1 order by scheduled_at limit 1`, [season.id]);
    const runner = await registerRunner(db.pool, { name: 'ultimate-pc', gameId: 'ultimate', host: 't', runtimeBuild: 'eden', gameImageSha256: 'x' });
    const r = await one(db.pool, 'select * from runners where id = $1', [runner.id]);
    let now = new Date(+first.scheduled_at - 60_000);
    await tick(db.pool, now);
    const settings = await jobSettings(db.pool, first.id);
    const items = new Map(settings.items.map((i: any) => [i.slug, i]));
    assert.equal(items.size, 5, 'two items from each team and the Smash Ball');
    assert.equal(items.get('smash-ball')?.internal_id, 104, 'ITEM_KIND_SMASHBALL');
    assert.equal(items.get('smash-ball')?.owner, null);
    assert.ok(Object.values<any>(settings.ports).every(p => Number.isInteger(p.characterInternalId)));
    const ids = (await many(db.pool, `select internal_id from characters where game_id = 'ultimate'`)).map(c => c.internal_id);
    assert.ok([1001, 1002, 1011, 1012, 1021, 1022, 1023, 0x48, 0x49, 0x4A].every(id => ids.includes(id)), 'all ten Miis are fighters');

    // An Assist Trophy that leaves items comes out only with all of them on the match's list.
    await seedSummons(db.pool);
    const things = await many(db.pool, `select id, slug, kind from items where game_id = 'ultimate'`), id = (slug: string) => things.find(t => t.slug === slug)!.id as string;
    const comes = async (items: string[]) => new Set((await matchSummons(db.pool, { id: season.id, game_id: 'ultimate', config: { summons: { assist: { on: true, each: null, leftOut: [] } } } },
      Object.keys(BRINGS.ultimate!).map(slug => ({ id: id(slug), kind: 'assist', owner: 'home' as const })), undefined, 1, () => 0, [], items.map(id))).map(o => `${o.owner} ${things.find(t => t.id === o.id)!.slug}`));
    const few = await comes([]), rich = await comes([...new Set(Object.values(BRINGS.ultimate!).flat())]);
    for (const who of Object.keys(BRINGS.ultimate!)) assert.deepEqual([[...few].some(o => o.endsWith(` ${who}`)), rich.has(`home ${who}`)], [false, true], who);
    assert.deepEqual(['home', 'away'].map(side => [...few].filter(o => o.startsWith(side)).length), [1, 1], 'both teams still have one');

    // A negative trait goes only to a PC whose mod can give it. Until then the match waits.
    const locked = (await one(db.pool, 'select spirits from set_locked_settings where set_id = $1', [first.id])).spirits;
    const lock = (spirits: object) => db.pool.query('update set_locked_settings set spirits = $2 where set_id = $1', [first.id, JSON.stringify(spirits)]);
    await lock({ [Object.values<any>(settings.ports)[0]!.fighterId]: { id: 1, level: 1, supports: [10001] } });
    assert.equal((await tx(db.pool, c => claim(c, r, now))).kind, 'idle', 'a PC from before negative traits');
    assert.equal((await tx(db.pool, c => claim(c, r, now, null, ['ultimate'], [10002]))).kind, 'idle', 'another trait');
    assert.equal((await tx(db.pool, c => claim(c, r, now, null, ['ultimate'], [10001])) as any).job.set_id, first.id);
    await db.pool.query(`update runner_jobs set status = 'queued', runner_id = null, claimed_at = null where set_id = $1`, [first.id]);
    await lock({ [Object.values<any>(settings.ports)[0]!.fighterId]: { id: 1, level: 1, supports: [2, 3, 4, 5] } });
    assert.equal((await tx(db.pool, c => claim(c, r, now))).kind, 'idle', 'an app from when 3 extra traits were the most');
    assert.equal((await one(db.pool, 'select error from runner_jobs where set_id = $1', [first.id])).error, 'The match PC needs a newer app for more than 3 extra traits');
    assert.equal((await tx(db.pool, c => claim(c, r, now, null, ['ultimate'], [])) as any).job.set_id, first.id);
    await lock(locked);

    // Play the match: three games, pairs AB, BC, CA, all three even after a sweep. The result reaches the standings.
    const rand = rng(5);
    for (let n = 1; ; n++) {
      const job: any = await tx(db.pool, c => claim(c, r, now));
      if (job.kind === 'idle') break;
      assert.equal(job.set.gamesPlayed.length, n - 1);
      const ports = Object.values<any>(job.ports);
      assert.equal(ports.length, 4, 'two against two');
      const side = (team: string) => ports.filter(p => p.team === team).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
      await tx(db.pool, c => logEvent(c, r, job.job.id, 'game_started', { game: n }, now));
      const g = mockGame(side('home'), side('away'), rand);
      await tx(db.pool, c => completeGameFromLines(c, r, job.job.id, { gameNumber: n, stageId: job.stagePoolByGame[n][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, now));
      now = new Date(+now + 7 * 60_000);
    }
    const done = await one(db.pool, `select status, home_team_id, away_team_id, winner_team_id, (select count(*)::int from match_games where set_id = s.id) games from sets s where id = $1`, [first.id]);
    assert.equal(done.status, 'complete');
    assert.equal(done.games, 3, 'all three games');
    const table = await computeStandings(db.pool, season.id, 1);
    const winner = table.find(t => t.id === done.winner_team_id)!, loser = table.find(t => t.id === (done.winner_team_id === done.home_team_id ? done.away_team_id : done.home_team_id))!;
    assert.deepEqual([winner.wins, loser.losses, winner.gamesWon + loser.gamesWon], [1, 1, 3]);
    const points = await one(db.pool, `select count(distinct fighter_id)::int n from fighter_set_points where set_id = $1`, [first.id]);
    assert.equal(points.n, 6, 'all six fighters scored');
  } finally {
    await db.drop();
  }
});

test('an admin can start an Ultimate season in the app, and copy it', { timeout: 300_000 }, async () => {
  const { newSeason } = await import('../src/services/tools.js');
  const db = await freshDb();
  try {
    const by = { id: null, now: new Date('2026-12-21T12:00:00Z') };
    const { id } = await tx(db.pool, c => newSeason(c, by, { name: 'Ultimate Season 1', startsOn: '2027-01-06', gameId: 'ultimate' }));
    const counts = async (season: string) => one(db.pool, `select se.game_id, se.playoff_rounds, (select count(*)::int from cpu_teams where season_id = se.id) teams,
        (select count(*)::int from sets where season_id = se.id) sets, (select count(*)::int from divisions d join conferences c on c.id = d.conference_id where c.season_id = se.id) divisions,
        (select count(*)::int from sets where season_id = se.id and to_char(scheduled_at at time zone 'America/New_York', 'HH24:MI') not in ('23:30','00:00','00:30','01:00','01:30')) early
      from seasons se where se.id = $1`, [season]);
    assert.deepEqual(await counts(id), { game_id: 'ultimate', playoff_rounds: 3, teams: 32, sets: 384, divisions: 8, early: 0 });
    const copy = await tx(db.pool, c => newSeason(c, by, { name: 'Ultimate Season 2', startsOn: '2027-06-02', fromSeason: id }));
    assert.deepEqual(await counts(copy.id), { game_id: 'ultimate', playoff_rounds: 3, teams: 32, sets: 384, divisions: 8, early: 0 });
  } finally {
    await db.drop();
  }
});
