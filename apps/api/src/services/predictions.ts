// Free prediction points: balance, picks, settlement.

import { HttpError, many, maybe, one, type Db } from '../db.js';
import { predictionPayout } from '../domain/voting.js';
import { oddsForSet } from './matches.js';

export const STARTING_BALANCE = 1000;

export async function balance(db: Db, userId: string, seasonId: string) {
  const b = await maybe(db, 'select balance from prediction_balances where user_id = $1 and season_id = $2', [userId, seasonId]);
  if (b) return b.balance;
  await db.query('insert into prediction_balances values ($1,$2,$3) on conflict do nothing', [userId, seasonId, STARTING_BALANCE]);
  await db.query(`insert into prediction_ledger (user_id, season_id, delta, reason) values ($1,$2,$3,'grant')`, [userId, seasonId, STARTING_BALANCE]);
  return STARTING_BALANCE;
}

export async function predict(db: Db, userId: string, setId: string, teamId: string, stake: number, now: Date) {
  const s = await one(db, 'select * from sets where id = $1', [setId]);
  if (!['scheduled', 'voting'].includes(s.status) || now >= s.scheduled_at) throw new HttpError(409, 'predictions_closed');
  if (![s.home_team_id, s.away_team_id].includes(teamId)) throw new HttpError(400, 'team_not_in_set');
  if (!Number.isInteger(stake) || stake <= 0) throw new HttpError(400, 'bad_stake');
  const bal = await balance(db, userId, s.season_id);
  if (stake > bal) throw new HttpError(409, 'insufficient_points');
  const p = await one(db, `insert into predictions (user_id, set_id, pick_team_id, stake, status) values ($1,$2,$3,$4,'open')
    on conflict (user_id, set_id) do nothing returning *`, [userId, setId, teamId, stake]).catch(() => { throw new HttpError(409, 'already_predicted'); });
  await db.query('update prediction_balances set balance = balance - $3 where user_id = $1 and season_id = $2', [userId, s.season_id, stake]);
  await db.query(`insert into prediction_ledger (user_id, season_id, delta, reason, ref_id) values ($1,$2,$3,'stake',$4)`, [userId, s.season_id, -stake, p.id]);
  return p;
}

export async function settleSet(db: Db, setId: string) {
  const s = await one(db, 'select * from sets where id = $1', [setId]);
  if (s.status !== 'complete' && s.status !== 'void') return 0;
  const odds = s.status === 'complete' ? await oddsForSet(db, setId) : null;
  const open = await many(db, `select * from predictions where set_id = $1 and status = 'open'`, [setId]);
  for (const p of open) {
    let status: string, payout: number;
    if (s.status === 'void') { status = 'refunded'; payout = p.stake; }
    else {
      const won = p.pick_team_id === s.winner_team_id;
      payout = predictionPayout(p.stake, p.pick_team_id === s.home_team_id ? odds!.home : odds!.away, won);
      status = won ? 'won' : 'lost';
    }
    await db.query('update predictions set status = $2, payout = $3 where id = $1', [p.id, status, payout]);
    if (payout > 0) {
      await db.query('update prediction_balances set balance = balance + $3 where user_id = $1 and season_id = $2', [p.user_id, s.season_id, payout]);
      await db.query('insert into prediction_ledger (user_id, season_id, delta, reason, ref_id) values ($1,$2,$3,$4,$5)', [p.user_id, s.season_id, payout, status === 'refunded' ? 'refund' : 'payout', p.id]);
    }
  }
  return open.length;
}

/** Returns every open stake on a set whose teams changed. The predictions go too, so people can pick again. */
export async function refundPredictions(db: Db, setId: string) {
  const open = await many(db, `delete from predictions p using sets s where p.set_id = $1 and p.status = 'open' and s.id = p.set_id returning p.*, s.season_id`, [setId]);
  for (const p of open) {
    await db.query('update prediction_balances set balance = balance + $3 where user_id = $1 and season_id = $2', [p.user_id, p.season_id, p.stake]);
    await db.query(`insert into prediction_ledger (user_id, season_id, delta, reason, ref_id) values ($1,$2,$3,'refund',$4)`, [p.user_id, p.season_id, p.stake, p.id]);
  }
}

export async function leaderboard(db: Db, seasonId: string, limit = 50) {
  return many(db, `select u.handle, b.balance from prediction_balances b join users u on u.id = b.user_id where b.season_id = $1 order by b.balance desc, u.handle limit $2`, [seasonId, limit]);
}
