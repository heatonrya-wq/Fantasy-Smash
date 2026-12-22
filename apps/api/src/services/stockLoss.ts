// Losing a stock stopped costing points on December 22, 2026: a fighter already misses the point for each stock left.

import { many, maybe, one, type Db } from '../db.js';
import { V1_WEIGHTS } from '../domain/scoring.js';
import type { Editor } from './admin.js';
import { rulesetFor } from './matches.js';
import { setScoring } from './results.js';

/** Moves a season to the new rule, past matches included. Returns false if it already has it, or if someone has chosen these points since. */
export async function freeStockLoss(db: Db, by: Editor, seasonId: string): Promise<boolean> {
  if (await maybe(db, `select 1 from audit_log where season_id = $1 and action = 'season.scoring' and after->'weights' ? 'stock_lost' limit 1`, [seasonId])) return false;
  const season = await one(db, 'select config, game_id from seasons where id = $1', [seasonId]);
  if ((await rulesetFor(db, season.config, season.game_id)).weights.stock_lost !== -1) return false;
  await setScoring(db, by, seasonId, { weights: { stock_lost: 0 }, wholeSeason: true });
  return true;
}

/** New seasons use the newest version that fits their game. Call this after every season has moved, so none loses points of its own. */
export async function freeStockLossForNewSeasons(db: Db) {
  const newest = await many(db, `select distinct on (game_id) game_id, weights, set_win_bonus from scoring_rulesets order by game_id, version desc`);
  if (newest.find(r => r.game_id === null)?.weights.stock_lost !== -1) return;
  // Seasons that never chose a version have just been tied to one by setScoring. This covers any that were skipped.
  await db.query(`update seasons s set config = config || jsonb_build_object('scoringRulesetId', (select id from scoring_rulesets r where r.game_id = s.game_id or r.game_id is null order by r.version desc limit 1))
    where config->>'scoringRulesetId' is null`);
  const { version } = await one(db, 'select max(version)::int + 1 as version from scoring_rulesets'), old = newest.find(r => r.game_id === null)!;
  await db.query('insert into scoring_rulesets (game_id, name, version, weights, set_win_bonus) values (null, $1, $2, $3, $4)', [`v${version}`, version, { ...V1_WEIGHTS, ...old.weights, stock_lost: 0 }, old.set_win_bonus]);
}
