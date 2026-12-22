// The test owners of a guided test season. They go through the same functions as real owners, so every rule applies to them.
// Each action is saved on its own, and one the rules refuse is skipped.

import { createHash } from 'node:crypto';
import type pg from 'pg';
import { HttpError, many, maybe, one, tx, type Db } from '../db.js';
import { claimWaiver, freeAgents, lockedFighters, makePick, proposeTrade, respondTrade, roster, setLineup, lineup, vetoTrade } from './fantasy.js';
import { proposeItems } from './itemVotes.js';
import { currentWeek } from './season.js';
import { castBallot, proposeCpuTrade } from './votes.js';

export const BOT = `u.auth_subject like 'test:%'`;
export const OWNERS = ['Ace', 'Bolt', 'Cleo', 'Dash', 'Echo', 'Fern', 'Gus', 'Hazel', 'Iris', 'Jinx', 'Koda', 'Luna'];

/** How likely an owner is to do each thing. */
export const STYLES = {
  steady: { label: 'Steady: votes often, few changes', votes: 0.95, change: 0.15, accept: 0.35, offer: 0.15, claim: 0.3, lineup: 1, veto: 0.3 },
  trader: { label: 'Trader: wants every deal', votes: 0.95, change: 0.6, accept: 0.8, offer: 0.9, claim: 0.7, lineup: 1, veto: 0.05 },
  loyal: { label: 'Loyal: keeps fighters, votes no', votes: 1, change: 0, accept: 0.1, offer: 0, claim: 0.1, lineup: 1, veto: 0.6 },
  casual: { label: 'Casual: shows up half the time', votes: 0.5, change: 0.4, accept: 0.5, offer: 0.1, claim: 0.2, lineup: 0.5, veto: 0.15 },
  absent: { label: 'Never shows up', votes: 0, change: 0, accept: 0, offer: 0, claim: 0, lineup: 0, veto: 0 },
} as const;
export type Style = keyof typeof STYLES;
const FIRST: Record<string, Style> = { Ace: 'loyal', Bolt: 'trader', Cleo: 'steady', Dash: 'absent', Echo: 'trader', Fern: 'steady', Gus: 'loyal', Hazel: 'trader', Iris: 'steady', Jinx: 'casual', Koda: 'casual', Luna: 'trader' };

/** What an admin has steered in a guided test season. */
export interface Run { styles: Record<string, Style>; votes: Record<string, true>; shares: Record<string, true>; matches: Record<string, { winner: 'home' | 'away' | 'underdog'; sweep?: boolean }> }
export const NEW_RUN: Run = { styles: {}, votes: {}, shares: {}, matches: {} };

export const styleOf = (run: Run, u: { id: string; name: string }): Style => run.styles[u.id] ?? FIRST[u.name] ?? 'steady';

/** The same answer every time for the same two things, so an owner who skips a vote skips it in every round of voting. */
const chance = (...of: string[]) => createHash('sha1').update(of.join('|')).digest().readUInt32BE(0) / 2 ** 32;
const any = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];
const shuffled = <T,>(list: T[]) => list.map(x => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);

/** Saves one action. False when the rules refuse it. */
async function attempt(pool: pg.Pool, act: (c: pg.PoolClient) => Promise<unknown>) {
  try { await tx(pool, act); return true; } catch (e) { if (e instanceof HttpError) return false; throw e; }
}

/** Test owners with a team in this season: one row for each team. */
const teamsOf = (db: Db, seasonId: string) => many(db, `select t.id, t.name, t.league_id, l.name league, l.status, l.starters, u.id user_id, u.display_name owner
  from fantasy_teams t join leagues l on l.id = t.league_id join users u on u.id = t.user_id where l.season_id = $1 and ${BOT} order by l.created_at, t.id`, [seasonId]);

/** The next pick of the draft, if a test owner is on the clock: one of the three best fighters left. */
export async function pick(pool: pg.Pool, leagueId: string, now: Date) {
  return attempt(pool, async c => {
    const on = await maybe(c, `select 1 from drafts d join draft_picks p on p.league_id = d.league_id and p.pick_number = d.current_pick join fantasy_teams t on t.id = p.fantasy_team_id
      join users u on u.id = t.user_id where d.league_id = $1 and d.status = 'live' and ${BOT} for update of d`, [leagueId]);
    if (!on) throw new HttpError(409, 'not_a_test_owner');
    await makePick(c, null, leagueId, any((await freeAgents(c, leagueId)).slice(0, 3))!.id, now);
  });
}

/** Test owners vote in the windows that are open: about half the first time, and everyone else who votes at all the `last` time. */
export async function vote(pool: pg.Pool, seasonId: string, run: Run, now: Date, setId: string | null, last: boolean) {
  const due = await many(pool, `select q.id, q.type, e.user_id, u.display_name owner, (select json_agg(json_build_object('id',o.id,'value',o.value) order by o.position) from vote_options o where o.question_id = q.id) options
    from vote_windows w join vote_questions q on q.window_id = w.id join vote_eligibility e on e.window_id = w.id and e.shares > 0 join users u on u.id = e.user_id
    where w.season_id = $1 and w.status = 'open' and w.closes_at > $2 and ${setId ? 'w.set_id = $3' : `w.cadence = 'weekly' and $3::uuid is null`} and ${BOT}
      and not exists (select 1 from ballots b where b.question_id = q.id and b.user_id = e.user_id)`, [seasonId, now, setId]);
  const voters = new Set<string>();
  for (const q of due) {
    const s = STYLES[styleOf(run, { id: q.user_id, name: q.owner })];
    if (run.votes[q.id] || !q.options?.length || chance(q.user_id, q.id) >= s.votes || (!last && chance(q.id, q.user_id) < 0.5)) continue;
    const other = any<any>(q.options.slice(1)) ?? q.options[0];
    const choice = ['cpu_trade_approve', 'item_roster'].includes(q.type) ? (Math.random() < s.accept ? other : q.options[0])
      : q.type === 'blind_swap_entry' ? (Math.random() < s.change ? other : q.options[0])
      : q.type === 'rival' ? (Math.random() < s.change ? other : q.options[0]) : any<any>(q.options);
    if (await attempt(pool, c => castBallot(c, q.user_id, q.id, choice.id, now))) voters.add(q.user_id);
  }
  return voters.size;
}

/** Monday: the best fighters start, by points a week so far and then by level. Fighters who have played stay where they are. */
export async function lineups(pool: pg.Pool, seasonId: string, run: Run, week: number, now: Date) {
  for (const t of await teamsOf(pool, seasonId)) {
    if (!['active', 'playoffs'].includes(t.status) || chance(t.id, `${week}`) >= STYLES[styleOf(run, { id: t.user_id, name: t.owner })].lineup) continue;
    await start(pool, seasonId, t, week, now, 1);
  }
}

/** Starts a team's best fighters, or its worst with `order` -1. */
async function start(pool: pg.Pool, seasonId: string, t: any, week: number, now: Date, order: 1 | -1) {
  const locked = await lockedFighters(pool, seasonId, week, now), current = await lineup(pool, t.id, week);
  const rated = await many(pool, `select r.fighter_id, f.level, coalesce((select avg(points) from fighter_week_points p where p.season_id = $2 and p.fighter_id = f.id), 0) points
    from roster_entries r join fighters f on f.id = r.fighter_id where r.fantasy_team_id = $1 and r.released_at is null`, [t.id, seasonId]);
  const keep = current.starters.filter(f => locked.has(f));
  const free = rated.filter(r => !locked.has(r.fighter_id)).sort((a, b) => order * (b.points - a.points || b.level - a.level)).map(r => r.fighter_id);
  return attempt(pool, c => setLineup(c, t.user_id, t.id, week, [...keep, ...free].slice(0, t.starters), now));
}

/** A shareholder proposes a fighter trade between two CPU teams, or an item exchange. */
export async function proposeMove(pool: pg.Pool, seasonId: string, run: Run, now: Date, kind: 'fighter' | 'item', only?: { userId?: string; teamId?: string }) {
  const holders = shuffled(await many(pool, `select e.user_id, u.display_name owner, w.cpu_team_id team from vote_windows w join vote_eligibility e on e.window_id = w.id and e.shares > 0 join users u on u.id = e.user_id
    where w.season_id = $1 and w.cadence = 'weekly' and w.status = 'open' and w.closes_at > $2 and ${BOT} and ($3::uuid is null or e.user_id = $3) and ($4::uuid is null or w.cpu_team_id = $4)`, [seasonId, now, only?.userId ?? null, only?.teamId ?? null]));
  for (const h of holders.slice(0, 6)) {
    if (!only && Math.random() >= STYLES[styleOf(run, { id: h.user_id, name: h.owner })].offer) continue;
    if (kind === 'fighter') {
      const { week_number: week } = await currentWeek(pool, seasonId, now);
      const pool26 = await many(pool, `select m.cpu_team_id team, f.id, f.level from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id join fighters f on f.id = m.fighter_id where t.season_id = $1 and m.from_week <= $2 and (m.to_week is null or m.to_week >= $2)`, [seasonId, week]);
      const give = any(pool26.filter(f => f.team === h.team)), get = give && any(pool26.filter(f => f.team !== h.team && Math.abs(f.level - give.level) <= 1));
      if (get && await attempt(pool, c => proposeCpuTrade(c, h.user_id, { seasonId, fromTeamId: h.team, toTeamId: get.team, give: give.id, get: get.id, week }, now))) return true;
    } else {
      const items = await many(pool, `select i.id, o.cpu_team_id owner from items i join seasons s on s.game_id = i.game_id left join item_ownerships o on o.item_id = i.id and o.season_id = s.id and o.to_week is null where s.id = $1`, [seasonId]);
      const give = any(items.filter(i => i.owner === h.team)), wanted = items.filter(i => i.owner !== h.team), free = wanted.filter(i => !i.owner);
      const get = any(Math.random() < 0.5 && free.length ? free : wanted);
      if (give && get && await attempt(pool, c => proposeItems(c, h.team, h.user_id, give.id, get.id, now))) return true;
    }
  }
  return false;
}

/** One owner offers another a fighter of about the same level. */
export async function offerTrade(pool: pg.Pool, seasonId: string, teamId: string, now: Date, toTeamId?: string) {
  const t = await one(pool, 'select * from fantasy_teams where id = $1', [teamId]), { week_number: week } = await currentWeek(pool, seasonId, now);
  const others = shuffled(await many(pool, 'select id from fantasy_teams where league_id = $1 and id <> $2 and ($3::uuid is null or id = $3)', [t.league_id, teamId, toTeamId ?? null]));
  const mine = shuffled(await roster(pool, teamId));
  for (const o of others) {
    const theirs = shuffled(await roster(pool, o.id));
    for (const give of mine) {
      const get = theirs.find(f => Math.abs(f.level - give.level) <= 1) ?? (toTeamId ? theirs[0] : undefined);
      if (get && await attempt(pool, c => proposeTrade(c, t.user_id, { fromTeamId: teamId, toTeamId: o.id, give: [give.fighter_id], get: [get.fighter_id] }, week, now))) return true;
      if (get) return false; // the rules don't allow it, whichever fighter it is
    }
  }
  return false;
}

/** An owner claims the best free agent and drops their weakest fighter. */
export async function claim(pool: pg.Pool, seasonId: string, teamId: string, now: Date) {
  const t = await one(pool, 'select t.*, l.roster_size from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1', [teamId]);
  const [best] = await freeAgents(pool, t.league_id), mine = await roster(pool, teamId), { week_number: week } = await currentWeek(pool, seasonId, now);
  return !!best && attempt(pool, c => claimWaiver(c, t.user_id, teamId, best.id, mine.length >= t.roster_size ? mine.at(-1)!.fighter_id : null, week, now));
}

/** Monday afternoon: up to two trade offers and two claims in each league. */
export async function deals(pool: pg.Pool, seasonId: string, run: Run, now: Date) {
  const offers = new Map<string, number>(), claims = new Map<string, number>();
  for (const t of shuffled(await teamsOf(pool, seasonId))) {
    if (!['active', 'playoffs'].includes(t.status)) continue;
    const s = STYLES[styleOf(run, { id: t.user_id, name: t.owner })];
    if ((offers.get(t.league_id) ?? 0) < 2 && Math.random() < s.offer && await offerTrade(pool, seasonId, t.id, now)) offers.set(t.league_id, (offers.get(t.league_id) ?? 0) + 1);
    if ((claims.get(t.league_id) ?? 0) < 2 && Math.random() < s.claim && await claim(pool, seasonId, t.id, now)) claims.set(t.league_id, (claims.get(t.league_id) ?? 0) + 1);
  }
}

/** A test owner answers an offer made to them, unless they never show up. */
export async function answer(pool: pg.Pool, run: Run, tradeId: string, now: Date) {
  const t = await maybe(pool, `select u.id, u.display_name name from owner_trades o join fantasy_teams f on f.id = o.counterparty_id join users u on u.id = f.user_id where o.id = $1 and o.status = 'proposed' and ${BOT}`, [tradeId]);
  if (!t) return;
  const style = styleOf(run, t);
  if (style === 'absent') return;
  if (!(Math.random() < STYLES[style].accept && await attempt(pool, c => respondTrade(c, t.id, tradeId, 'accept', now)))) await attempt(pool, c => respondTrade(c, t.id, tradeId, 'reject', now));
}

/** The rest of the league looks at an accepted trade. */
export async function vetoes(pool: pg.Pool, run: Run, tradeId: string, now: Date) {
  const others = await many(pool, `select u.id, u.display_name name from owner_trades o join fantasy_teams f on f.league_id = o.league_id and f.id not in (o.proposer_id, o.counterparty_id) join users u on u.id = f.user_id where o.id = $1 and ${BOT}`, [tradeId]);
  let cast = 0;
  for (const u of others) if (Math.random() < STYLES[styleOf(run, u)].veto && await attempt(pool, c => vetoTrade(c, u.id, tradeId, now))) cast++;
  return cast;
}

// Steering ------------------------------------------------------------------------

const patchRun = (db: Db, seasonId: string, path: string[], value: unknown) => value === null
  ? db.query('update seasons set test_run = test_run #- $2 where id = $1', [seasonId, path])
  : db.query('update seasons set test_run = jsonb_set(test_run, $2, $3::jsonb) where id = $1', [seasonId, path, JSON.stringify(value)]);

async function openQuestion(db: Db, seasonId: string, questionId: string) {
  const q = await maybe(db, `select q.*, w.id "window" from vote_questions q join vote_windows w on w.id = q.window_id where q.id = $1 and w.season_id = $2 and w.status = 'open' for update of w`, [questionId, seasonId]);
  if (!q) throw new HttpError(409, 'window_closed');
  return { id: q.id as string, window: q.window as string, options: await many(db, 'select id, label from vote_options where question_id = $1 order by position', [questionId]) };
}

/**
 * Sets how a vote that is open comes out, in shares for each option. The test owners' ballots make up the numbers and real people's
 * ballots stay. When there are too few voters, a test owner without shares casts a ballot too, and stays listed with no shares.
 */
export async function steerVote(db: Db, seasonId: string, questionId: string, how: { totals?: Record<string, number>; result?: 'tie' | 'none' | 'open' }, now: Date) {
  const q = await openQuestion(db, seasonId, questionId);
  const real = new Map((await many(db, `select b.option_id id, sum(b.weight)::int n from ballots b join users u on u.id = b.user_id where b.question_id = $1 and not ${BOT} group by b.option_id`, [questionId])).map(r => [r.id as string, r.n as number]));
  let totals: Record<string, number> = how.totals ?? {};
  if (how.result === 'tie') {
    const ahead = [...q.options].sort((a, b) => (real.get(b.id) ?? 0) - (real.get(a.id) ?? 0)), n = Math.max(2, ...real.values());
    totals = Object.fromEntries(ahead.slice(0, 2).map(o => [o.id, n]));
  } else if (how.result === 'none' || how.result === 'open') totals = Object.fromEntries(real);
  for (const [id, n] of Object.entries(totals)) if (!q.options.some(o => o.id === id) || !Number.isInteger(n) || n < 0 || n > 99) throw new HttpError(400, 'bad_split');
  for (const [id, n] of real) if ((totals[id] ?? 0) < n) throw new HttpError(409, 'real_votes_stay', `${n}`);
  await db.query(`delete from ballots b using users u where u.id = b.user_id and b.question_id = $1 and ${BOT}`, [questionId]);
  if (how.result === 'open') { await patchRun(db, seasonId, ['votes', questionId], null); return { ok: true }; }
  const wanted = q.options.map(o => ({ id: o.id, n: (totals[o.id] ?? 0) - (real.get(o.id) ?? 0) })).filter(o => o.n > 0).sort((a, b) => b.n - a.n);
  const voters = await many(db, `select u.id, e.shares from users u left join vote_eligibility e on e.user_id = u.id and e.window_id = $1 where ${BOT} and exists (select 1 from fantasy_teams t join leagues l on l.id = t.league_id where t.user_id = u.id and l.season_id = $2)
    order by e.shares desc nulls last, u.display_name`, [q.window, seasonId]);
  if (wanted.length > voters.length) throw new HttpError(409, 'not_enough_voters');
  // Shares that fit are used as they are. The rest of an option's total goes to its first voter.
  const left = [...voters], cast: Array<{ user: string; option: string; weight: number }> = [];
  for (const [i, o] of wanted.entries()) {
    const spare = left.length - (wanted.length - i), mine = [left.shift()!];
    let sum = mine[0]!.shares ?? 0;
    for (let k = 0; k < spare && left[0]?.shares && sum + left[0].shares <= o.n; k++) { const v = left.shift()!; mine.push(v); sum += v.shares; }
    for (const [j, v] of mine.entries()) cast.push({ user: v.id, option: o.id, weight: j ? v.shares : o.n - (sum - (mine[0]!.shares ?? 0)) });
  }
  for (const b of cast) {
    await db.query('insert into vote_eligibility (window_id, user_id, shares) values ($1,$2,0) on conflict do nothing', [q.window, b.user]);
    await db.query('insert into ballots (question_id, user_id, option_id, weight, cast_at) values ($1,$2,$3,$4,$5)', [questionId, b.user, b.option, b.weight, now]);
  }
  await patchRun(db, seasonId, ['votes', questionId], true);
  return { ok: true };
}

/** Changes how many shares an owner has in one team's open vote. Ballots they have cast change with it. */
export async function steerShares(db: Db, seasonId: string, windowId: string, userId: string, shares: number) {
  if (!Number.isInteger(shares) || shares < 0 || shares > 99) throw new HttpError(400, 'bad_split');
  if (!await maybe(db, `select 1 from vote_windows where id = $1 and season_id = $2 and status = 'open' for update`, [windowId, seasonId])) throw new HttpError(409, 'window_closed');
  if (!await maybe(db, 'select 1 from fantasy_teams t join leagues l on l.id = t.league_id where t.user_id = $1 and l.season_id = $2', [userId, seasonId])) throw new HttpError(404, 'unknown_owner');
  const mine = [windowId, userId];
  if (!shares) {
    await db.query('delete from ballots b using vote_questions q where q.id = b.question_id and q.window_id = $1 and b.user_id = $2', mine);
    await db.query('delete from vote_eligibility where window_id = $1 and user_id = $2', mine);
  } else {
    await db.query('insert into vote_eligibility (window_id, user_id, shares) values ($1,$2,$3) on conflict (window_id, user_id) do update set shares = excluded.shares', [...mine, shares]);
    await db.query('update ballots b set weight = $3 from vote_questions q where q.id = b.question_id and q.window_id = $1 and b.user_id = $2', [...mine, shares]);
  }
  await patchRun(db, seasonId, ['shares', windowId], true);
  return { ok: true };
}

/** Chooses who wins a match that isn't over. Null leaves it to chance again. */
export async function steerMatch(db: Db, seasonId: string, setId: string, winner: unknown, sweep: unknown) {
  if (winner !== null && !['home', 'away', 'underdog'].includes(winner as string)) throw new HttpError(400, 'bad_winner');
  if (!await maybe(db, `select 1 from sets where id = $1 and season_id = $2 and status not in ('complete','void')`, [setId, seasonId])) throw new HttpError(409, 'match_over');
  await patchRun(db, seasonId, ['matches', setId], winner === null ? null : { winner, sweep: sweep === true });
  return { ok: true };
}

export async function setStyle(db: Db, seasonId: string, userId: string, style: unknown) {
  if (!Object.hasOwn(STYLES, style as string)) throw new HttpError(400, 'bad_style');
  if (!await maybe(db, `select 1 from users u where u.id = $1 and ${BOT}`, [userId])) throw new HttpError(404, 'unknown_owner');
  await patchRun(db, seasonId, ['styles', userId], style);
  return { ok: true };
}

/** Settles a trade offer the way an admin wants: the test owner who got it answers, or enough test owners veto it. */
async function settle(pool: pg.Pool, seasonId: string, tradeId: string, how: 'accept' | 'reject' | 'veto', now: Date) {
  const t = await maybe(pool, `select o.*, c.user_id, (select count(*)::int from fantasy_teams where league_id = o.league_id) teams, u.auth_subject like 'test:%' test from owner_trades o join leagues l on l.id = o.league_id join fantasy_teams c on c.id = o.counterparty_id join users u on u.id = c.user_id where o.id = $1 and l.season_id = $2`, [tradeId, seasonId]);
  if (!t) throw new HttpError(404, 'not_found');
  if (how !== 'veto') return t.test && await attempt(pool, c => respondTrade(c, t.user_id, tradeId, how, now));
  if (t.status !== 'accepted') return false;
  const others = await many(pool, `select u.id from fantasy_teams f join users u on u.id = f.user_id where f.league_id = $1 and f.id not in ($2, $3) and ${BOT} and not exists (select 1 from owner_trade_vetoes v where v.trade_id = $4 and v.fantasy_team_id = f.id) order by u.display_name`, [t.league_id, t.proposer_id, t.counterparty_id, tradeId]);
  const { n } = await one(pool, 'select count(*)::int n from owner_trade_vetoes where trade_id = $1', [tradeId]), needed = Math.floor((t.teams - 2) / 2) + 1 - n;
  if (others.length < needed) return false;
  for (const u of others.slice(0, Math.max(0, needed))) if (!await attempt(pool, c => vetoTrade(c, u.id, tradeId, now))) return false;
  return true;
}

/** Has one test owner do something now. */
export async function order(pool: pg.Pool, seasonId: string, run: Run, input: any, now: Date) {
  if (['accept', 'reject', 'veto'].includes(input.do)) {
    if (!await settle(pool, seasonId, input.tradeId, input.do, now)) throw new HttpError(409, 'not_possible_now');
    return { ok: true };
  }
  const { week_number: week } = await currentWeek(pool, seasonId, now);
  const t = (await teamsOf(pool, seasonId)).find(x => x.id === input.teamId);
  if (!t) throw new HttpError(404, 'unknown_owner');
  const done = input.do === 'trade' ? await offerTrade(pool, seasonId, t.id, now, input.toTeamId || undefined)
    : input.do === 'claim' ? await claim(pool, seasonId, t.id, now)
    : input.do === 'weak_lineup' ? await start(pool, seasonId, t, week, now, -1)
    : input.do === 'fighter' || input.do === 'item' ? await proposeMove(pool, seasonId, run, now, input.do, { userId: t.user_id })
    : null;
  if (done === null) throw new HttpError(400, 'bad_order');
  if (!done) throw new HttpError(409, 'not_possible_now');
  return { ok: true };
}
