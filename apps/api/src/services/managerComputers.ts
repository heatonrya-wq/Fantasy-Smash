// Lets the computer owners of a manager season act (docs/manager-mode.md, step M.7). Each gets its own week view, and what it decides goes
// through the same calls as everyone's.

import type pg from 'pg';
import { HttpError, many, tx, type Db } from '../db.js';
import { decideOffers, decideTrades, decideWeek, type OwnView } from '../domain/computerOwner.js';
import { chooseTraits } from '../domain/computerTraits.js';
import { mindOf } from './aiOwners.js';
import { sayInTrade, sayUnanswered } from './aiTalk.js';
import { answerTrade, offerTrade } from './managerTrades.js';
import { saveWeekIn, weekView } from './managerView.js';
import { ownedBy } from './managerWeek.js';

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
  for (const { id } of await many(db, `select id from fantasy_teams where league_id = $1 and computer and not exists (select 1 from ai_owners a where a.fantasy_team_id = fantasy_teams.id and a.kind = 'claude') order by seat`, [leagueId])) {
    await safely(db, `week ${week}`, async () => {
      const view = await weekView(db, id, week, at) as any, mind = await mindOf(db, id, at), { spirits } = await ownedBy(db, id, week);
      await saveWeekIn(db, id, { ...decideWeek(view as OwnView, mind), ...(spirits ? { traits: chooseTraits(mind?.character.slug, view.yours.fighters, view.plan.traits ?? [], view.yours.traits ?? [], spirits) } : {}) }, at);
    });
  }
}

/** Computers answer their offers at once. */
export const computerTrades = (pool: pg.Pool, leagueId: string, now: Date) => tx(pool, c => answerAll(c, leagueId, now));
async function answerAll(db: Db, leagueId: string, now: Date) {
  const ids = (await many(db, `select distinct t.id from fantasy_teams t join manager_trades o on o.to_id = t.id and o.status = 'offered' where t.league_id = $1 and t.computer and not exists (select 1 from ai_owners a where a.fantasy_team_id = t.id and a.kind = 'claude')`, [leagueId])).map(t => t.id);
  for (const id of ids) for (const d of decideTrades(await weekView(db, id, null, now) as unknown as OwnView, await mindOf(db, id, now))) await safely(db, 'trade', () => answerTrade(db, id, d.trade, d.accept ? 'accept' : 'reject', now));
}

const DAY = 86_400_000;
/** When a week is over, computers with a character make their offers for the next one, and other computers answer them. Mr. Finley only asks those who have just lost, and only for a day. */
export async function computerOffers(db: Db, leagueId: string, week: number, now: Date) {
  await safely(db, 'offers', async () => {
    await sayUnanswered(db, leagueId, now);
    const lost = new Set((await many(db, `select distinct t.id from sets s join season_weeks w on w.id = s.week_id join cpu_teams c on c.id in (s.home_team_id, s.away_team_id) and c.id <> s.winner_team_id join fantasy_teams t on t.league_id = $1 and t.seat = c.seat
      where c.season_id = s.season_id and s.season_id = (select season_id from leagues where id = $1) and w.week_number = $2 and s.status = 'complete' and s.kind <> 'exhibition'`, [leagueId, week])).map(t => t.id));
    for (const { id } of await many(db, `select fantasy_team_id id from ai_owners where league_id = $1 and kind = 'computer' order by fantasy_team_id`, [leagueId])) await safely(db, 'offer', async () => {
      const mind = await mindOf(db, id, now), view = await weekView(db, id, null, now) as unknown as OwnView, shark = mind?.character.slug === 'shark';
      if (!mind) return;
      for (const o of decideOffers(shark ? { ...view, owners: view.owners.filter(x => x.owner === id || lost.has(x.owner)) } : view, mind)) await safely(db, 'offer', async () => {
        const { id: trade } = await offerTrade(db, id, { ...o, until: new Date(+now + (shark ? 1 : 3) * DAY) }, now);
        await sayInTrade(db, { id: trade, from_id: id, to_id: o.to, gives: o.gives, gets: o.gets }, 'offering', now);
      });
      await answerAll(db, leagueId, now);
    });
  });
}
