// Admin corrections to results and scoring (B.18). Everything that follows from a result is worked out again:
// fighter points, standings, predictions, fantasy matchups and playoff pairs, also for weeks that were already final.

import { isDeepStrictEqual } from 'node:util';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { V1_SET_WIN_BONUS, V1_WEIGHTS } from '../domain/scoring.js';
import { predictionPayout } from '../domain/voting.js';
import { only, openSeason, record, setOf, undoers, unlock, type Change, type Editor } from './admin.js';
import { fantasyPlayoffPairs, scoreLeagueWeek } from './fantasy.js';
import { computeStandings, clinches, oddsForSet, roundTeams, rulesetFor, scoreSet, snapshotStandings } from './matches.js';
import { refundPredictions } from './predictions.js';
import { saveWeekPoints } from './tick.js';

const COUNTS = ['kos', 'ko_assists', 'stocks_lost', 'sds', 'team_kills', 'stocks_remaining', 'spike_kos', 'item_kos'];
const DAMAGE = ['damage_dealt', 'damage_to_partner'];
const FLAGS = ['last_standing', 'shutout', 'comeback'];
const STATS = [...COUNTS, ...DAMAGE, ...FLAGS];
const statsOf = (l: any) => Object.fromEntries(STATS.map(k => [k, k === 'shutout' || k === 'comeback' ? !!l.extras?.[k] : l[k]]));

// Working things out again --------------------------------------------------------

/** Puts a drawn playoff round right after a result before it changed. Refuses if one of its matches would change and has started. */
async function redraw(db: Db, season: any, round: number) {
  const slots = await many(db, 'select * from playoff_bracket_slots where season_id = $1 and round = $2 order by slot', [season.id, round]);
  if (!slots.length) return;
  const pairs = await roundTeams(db, season.id, round);
  for (const [i, [hi, lo]] of pairs.entries()) {
    const set = await one(db, 'select * from sets where id = $1 for no key update', [slots[i].set_id]);
    if (isDeepStrictEqual([set.home_team_id, set.away_team_id].sort(), [hi, lo].sort())) continue;
    if (!['scheduled', 'voting', 'locked'].includes(set.status)) throw new HttpError(409, 'next_round_played');
    await unlock(db, set);
    await refundPredictions(db, set.id);
    await db.query('update sets set home_team_id = $2, away_team_id = $3 where id = $1', [set.id, hi, lo]);
    await db.query('update playoff_bracket_slots set cpu_team_id = $2 where set_id = $1', [set.id, hi]);
  }
}

/** Everything that depends on the results of a week, from that week on. */
export async function recalculate(db: Db, seasonId: string, fromWeek: number) {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const final: number[] = (await many(db, 'select week_number from season_weeks where season_id = $1 and finalized_at is not null and week_number >= $2 order by week_number', [seasonId, fromWeek])).map(w => w.week_number);
  for (const week of final.filter(w => w <= season.regular_weeks)) {
    await snapshotStandings(db, seasonId, week);
    await saveWeekPoints(db, seasonId, week);
  }
  const drawn = await many(db, 'select cpu_team_id from playoff_bracket_slots where season_id = $1 and round = 0 order by seed', [seasonId]);
  if (drawn.length && fromWeek <= season.regular_weeks) {
    const { order } = await clinches(db, seasonId, await computeStandings(db, seasonId, season.regular_weeks), season.regular_weeks);
    if (!isDeepStrictEqual(order, drawn.map(s => s.cpu_team_id))) {
      for (const [i, t] of order.entries()) await db.query('update playoff_bracket_slots set cpu_team_id = $3 where season_id = $1 and round = 0 and seed = $2', [seasonId, i + 1, t]);
      for (let round = 1; round <= season.playoff_rounds; round++) await redraw(db, season, round);
    }
  } else if (drawn.length) await redraw(db, season, fromWeek - season.regular_weeks + 1);
  for (const l of await many(db, `select * from leagues where season_id = $1 and status in ('active','playoffs','complete') and not manager`, [seasonId])) await recalculateLeague(db, l, fromWeek);
}

/** Scores a league's finished weeks again. Its playoff pairs follow if the results behind them changed. */
export async function recalculateLeague(db: Db, l: any, fromWeek: number) {
  const last = l.regular_weeks + (l.playoff_teams === 0 ? 0 : l.playoff_teams === 2 ? 1 : 2);
  const weeks: number[] = (await many(db, 'select week_number from season_weeks where season_id = $1 and finalized_at is not null and week_number >= $2 and week_number <= $3 order by week_number', [l.season_id, fromWeek, last])).map(w => w.week_number);
  for (const week of weeks) {
    const pairs = () => (week >= l.regular_weeks ? fantasyPlayoffPairs(db, l, week) : Promise.resolve([]));
    const before = await pairs();
    await scoreLeagueWeek(db, l.id, week);
    const after = await pairs();
    if (isDeepStrictEqual(before, after)) continue;
    await db.query(`delete from fantasy_matchups where league_id = $1 and week_number = $2 and kind = 'playoff'`, [l.id, week + 1]);
    for (const [h, a] of after) await db.query(`insert into fantasy_matchups (league_id, week_number, kind, home_team_id, away_team_id) values ($1,$2,'playoff',$3,$4)`, [l.id, week + 1, h, a]);
  }
}

/** Pays predictions again after a match got a different winner. */
async function settleAgain(db: Db, seasonId: string, setId: string) {
  const s = await one(db, 'select * from sets where id = $1', [setId]);
  const done = await many(db, `select * from predictions where set_id = $1 and status in ('won','lost')`, [setId]);
  if (!done.length) return;
  const odds = await oddsForSet(db, setId);
  for (const p of done) {
    const won = p.pick_team_id === s.winner_team_id, payout = predictionPayout(p.stake, p.pick_team_id === s.home_team_id ? odds.home : odds.away, won), delta = payout - (p.payout ?? 0);
    if (!delta) continue;
    await db.query('update predictions set status = $2, payout = $3 where id = $1', [p.id, won ? 'won' : 'lost', payout]);
    await db.query('update prediction_balances set balance = balance + $3 where user_id = $1 and season_id = $2', [p.user_id, seasonId, delta]);
    await db.query(`insert into prediction_ledger (user_id, season_id, delta, reason, ref_id) values ($1,$2,$3,'payout',$4)`, [p.user_id, seasonId, delta, p.id]);
  }
}

// Match results ------------------------------------------------------------------------

async function resultOf(db: Db, setId: string) {
  const s = await one(db, 'select * from sets where id = $1', [setId]);
  const games = await many(db, 'select id, winner_team_id from match_games where set_id = $1 order by game_number', [setId]);
  const lines = await many(db, 'select * from game_stat_lines where game_id = any($1) order by game_id, fighter_id', [games.map(g => g.id)]);
  return {
    score: s.status === 'complete' ? [s.home_games_won, s.away_games_won] as number[] : null,
    games: Object.fromEntries(games.map(g => [g.id, { winnerTeamId: g.winner_team_id as string, lines: Object.fromEntries(lines.filter(l => l.game_id === g.id).map(l => [l.fighter_id, statsOf(l)])) }])) as Record<string, { winnerTeamId: string; lines: Record<string, any> }>,
  };
}

/**
 * Corrects a finished match: who won each game, any fighter's stats, or the final score. A match that hasn't started can be given
 * a score too, such as for a forfeit. It then earns no fighter points, because no games were played.
 */
export async function correctResult(db: Db, by: Editor, setId: string, input: any): Promise<Change> {
  const { season, set } = await setOf(db, setId), before = await resultOf(db, setId);
  const bad = (code = 'bad_result'): never => { throw new HttpError(400, code); };
  if (set.status === 'void') throw new HttpError(409, 'match_cancelled');
  if (set.status === 'live') throw new HttpError(409, 'match_is_live');
  if (set.status === 'complete' && input.score === null) return clearResult(db, by, season, set, before);
  const ls = await maybe(db, 'select home_fighters from set_locked_settings where set_id = $1', [setId]);
  let recount = false;
  for (const [gameId, change] of Object.entries<any>(input.games ?? {})) {
    const game = Object.hasOwn(before.games, gameId) ? before.games[gameId]! : bad();
    const winner = change?.winnerTeamId ?? game.winnerTeamId;
    if (![set.home_team_id, set.away_team_id].includes(winner)) bad('bad_teams');
    const turned = winner !== game.winnerTeamId;
    if (turned) {
      recount = true;
      await db.query('update match_games set winner_team_id = $2 where id = $1', [gameId, winner]);
      // Shutouts and comebacks belong to the winners, so they go unless they're set again.
      await db.query(`update game_stat_lines set game_win = (fighter_id::text = any($2)) = $3, extras = extras || '{"shutout": false, "comeback": false}' where game_id = $1`, [gameId, ls!.home_fighters, winner === set.home_team_id]);
    }
    for (const [fighter, stats] of Object.entries<any>(change?.lines ?? {})) {
      if (!Object.hasOwn(game.lines, fighter) || typeof stats !== 'object' || !stats) bad();
      for (const [k, v] of Object.entries<any>(stats)) {
        const ok = COUNTS.includes(k) ? Number.isInteger(v) && v >= 0 && v <= 99 : DAMAGE.includes(k) ? typeof v === 'number' && v >= 0 && v <= 99_999 : FLAGS.includes(k) && typeof v === 'boolean';
        if (!ok) bad('bad_stat');
      }
      const next = { ...game.lines[fighter], ...(turned ? { shutout: false, comeback: false } : {}), ...stats };
      if (!turned && isDeepStrictEqual(next, game.lines[fighter])) continue;
      const cols = STATS.filter(k => k !== 'shutout' && k !== 'comeback');
      await db.query(`update game_stat_lines set ${cols.map((k, i) => `${k} = $${i + 4}`).join(', ')}, extras = extras || $3, source = 'manual' where game_id = $1 and fighter_id = $2`,
        [gameId, fighter, { shutout: next.shutout, comeback: next.comeback }, ...cols.map(k => next[k])]);
    }
  }
  let score: number[] | null = input.score ?? null;
  if (!score && recount) {
    const wins = (team: string) => one(db, 'select count(*)::int n from match_games where set_id = $1 and winner_team_id = $2', [setId, team]).then(r => r.n as number);
    score = [await wins(set.home_team_id), await wins(set.away_team_id)];
  }
  score ??= before.score;
  const need = Math.ceil(set.best_of / 2);
  if (!Array.isArray(score) || score.length !== 2 || score.some(n => !Number.isInteger(n) || n < 0 || n > need)) bad('bad_score');
  if (score![0] === score![1]) throw new HttpError(409, 'match_needs_winner');
  if (!before.score) await unlock(db, set);
  const winner = score![0]! > score![1]! ? set.home_team_id : set.away_team_id;
  await db.query(`update sets set home_games_won = $2, away_games_won = $3, winner_team_id = $4, status = 'complete', completed_at = coalesce(completed_at, $5) where id = $1`, [setId, score![0], score![1], winner, season.test_now ?? by.now]);
  if (Object.keys(before.games).length) await scoreSet(db, setId);
  if (winner !== set.winner_team_id) await settleAgain(db, season.id, setId);
  await recalculate(db, season.id, set.week_number);
  const after = await resultOf(db, setId);
  // The history keeps only what changed.
  const games = Object.keys(before.games).filter(g => !isDeepStrictEqual(before.games[g], after.games[g]));
  const part = (r: typeof before) => ({ ...(isDeepStrictEqual(before.score, after.score) ? {} : { score: r.score }), ...(games.length ? { games: only(r.games, games) } : {}) });
  return record(db, by, season.id, 'set.result', 'sets', setId, part(before), part(after));
}

/** Undoes a score that was given to a match nobody had played. */
async function clearResult(db: Db, by: Editor, season: any, set: any, before: any): Promise<Change> {
  if (Object.keys(before.games).length) throw new HttpError(409, 'match_was_played');
  if (set.finalized_at) throw new HttpError(409, 'week_final');
  await db.query(`update sets set home_games_won = 0, away_games_won = 0, winner_team_id = null, completed_at = null, status = 'scheduled' where id = $1`, [set.id]);
  return record(db, by, season.id, 'set.result', 'sets', set.id, { score: before.score }, { score: null });
}
undoers['set.result'] = async (db, by, c, still) => {
  const now = await resultOf(db, c.entity_id);
  still({ score: now.score, games: only(now.games, Object.keys(c.after.games ?? {})) });
  return correctResult(db, by, c.entity_id, c.before);
};

// Points for each stat -------------------------------------------------------------------------

const scoringOf = async (db: Db, season: any) => { const r = await rulesetFor(db, season.config, season.game_id); return { weights: { ...V1_WEIGHTS, ...r.weights } as Record<string, number>, setWinBonus: (r.set_win_bonus ?? V1_SET_WIN_BONUS) as number, rulesetId: r.id as string }; };

/** Changes what each stat is worth, from the next match on, or for the whole season with `wholeSeason`. */
export async function setScoring(db: Db, by: Editor, seasonId: string, input: any): Promise<Change> {
  const season = await openSeason(db, seasonId), old = await scoringOf(db, season);
  const weights: any = { ...old.weights, ...input.weights }, setWinBonus = input.setWinBonus ?? old.setWinBonus;
  for (const [k, v] of [...Object.entries(weights), ['setWinBonus', setWinBonus]]) if ((k !== 'setWinBonus' && !(k as string in V1_WEIGHTS)) || typeof v !== 'number' || Math.abs(v) > 100 || !Number.isInteger(Math.round(v * 1e6) / 1e4)) throw new HttpError(400, 'bad_points', k as string);
  const changed = Object.keys(weights).filter(k => weights[k] !== old.weights[k]), bonus = setWinBonus !== old.setWinBonus;
  // Older matches may still have the points of an earlier change, so a whole-season recalculation can be wanted on its own.
  if (!changed.length && !bonus && !input.wholeSeason) return { id: null };
  if (changed.length || bonus) {
    // A season that never chose a version would move to the new one, so it is tied to the one it uses now.
    await db.query(`update seasons set config = config || jsonb_build_object('scoringRulesetId', (select id from scoring_rulesets r where r.game_id = seasons.game_id or r.game_id is null order by r.version desc limit 1))
      where game_id = $1 and config->>'scoringRulesetId' is null`, [season.game_id]);
    const { version } = await one(db, 'select coalesce(max(version), 0)::int + 1 as version from scoring_rulesets');
    const r = await one(db, 'insert into scoring_rulesets (game_id, name, version, weights, set_win_bonus) values ($1,$2,$3,$4,$5) returning id', [season.game_id, `v${version}`, version, weights, setWinBonus]);
    await db.query('update seasons set config = config || $2::jsonb where id = $1', [seasonId, { scoringRulesetId: r.id }]);
  }
  if (input.wholeSeason) {
    for (const s of await many(db, `select s.id from sets s where s.season_id = $1 and s.status = 'complete' and s.kind <> 'exhibition' and exists (select 1 from match_games g where g.set_id = s.id)`, [seasonId])) await scoreSet(db, s.id, true);
    await recalculate(db, seasonId, 1);
  }
  const part = (s: { weights: any; setWinBonus: number }) => ({ ...(changed.length ? { weights: only(s.weights, changed) } : {}), ...(bonus ? { setWinBonus: s.setWinBonus } : {}), wholeSeason: !!input.wholeSeason });
  const before = part(old), after = part({ weights, setWinBonus });
  return record(db, by, seasonId, 'season.scoring', 'seasons', seasonId, changed.length || bonus ? before : { wholeSeason: false }, after);
}
undoers['season.scoring'] = async (db, by, c, still) => {
  if (!c.after.weights && c.after.setWinBonus === undefined) throw new HttpError(409, 'cannot_undo');
  const now = await scoringOf(db, await one(db, 'select * from seasons where id = $1', [c.entity_id]));
  still({ weights: only(now.weights, Object.keys(c.after.weights ?? {})), setWinBonus: now.setWinBonus, wholeSeason: c.after.wholeSeason });
  return setScoring(db, by, c.entity_id, c.before);
};
