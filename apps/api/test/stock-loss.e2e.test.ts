// Losing a stock became free on December 22, 2026: seasons made before move once, past matches included. Needs the test Postgres.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { rulesetFor, scoreSet } from '../src/services/matches.js';
import { setScoring } from '../src/services/results.js';
import { createSeason, setupSeason } from '../src/services/season.js';
import { freeStockLoss, freeStockLossForNewSeasons } from '../src/services/stockLoss.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

const by = { id: null, now: new Date('2026-12-22T12:00:00Z') };

test('older seasons stop losing points for stocks, once, and new ones start that way', { timeout: 120_000 }, async () => {
  const db = await freshDb();
  try {
    await db.pool.query(`update scoring_rulesets set weights = weights || '{"stock_lost": -1}'`); // as it was before
    const make = (number: number) => tx(db.pool, async c => {
      const s = await createSeason(c, { gameId: 'melee', number, name: `Season ${number}`, startsOn: '2027-01-06' });
      await setupSeason(c, s.id, scheduleFile(), TEAM_SPECS as any, { seed: 7, ...(number === 1 ? { conferenceNames: {}, divisionNames: {} } : {}) });
      return s;
    });
    const first = await make(1), second = await make(2);
    const set = await one(db.pool, 'select * from sets where season_id = $1 order by scheduled_at, id limit 1', [first.id]);
    const [home, away] = await Promise.all([set.home_team_id, set.away_team_id].map(async t => (await many(db.pool, 'select fighter_id from cpu_team_memberships where cpu_team_id = $1 and to_week is null', [t])).map(m => m.fighter_id)));
    await db.pool.query(`insert into set_locked_settings (set_id, stage_pool, item_ids, item_frequency, fighter_mods, home_fighters, away_fighters, rng_delay_frames, locked_at)
      values ($1, '{"games":{}}', '[]', 'medium', '{}', $2, $3, 0, now())`, [set.id, JSON.stringify(home), JSON.stringify(away)]);
    await db.pool.query(`update sets set status = 'complete', winner_team_id = home_team_id, home_games_won = 1 where id = $1`, [set.id]);
    const stage = await one(db.pool, `select id from stages where game_id = 'melee' limit 1`);
    const g = await one(db.pool, `insert into match_games (set_id, game_number, stage_id, status, winner_team_id) values ($1, 1, $2, 'complete', $3) returning id`, [set.id, stage.id, set.home_team_id]);
    await db.pool.query('insert into game_stat_lines (game_id, fighter_id, stocks_lost, sds, source) values ($1, $2, 4, 1, $3)', [g.id, away[0], "slp"]);
    const total = async () => (await one(db.pool, 'select total from fighter_set_points where set_id = $1', [set.id])).total;
    await tx(db.pool, c => scoreSet(c, set.id));
    assert.equal(await total(), -6);

    assert.equal(await tx(db.pool, c => freeStockLoss(c, by, first.id)), true);
    assert.equal(await tx(db.pool, c => freeStockLoss(c, by, second.id)), true);
    assert.equal(await total(), -2, 'only the self-destruct still costs points');
    await tx(db.pool, c => freeStockLossForNewSeasons(c));
    await tx(db.pool, c => freeStockLossForNewSeasons(c));
    assert.equal((await many(db.pool, 'select 1 from scoring_rulesets where game_id is null')).length, 2, 'one new version for new seasons');
    for (const game of ['melee', 'brawl']) assert.equal((await rulesetFor(db.pool as any, {} as any, game)).weights.stock_lost, 0, game);

    // An admin who gives them points again keeps that choice.
    await tx(db.pool, c => setScoring(c, by, second.id, { weights: { stock_lost: -1 } }));
    assert.equal(await tx(db.pool, c => freeStockLoss(c, by, second.id)), false);
    assert.equal(await tx(db.pool, c => freeStockLoss(c, by, first.id)), false);
  } finally {
    await db.drop();
  }
});
