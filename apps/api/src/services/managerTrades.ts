// Trades and claims between the owners of a manager season (docs/manager-mode.md, step M.4).
// A change counts from the first week that hasn't locked: a locked week already has its lineups written down.

import { HttpError, many, maybe, one, RuleError, type Db } from '../db.js';
import { processWaivers } from '../domain/voting.js';
import { record, type Editor } from './admin.js';
import { checkFloor } from './aiOwners.js';
import { namesOf, sayInTrade } from './aiTalk.js';
import { holdable } from './summons.js';
import { ownerRecords, ownersOut } from './managerSeason.js';
import { fightersLockAt, openWeekOf, ownedBy } from './managerWeek.js';
import { unseenCopies } from './spirits.js';

const ids = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 200 && v.every(x => typeof x === 'string') && new Set(v).size === v.length;
/** Locks the league, so a trade, a plan and a week's lock never overlap. */
const leagueOf = (db: Db, leagueId: string) => one(db, `select l.*, s.id sid, s.config, s.game_id, s.regular_weeks season_weeks from leagues l join seasons s on s.id = l.season_id where l.id = $1 and l.manager for update of l`, [leagueId]);
const ownerRow = (db: Db, ownerId: string) => one(db, 'select * from fantasy_teams where id = $1', [ownerId]);
const everything = async (db: Db, ownerId: string) => { const o = await ownedBy(db, ownerId); return { fighters: new Set(o.fighters), all: new Set([...o.fighters, ...o.items, ...o.pokemon, ...o.assists, ...Object.keys(o.spirits?.copies ?? {})]) }; };
const running = (l: any) => { if (!['active', 'playoffs'].includes(l.status)) throw new HttpError(409, 'rosters_closed'); };
/** Whoever is out of the playoffs has nothing left to play for, and could hand everything to a friend. */
async function bothIn(db: Db, l: any, ...owners: string[]) {
  const out = await ownersOut(db, l.sid);
  if (owners.some(o => out.has(o))) throw new HttpError(409, 'out_of_playoffs');
}
const deadline = async (db: Db, l: any) => fightersLockAt(db, { id: l.sid, deadline: l.trade_deadline_week });

/** Moves fighters and things. A null owner is the free pool. Every open offer with one of them dies. */
async function move(db: Db, leagueId: string, what: string[], from: string | null, to: string | null, via: 'trade' | 'claim' | 'admin', now: Date) {
  if (!what.length) return;
  const fighters = new Set((await many(db, 'select id from fighters where id::text = any($1)', [what])).map(f => f.id));
  // A spirit copy keeps its XP and only changes owner. It is never free, so nobody claims one.
  const copies = (await many(db, 'select id from spirit_copies where league_id = $1 and id::text = any($2)', [leagueId, what])).map(c => c.id as string);
  if (copies.length && (await db.query('update spirit_copies set fantasy_team_id = $3 where id = any($1) and fantasy_team_id = $2', [copies, from, to])).rowCount !== copies.length) throw new HttpError(409, 'changed_hands');
  for (const [table, column, list] of [['roster_entries', 'fighter_id', what.filter(x => fighters.has(x))], ['holdings', 'item_id', what.filter(x => !fighters.has(x) && !copies.includes(x))]] as const) {
    if (!list.length) continue;
    if (from) {
      const r = await db.query(`update ${table} set released_at = $4 where league_id = $1 and fantasy_team_id = $2 and ${column} = any($3) and released_at is null`, [leagueId, from, list, now]);
      if (r.rowCount !== list.length) throw new HttpError(409, 'changed_hands');
    }
    // roster_entries knows a claim as a waiver.
    if (to) await db.query(`insert into ${table} (league_id, fantasy_team_id, ${column}, acquired_via, acquired_at) select $1, $2, x, $4, $5 from unnest($3::uuid[]) x`, [leagueId, to, list, table === 'roster_entries' && via === 'claim' ? 'waiver' : via, now]);
  }
  await db.query(`update manager_trades set status = 'dead', answered_at = $3 where league_id = $1 and status = 'offered' and (gives ?| $2::text[] or gets ?| $2::text[])`, [leagueId, what, now]);
}

export async function offerTrade(db: Db, ownerId: string, input: any, now: Date) {
  const me = await ownerRow(db, ownerId), l = await leagueOf(db, me.league_id);
  running(l);
  const to = typeof input?.to === 'string' ? await maybe(db, 'select id from fantasy_teams where id::text = $1 and league_id = $2', [input.to, l.id]) : null;
  if (!to || to.id === me.id) throw new HttpError(400, 'bad_counterparty');
  await bothIn(db, l, me.id, to.id);
  const gives = input.gives ?? [], gets = input.gets ?? [];
  if (!ids(gives) || !ids(gets) || !(gives.length + gets.length)) throw new HttpError(400, 'empty_trade');
  const until = input.until == null ? null : new Date(input.until);
  if (until && !(+until > +now)) throw new HttpError(400, 'bad_until');
  const mine = await everything(db, me.id), theirs = await everything(db, to.id), unseen = await unseenCopies(db, l.id);
  // Another owner's trait that no match has shown reads the same as one that isn't there.
  const wrong = gives.find(x => !mine.all.has(x)) ?? gets.find(x => !theirs.all.has(x) || unseen.has(x));
  if (wrong) throw new HttpError(400, 'not_on_roster', wrong);
  // An offer would show it, and so would an accepted trade.
  if (gives.some(x => unseen.has(x))) throw new HttpError(409, 'not_shown_yet');
  await fightersMayMove(db, l, gives.filter(x => mine.fighters.has(x)).length, gets.filter(x => theirs.fighters.has(x)).length, now);
  await checkFloor(db, [me.id], me.id, gives, gets, now);
  return one(db, `insert into manager_trades (league_id, from_id, to_id, gives, gets, status, offered_at, until) values ($1,$2,$3,$4,$5,'offered',$6,$7) returning id, status`,
    [l.id, me.id, to.id, JSON.stringify(gives), JSON.stringify(gets), now, until]);
}
async function fightersMayMove(db: Db, l: any, out: number, back: number, now: Date) {
  if (out !== back) throw new HttpError(400, 'uneven_trade');
  const at = out ? await deadline(db, l) : null;
  if (at && now > at) throw new HttpError(409, 'fighters_locked');
}

export async function answerTrade(db: Db, ownerId: string, tradeId: string, action: 'accept' | 'reject' | 'cancel', now: Date) {
  const me = await ownerRow(db, ownerId), l = await leagueOf(db, me.league_id);
  // Someone else's offer reads the same as one that isn't there.
  const t = await maybe(db, 'select * from manager_trades where id::text = $1 and $2 in (from_id, to_id)', [tradeId, me.id]);
  if (!t) throw new HttpError(404, 'not_found');
  if (t.status !== 'offered' || (t.until && now >= t.until)) throw new HttpError(409, 'not_pending');
  if ((action === 'cancel' ? t.from_id : t.to_id) !== me.id) throw new HttpError(403, 'not_your_trade');
  if (action !== 'accept') {
    const status = action === 'cancel' ? 'cancelled' : 'rejected';
    await db.query('update manager_trades set status = $2, answered_at = $3 where id = $1', [t.id, status, now]);
    if (action === 'reject') { await sayInTrade(db, t as any, 'refusing', now); await sayInTrade(db, t as any, 'refused', now); }
    return { id: t.id, status };
  }
  running(l);
  await bothIn(db, l, t.from_id, t.to_id);
  const { fighters } = await everything(db, t.from_id), other = await everything(db, t.to_id);
  await fightersMayMove(db, l, t.gives.filter((x: string) => fighters.has(x)).length, t.gets.filter((x: string) => other.fighters.has(x)).length, now);
  await checkFloor(db, [t.from_id, t.to_id], t.from_id, t.gives, t.gets, now);
  const week = await openWeekOf(db, l.id, now);
  await db.query(`update manager_trades set status = 'accepted', answered_at = $2, from_week = $3 where id = $1`, [t.id, now, week]);
  await move(db, l.id, t.gives, t.from_id, t.to_id, 'trade', now);
  await move(db, l.id, t.gets, t.to_id, t.from_id, 'trade', now);
  await sayInTrade(db, t as any, 'accepting', now);
  return { id: t.id, status: 'accepted', fromWeek: week };
}

/** Why a trade can't be undone as things stand, for the admin, or null. What was traded on goes back in turn, the newest trade first. */
async function undoStop(db: Db, t: any): Promise<string | null> {
  const a = await everything(db, t.from_id), b = await everything(db, t.to_id), name = await namesOf(db, [...t.gives, ...t.gets]), called = (x: string) => name.get(x) ?? 'Something in it';
  const later = await many(db, `select gives, gets, answered_at > $3 after from manager_trades where league_id = $1 and id <> $2 and status = 'accepted' and answered_at >= $3 and (gives ?| $4::text[] or gets ?| $4::text[]) order by answered_at desc`, [t.league_id, t.id, t.answered_at, [...t.gives, ...t.gets]]);
  const moved = (x: string) => later.some(o => o.gives.includes(x) || o.gets.includes(x));
  const passed = [...t.gives, ...t.gets].find((x: string) => later.some(o => o.after && (o.gives.includes(x) || o.gets.includes(x))));
  if (passed) return `${called(passed)} was traded again after this. Undo the later trade first`;
  for (const [list, who, has] of [[t.gives, t.to_id, b], [t.gets, t.from_id, a]] as const) for (const x of list) if (!has.all.has(x)) {
    if (moved(x)) return `${called(x)} was traded again after this. Undo the later trade first`;
    // Whoever gave it up got something else for it, so taking it back would leave somebody with too much.
    return `${called(x)} was ${await maybe(db, `select 1 from manager_claims where fantasy_team_id = $1 and drop_id::text = $2 and status = 'won'`, [who, x]) ? 'given up in a claim' : 'moved by an admin'} after this, so the trade can’t be undone`;
  }
  return null;
}

/** An admin takes an accepted trade back, also after the fighters' deadline and for owners who are out. Weeks that have locked stay as they are, so what was won
 *  with it stays won; it counts from the first week still open. A trait keeps the XP it got. The league's chat says so. */
export async function undoTrade(db: Db, by: Editor, tradeId: string, now: Date) {
  const found = await maybe(db, 'select league_id from manager_trades where id::text = $1', [tradeId]);
  if (!found) throw new HttpError(404, 'not_found');
  const l = await leagueOf(db, found.league_id), t = await one(db, 'select * from manager_trades where id::text = $1', [tradeId]);
  running(l);
  if (t.status !== 'accepted') throw new HttpError(409, 'cannot_undo');
  const stop = await undoStop(db, t);
  if (stop) throw new RuleError(409, 'changed_hands', stop);
  const week = await openWeekOf(db, l.id, now), [from, to] = [(await ownerRow(db, t.from_id)).name, (await ownerRow(db, t.to_id)).name];
  await move(db, l.id, t.gives, t.to_id, t.from_id, 'admin', now);
  await move(db, l.id, t.gets, t.from_id, t.to_id, 'admin', now);
  await db.query(`update manager_trades set status = 'undone', undone_by = $2, undone_at = $3, undone_from_week = $4 where id = $1`, [t.id, by.id, now, week]);
  await db.query(`insert into league_messages (league_id, kind, body, created_at) values ($1,'announcement',$2,clock_timestamp())`, [l.id, `An admin undid the trade between ${from} and ${to}.${week ? ` It counts from week ${week}.` : ''}`]);
  return record(db, by, l.sid, 'trade.undo', 'manager_trades', t.id, { status: 'accepted' }, { status: 'undone', from, to, week });
}

/** A league's trades that went through, newest first, for the admin center. `stop` says why one can't be undone now. */
export async function tradesForAdmin(db: Db, leagueId: string) {
  const l = await one(db, 'select status from leagues where id = $1', [leagueId]), rows = await many(db, `select t.*, a.name "from", b.name "to", u.handle by from manager_trades t join fantasy_teams a on a.id = t.from_id join fantasy_teams b on b.id = t.to_id left join users u on u.id = t.undone_by
    where t.league_id = $1 and t.status in ('accepted','undone') order by t.answered_at desc, t.offered_at desc limit 60`, [leagueId]), out = [];
  const name = await namesOf(db, rows.flatMap(t => [...t.gives, ...t.gets]));
  for (const t of rows) out.push({ id: t.id as string, from: t.from as string, to: t.to as string, gives: t.gives.map((x: string) => name.get(x) ?? 'something'), gets: t.gets.map((x: string) => name.get(x) ?? 'something'), at: t.answered_at as Date, fromWeek: t.from_week as number | null,
    undone: t.status === 'undone' ? { at: t.undone_at as Date | null, by: t.by as string | null, fromWeek: t.undone_from_week as number | null } : null, stop: t.status === 'undone' ? null : !['active', 'playoffs'].includes(l.status) ? 'The season is over.' : await undoStop(db, t).then(s => s && `${s}.`) });
  return out;
}

/** A league's trades: every accepted one, and the reader's own offers. An offer ends when one of its owners is out of the playoffs. */
export async function tradesOf(db: Db, leagueId: string, ownerId: string | null, now: Date, out: Set<string> = new Set()) {
  const rows = await many(db, `select id, from_id, to_id, gives, gets, status, offered_at, until, answered_at, from_week from manager_trades
    where league_id = $1 and (status in ('accepted','undone') or $2::uuid in (from_id, to_id)) order by offered_at desc, id`, [leagueId, ownerId]);
  // What was said with an offer is for its two owners, also after it became a trade.
  const said = ownerId ? await many(db, `select x.trade_id, x.fantasy_team_id by, x.body text from ai_lines x join manager_trades t on t.id = x.trade_id where x.league_id = $1 and $2 in (t.from_id, t.to_id) and x.hidden_at is null order by x.said_at, x.occasion = 'refused'`, [leagueId, ownerId]) : [];
  return rows.map(t => ({ said: said.filter(x => x.trade_id === t.id).map(({ by, text }) => ({ by, text })), id: t.id, from: t.from_id, to: t.to_id, gives: t.gives, gets: t.gets, status: t.status === 'offered' && ((t.until && now >= t.until) || out.has(t.from_id) || out.has(t.to_id)) ? 'dead' : t.status,
    offeredAt: t.offered_at, until: t.until, answeredAt: t.answered_at, fromWeek: t.from_week, undoneFromWeek: t.undone_from_week }));
}

// Claims ---------------------------------------------------------------------------

/** What nobody owns, by kind. */
export async function freeThings(db: Db, l: { id: string; game_id: string; config: any; sid: string }) {
  const fighters = (await many(db, `select id from fighters f where season_id = $1 and not exists (select 1 from roster_entries r where r.league_id = $2 and r.fighter_id = f.id and r.released_at is null)`, [l.sid, l.id])).map(r => r.id as string);
  const held = new Set((await many(db, 'select item_id from holdings where league_id = $1 and released_at is null', [l.id])).map(r => r.item_id));
  const things = await holdable(db, l.game_id, l.config);
  const of = (kind: string) => things.filter(i => i.kind === kind && !held.has(i.id)).map(i => i.id as string);
  return { fighters, items: of('item'), pokemon: of('pokemon'), assists: of('assist') };
}

/** Replaces an owner's claims. They are tried in this order when the week ends. byAdmin: an admin in the owner's place, who may also claim for one that is out of the playoffs. */
export async function setClaims(db: Db, ownerId: string, input: unknown, now: Date, byAdmin = false) {
  const me = await ownerRow(db, ownerId), l = await leagueOf(db, me.league_id);
  running(l);
  if (!byAdmin) await bothIn(db, l, me.id);
  if (!Array.isArray(input) || input.length > 50 || input.some(c => !c || typeof c.get !== 'string' || typeof c.drop !== 'string')) throw new HttpError(400, 'bad_claims');
  const free = await freeThings(db, l as any), mine = await ownedBy(db, me.id), at = await deadline(db, l), kinds = ['fighters', 'items', 'pokemon', 'assists'] as const;
  for (const c of input) {
    const kind = kinds.find(k => mine[k].includes(c.drop));
    if (!kind) throw new HttpError(400, 'drop_not_on_roster', c.drop);
    if (!free[kind].includes(c.get)) throw new HttpError(400, kinds.some(k => free[k].includes(c.get)) ? 'claim_same_kind' : 'not_a_free_agent', c.get);
    if (kind === 'fighters' && at && now > at) throw new HttpError(409, 'fighters_locked');
  }
  await db.query(`delete from manager_claims where fantasy_team_id = $1 and status = 'pending'`, [me.id]);
  for (const [i, c] of input.entries()) await db.query('insert into manager_claims (league_id, fantasy_team_id, position, get_id, drop_id, created_at, by_admin) values ($1,$2,$3,$4,$5,$6,$7)', [l.id, me.id, i, c.get, c.drop, now, byAdmin]);
  return claimsOf(db, me.id);
}
export const claimsOf = (db: Db, ownerId: string) => many(db, `select id, get_id "get", drop_id "drop", status, week from manager_claims where fantasy_team_id = $1 order by processed_at desc nulls first, position limit 100`, [ownerId]);

/** Cancels what owners who are out of the playoffs still had waiting. An admin's claims for them stay. */
export async function dropClaims(db: Db, seasonId: string, now: Date) {
  if (!await maybe(db, `select 1 from manager_claims c join leagues l on l.id = c.league_id where l.season_id = $1 and c.status = 'pending' and not c.by_admin limit 1`, [seasonId])) return;
  await db.query(`update manager_claims set status = 'cancelled', processed_at = $2 where status = 'pending' and not by_admin and fantasy_team_id = any($1::uuid[])`, [[...await ownersOut(db, seasonId)], now]);
}

/** Settles the claims when a week ends: the worst record chooses first, and whoever gets something goes to the back. */
export async function runClaims(db: Db, leagueId: string, week: number, now: Date) {
  const l = await leagueOf(db, leagueId);
  await dropClaims(db, l.sid, now);
  const claims = await many(db, `select * from manager_claims where league_id = $1 and status = 'pending' order by position, id for update`, [leagueId]);
  if (!claims.length) return { processed: 0 };
  const owners = (await ownerRecords(db, l.sid, Math.min(week, l.season_weeks))).reverse().map(o => o.id), rosters = new Map<string, Set<string>>();
  for (const id of owners) rosters.set(id, (await everything(db, id)).all);
  const free = await freeThings(db, l as any), pool = new Set(Object.values(free).flat());
  // After the deadline's week no fighter moves, also when that week ended late.
  const late = l.trade_deadline_week && week > l.trade_deadline_week, fighters = new Set(late ? (await many(db, 'select id from fighters where season_id = $1', [l.sid])).map(f => f.id) : []);
  const { results } = processWaivers(owners, claims.filter(c => !fighters.has(c.get_id)).map(c => ({ id: c.id, teamId: c.fantasy_team_id, add: c.get_id, drop: c.drop_id, createdAt: c.position })), rosters, pool, 0);
  const won = claims.filter(c => results.get(c.id) === 'won');
  // A chain can pass one thing on, so everything is dropped or taken by what it was and what it is.
  const before = new Map<string, Set<string>>();
  for (const id of owners) before.set(id, (await everything(db, id)).all);
  for (const id of new Set(won.map(c => c.fantasy_team_id))) await move(db, leagueId, [...before.get(id)!].filter(x => !rosters.get(id)!.has(x)), id, null, 'claim', now);
  for (const id of new Set(won.map(c => c.fantasy_team_id))) await move(db, leagueId, [...rosters.get(id)!].filter(x => !before.get(id)!.has(x)), null, id, 'claim', now);
  for (const c of claims) await db.query('update manager_claims set status = $2, processed_at = $3, week = $4 where id = $1', [c.id, results.get(c.id) ?? 'invalid', now, week]);
  return { processed: claims.length };
}
