// Lets the computer owners of a manager season act (docs/manager-mode.md, step M.7). Each gets its own week view, and what it decides goes
// through the same calls as everyone's.

import type pg from 'pg';
import { HttpError, many, tx, type Db } from '../db.js';
import { decideTrades, decideWeek, type OwnView } from '../domain/computerOwner.js';
import { answerTrade } from './managerTrades.js';
import { saveWeekIn, weekView } from './managerView.js';

/** Runs `f`, and takes back what it did if it fails: a computer's mistake must never hold up a match. */
async function safely(db: Db, what: string, f: () => Promise<unknown>) {
  await db.query('savepoint computer');
  try { await f(); await db.query('release savepoint computer'); } catch (e: any) {
    await db.query('rollback to savepoint computer');
    console.error(`computer owner, ${what}: ${e instanceof HttpError ? e.code : e?.message}`); // never what it had chosen
  }
}

/** The computers' plans and match choices for a week, made just before it locks. `at` is still before the lock. */
export async function computerWeeks(db: Db, leagueId: string, week: number, at: Date) {
  for (const { id } of await many(db, 'select id from fantasy_teams where league_id = $1 and computer order by seat', [leagueId])) {
    await safely(db, `week ${week}`, async () => saveWeekIn(db, id, decideWeek(await weekView(db, id, week, at) as unknown as OwnView), at));
  }
}

/** Computers answer their offers at once. */
export async function computerTrades(pool: pg.Pool, leagueId: string, now: Date) {
  const ids = (await many(pool, `select distinct t.id from fantasy_teams t join manager_trades o on o.to_id = t.id and o.status = 'offered' where t.league_id = $1 and t.computer`, [leagueId])).map(t => t.id);
  for (const id of ids) await tx(pool, async c => {
    for (const d of decideTrades(await weekView(c, id, null, now) as unknown as OwnView)) await safely(c, 'trade', () => answerTrade(c, id, d.trade, d.accept ? 'accept' : 'reject', now));
  });
}
