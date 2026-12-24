// Fantasy leagues: create/join, snake draft, lineups, head-to-head, standings, waivers, owner trades, playoffs.

import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { choose, TASTES } from '../domain/draftTaste.js';
import { readBy } from '../domain/readTime.js';
import { HttpError, many, maybe, one, tx, type Db } from '../db.js';
import { fantasyPlayoffWeeks, fitPlayoffs, leagueDefaults, missedPlayoffs, rankFantasy, roundRobin, snakeOrder, fantasyPlayoffPlan } from '../domain/leagueRules.js';
import { processWaivers, tradeVetoed, vetoesNeeded } from '../domain/voting.js';
import { currentWeek } from './season.js';
import { refuseIssues, setting, sizesFor } from './settings.js';
import { dealThings, fillSeats } from './managerDraft.js';
import { draftIssues } from '../domain/seasonRules.js';

export function cleanName(v: unknown, code: string) {
  const name = typeof v === 'string' ? v.trim() : '';
  if (!name || name.length > 40) throw new HttpError(400, code, 'use 1 to 40 characters');
  return name;
}

export const inviteCode = () => randomBytes(4).toString('hex');

export function checkVisibility(v: unknown) {
  if (v !== 'public' && v !== 'private') throw new HttpError(400, 'bad_visibility');
}

export function checkSize(n: unknown): asserts n is number {
  if (!Number.isInteger(n) || (n as number) < 2 || (n as number) > 12) throw new HttpError(400, 'bad_league_size', 'leagues have 2 to 12 teams');
}

/** Without `now` only the end is checked. A time that has passed would start the draft at once. */
export async function checkDraftTime(db: Db, seasonId: string, draftAt: string, now?: Date) {
  const { opens } = await one(db, 'select min(starts_at) opens from season_weeks where season_id = $1', [seasonId]);
  refuseIssues(draftIssues(draftAt, opens, now));
}

export async function createLeague(db: Db, userId: string, input: {
  seasonId: string; name: string; visibility: 'public' | 'private'; maxTeams: number; draftType?: 'snake' | 'auction'; draftAt?: string; teamName: string;
}) {
  const season = await one(db, 'select * from seasons where id = $1', [input.seasonId]);
  if (season.mode === 'manager') throw new HttpError(409, 'one_league', 'a manager season is one league');
  if (!['setup', 'drafting'].includes(season.phase)) throw new HttpError(409, 'season_started', 'leagues are created before the season starts');
  const name = cleanName(input.name, 'bad_name');
  checkVisibility(input.visibility);
  checkSize(input.maxTeams);
  const d = leagueDefaults(input.maxTeams, season.regular_weeks, sizesFor(season.config, input.maxTeams));
  if (input.draftAt) await checkDraftTime(db, input.seasonId, input.draftAt);
  if (input.draftType === 'auction') throw new HttpError(501, 'auction_not_built', 'auction drafts are a Tier 3 feature');
  const league = await one(db, `insert into leagues (season_id, name, visibility, invite_code, max_teams, roster_size, starters, draft_type, draft_at,
      trade_deadline_week, trade_veto, playoff_teams, regular_weeks, commissioner_id, status)
    values ($1,$2,$3,$4,$5,$6,$7,'snake',$8,$13,$9,$10,$11,$12,'forming') returning *`,
    [input.seasonId, name, input.visibility, inviteCode(), input.maxTeams, d.rosterSize, d.starters, input.draftAt ?? null,
      d.tradeVeto, d.playoffTeams, d.regularWeeks, userId, setting(season.config, 'fantasy.tradeDeadlineWeek')]);
  await joinLeague(db, userId, league.id, input.teamName);
  return league;
}

export async function joinLeague(db: Db, userId: string, leagueId: string, teamName: string, inviteCode?: string) {
  const l = await one(db, 'select * from leagues where id = $1 for update', [leagueId]);
  if (l.status !== 'forming') throw new HttpError(409, 'league_closed');
  if (l.visibility === 'private' && l.commissioner_id !== userId && inviteCode !== l.invite_code) throw new HttpError(403, 'invite_required');
  const { n } = await one(db, 'select count(*)::int n from fantasy_teams where league_id = $1', [leagueId]);
  if (n >= l.max_teams) throw new HttpError(409, 'league_full');
  // In a manager season an owner takes the first free seat, and with it the teams of that seat.
  const seat = l.manager ? (await one(db, 'select min(s)::int seat from generate_series(1, $2::int) s where not exists (select 1 from fantasy_teams t where t.league_id = $1 and t.seat = s)', [leagueId, l.max_teams])).seat : null;
  return one(db, `insert into fantasy_teams (league_id, user_id, name, waiver_priority, seat) values ($1,$2,$3,$4,$5) returning *`, [leagueId, userId, cleanName(teamName, 'bad_team_name'), n + 1, seat]);
}

/** Joining, as a person does it. In a manager season one person with two seats would run two drafts, so an admin says who gets one: this only asks. `approved`: they are such an admin themselves. */
export async function askToJoin(db: Db, userId: string, leagueId: string, teamName: string, inviteCode?: string, approved = false) {
  const l = await one(db, 'select * from leagues where id = $1 for update', [leagueId]);
  if (!l.manager || approved) return joinLeague(db, userId, leagueId, teamName, inviteCode);
  if (l.status !== 'forming') throw new HttpError(409, 'league_closed');
  if (l.visibility === 'private' && l.commissioner_id !== userId && inviteCode !== l.invite_code) throw new HttpError(403, 'invite_required');
  const name = cleanName(teamName, 'bad_team_name'), was = await maybe(db, 'select status from league_asks where league_id = $1 and user_id = $2', [leagueId, userId]);
  if (await maybe(db, 'select 1 from fantasy_teams where league_id = $1 and user_id = $2', [leagueId, userId])) throw new HttpError(409, 'conflict');
  if (was?.status === 'waiting') throw new HttpError(409, 'already_asked');
  if (was?.status === 'refused') throw new HttpError(403, 'not_let_in');
  if ((await one(db, 'select count(*)::int n from fantasy_teams where league_id = $1', [leagueId])).n >= l.max_teams) throw new HttpError(409, 'league_full');
  // Someone who was in and left asks again.
  await db.query(`insert into league_asks (league_id, user_id, team_name) values ($1,$2,$3) on conflict (league_id, user_id) do update set team_name = excluded.team_name, status = 'waiting', asked_at = now(), answered_at = null, answered_by = null`, [leagueId, userId, name]);
  const { handle } = await one(db, 'select handle from users where id = $1', [userId]);
  await db.query(`insert into notifications (user_id, kind, data) select id, 'join_ask', $1 from users where is_admin and status = 'active' and (admin_parts is null or 'season' = any(admin_parts))`, [{ leagueId, leagueName: l.name, seasonId: l.season_id, handle, body: `wants to join as ${name}.` }]);
  return { waiting: true, league_id: leagueId, league: l.name };
}

/** The commissioner changes settings before the draft. Roster, starter, veto and playoff rules follow the league size. */
export async function updateLeague(db: Db, userId: string, leagueId: string, input: { name?: string; visibility?: string; maxTeams?: number; draftAt?: string | null }, now?: Date) {
  const l = await one(db, 'select l.*, s.regular_weeks season_weeks, s.config from leagues l join seasons s on s.id = l.season_id where l.id = $1 for update of l', [leagueId]);
  if (l.commissioner_id !== userId) throw new HttpError(403, 'commissioner_only');
  if (l.status !== 'forming') throw new HttpError(409, 'draft_started', 'settings are fixed once the draft starts');
  const unknown = Object.keys(input).filter(k => !['name', 'visibility', 'maxTeams', 'draftAt'].includes(k));
  if (unknown.length) throw new HttpError(400, 'unknown_setting', `cannot change ${unknown.join(', ')}`);
  if (l.manager && input.maxTeams !== undefined && input.maxTeams !== l.max_teams) throw new HttpError(409, 'owners_fixed');
  const { name = l.name, visibility = l.visibility, maxTeams = l.max_teams, draftAt = l.draft_at } = input;
  const newName = cleanName(name, 'bad_name');
  checkVisibility(visibility);
  checkSize(maxTeams);
  const { n } = await one(db, 'select count(*)::int n from fantasy_teams where league_id = $1', [leagueId]);
  if (maxTeams < n) throw new HttpError(409, 'too_many_teams', `${n} teams have already joined`);
  if (input.draftAt) await checkDraftTime(db, l.season_id, input.draftAt, +new Date(input.draftAt) === +l.draft_at ? undefined : now);
  // Sizes an admin chose for this league stay until the number of teams changes.
  const keep = l.custom_rules && maxTeams === l.max_teams;
  const d = keep ? ownRules(l) : leagueDefaults(maxTeams, l.season_weeks, sizesFor(l.config, maxTeams));
  return one(db, `update leagues set name = $2, visibility = $3, max_teams = $4, draft_at = $5, roster_size = $6, starters = $7, trade_veto = $8, playoff_teams = $9, regular_weeks = $10, custom_rules = $11
    where id = $1 returning *`, [leagueId, newName, visibility, maxTeams, draftAt || null, d.rosterSize, d.starters, d.tradeVeto, d.playoffTeams, d.regularWeeks, keep]);
}

export const ownRules = (l: any) => {
  const playoffTeams = fitPlayoffs(l.playoff_teams, l.season_weeks);
  return { rosterSize: l.roster_size, starters: l.starters, tradeVeto: l.trade_veto, playoffTeams, regularWeeks: l.season_weeks - fantasyPlayoffWeeks(playoffTeams) };
};

/** Before the draft, owners can leave and the commissioner can remove anyone else. */
export async function removeTeam(db: Db, userId: string, leagueId: string, teamId: string) {
  const l = await one(db, 'select * from leagues where id = $1 for update', [leagueId]);
  const t = await one(db, 'select * from fantasy_teams where id = $1 and league_id = $2', [teamId, leagueId]);
  if (t.user_id !== userId && l.commissioner_id !== userId) throw new HttpError(403, 'not_your_team');
  if (l.status !== 'forming') throw new HttpError(409, 'draft_started', 'teams are fixed once the draft starts');
  if (t.user_id === l.commissioner_id) throw new HttpError(409, 'commissioner_cannot_leave');
  for (const table of ['draft_queues', 'waiver_claims']) await db.query(`delete from ${table} where fantasy_team_id = $1`, [teamId]);
  await db.query('delete from fantasy_teams where id = $1', [teamId]);
  await db.query('update fantasy_teams set waiver_priority = waiver_priority - 1 where league_id = $1 and waiver_priority > $2', [leagueId, t.waiver_priority]);
  return { ok: true };
}

/** The commissioner starts the draft, at any time before it is scheduled. */
export async function startDraft(db: Db, userId: string, leagueId: string, now: Date, rand = Math.random) {
  const l = await one(db, 'select commissioner_id from leagues where id = $1', [leagueId]);
  if (l.commissioner_id !== userId) throw new HttpError(403, 'commissioner_only');
  return beginDraft(db, leagueId, now, rand);
}

/** The time a pick gets: a draft can give its first rounds longer. For the pick a draft is on, so move on first. */
// A computer waits a moment instead, so everyone can see the pick before. 0 means it picks at once.
export const CLOCK = `make_interval(secs => case when drafts.ai_seconds > 0 and exists (select 1 from draft_picks p join fantasy_teams t on t.id = p.fantasy_team_id where p.league_id = drafts.league_id and p.pick_number = drafts.current_pick and t.computer) then drafts.ai_seconds when exists (select 1 from draft_picks p where p.league_id = drafts.league_id and p.pick_number = drafts.current_pick and p.round <= drafts.early_rounds)
  then drafts.early_seconds else drafts.pick_seconds end)`;

/** Set by the server that also runs `beatDrafts`. Without it a test season's draft stands still, as automatic tests want it. */
export const realTime = { running: false };

/** `chosen` is the order an admin set. Otherwise it is drawn. */
export async function beginDraft(db: Db, leagueId: string, now: Date, rand = Math.random, chosen: string[] | null = null) {
  const l = await one(db, 'select l.*, s.regular_weeks season_weeks, s.config, s.test_now, s.test_run from leagues l join seasons s on s.id = l.season_id where l.id = $1 for update of l', [leagueId]);
  if (l.status !== 'forming') throw new HttpError(409, 'already_started');
  if (l.manager) await fillSeats(db, l);
  const teams = await many(db, 'select id from fantasy_teams where league_id = $1', [leagueId]);
  if (teams.length < 2) throw new HttpError(409, 'need_two_teams');
  const order = chosen ?? teams.map(t => t.id).sort(() => rand() - 0.5);
  for (const [i, t] of order.entries()) await db.query('update fantasy_teams set draft_slot = $2 where id = $1', [t, i + 1]);
  // A league can draft before it fills up, so its rules come from the teams that are actually in it.
  const rules = l.custom_rules && l.playoff_teams <= order.length ? ownRules(l) : leagueDefaults(order.length, l.season_weeks, sizesFor(l.config, order.length));
  const picks = snakeOrder(order.length, rules.rosterSize);
  for (const [i, idx] of picks.entries()) {
    await db.query('insert into draft_picks (league_id, round, pick_number, fantasy_team_id) values ($1,$2,$3,$4)',
      [leagueId, Math.floor(i / order.length) + 1, i + 1, order[idx]]);
  }
  const [rounds, early, later] = l.manager ? ['earlyRounds', 'earlySeconds', 'laterSeconds'].map(k => setting(l.config, `managerDraft.${k}`)) : [null, null, setting(l.config, 'fantasy.pickSeconds')];
  // A person who tries a draft in a test season gets it as it will be: the clock runs, computers wait and talk. Played by computers alone, it's over at once.
  const tried = l.manager && !!l.test_now && !l.test_run && realTime.running && !!await maybe(db, `select 1 from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 and not t.computer and u.auth_subject not like 'test:%' limit 1`, [leagueId]);
  await db.query(`insert into drafts (league_id, status, current_pick, started_at, pick_seconds, early_rounds, early_seconds, ai_seconds, real_time) values ($1,'live',1,$2,$3,$4,$5,$6,$7)`, [leagueId, now, later, rounds, early, l.manager && (!l.test_now || tried) ? setting(l.config, 'managerDraft.aiSeconds') : 0, tried]);
  await db.query(`update drafts set pick_deadline = started_at + ${CLOCK} where league_id = $1`, [leagueId]);
  await db.query(`update leagues set status = 'drafting', max_teams = $2, roster_size = $3, starters = $4, trade_veto = $5, playoff_teams = $6, regular_weeks = $7 where id = $1`,
    [leagueId, order.length, rules.rosterSize, rules.starters, rules.tradeVeto, rules.playoffTeams, rules.regularWeeks]);
  await pickForAbsent(db, leagueId, now);
  return draftState(db, leagueId, now);
}

/** Seconds until people have read what the AI owners said, when an AI owner is up. It waits for lines that are there, never for one that may still come. */
async function stillReading(db: Db, leagueId: string, now: Date): Promise<number> {
  const ai = await maybe(db, `select 1 from drafts d join draft_picks p on p.league_id = d.league_id and p.pick_number = d.current_pick join fantasy_teams t on t.id = p.fantasy_team_id where d.league_id = $1 and d.ai_seconds > 0 and t.computer`, [leagueId]);
  if (!ai) return 0;
  // Nothing said more than two minutes ago is still being read.
  const lines = await many(db, `select body, said_at from ai_lines where league_id = $1 and place = 'draft' and said_at > $2::timestamptz - interval '2 minutes' order by said_at, id`, [leagueId, now]);
  return (readBy(lines.map(l => ({ at: +l.said_at, text: l.body }))) - +now) / 1000;
}

/** Start drafts whose time has come and pick for owners whose time ran out. Runs every couple of seconds. */
export async function tickDrafts(pool: pg.Pool, now: Date, log: (m: string) => void = () => {}, only: string | null = null) {
  const mine = '(case when $2::uuid is null then s.test_now is null else s.id = $2::uuid end)';
  // A league with fewer than two teams waits for a second one to join.
  const due = await many(pool, `select l.id from leagues l join seasons s on s.id = l.season_id where l.status = 'forming' and l.draft_at <= $1 and s.paused_at is null and ${mine}
    and s.phase in ('setup','drafting') and (l.manager or (select count(*) from fantasy_teams t where t.league_id = l.id) >= 2)`, [now, only]);
  for (const l of due) {
    await tx(pool, c => beginDraft(c, l.id, now)).then(() => log(`draft started in league ${l.id}`), e => log(`draft ${l.id}: ${e.message}`));
  }
  for (const d of await many(pool, `select d.league_id from drafts d join leagues l on l.id = d.league_id join seasons s on s.id = l.season_id where d.status = 'live' and d.pick_deadline <= $1 and s.paused_at is null and ${mine}`, [now, only])) {
    await tx(pool, async c => {
      // The owner, or another worker, may have picked since the query above.
      const live = await maybe(c, `select 1 from drafts where league_id = $1 and status = 'live' and pick_deadline <= $2 for update`, [d.league_id, now]);
      if (!live) return;
      const wait = realTime.running ? await stillReading(c, d.league_id, now) : 0;
      if (wait > 0) await c.query('update drafts set pick_deadline = $2::timestamptz + make_interval(secs => $3) where league_id = $1', [d.league_id, now, wait]);
      else await makePick(c, null, d.league_id, null, now);
    }).catch(e => log(`autopick in league ${d.league_id}: ${e.message}`));
  }
}

/** Moves the clock of test seasons on while a person drafts in them, and picks when a time is up. After a break it goes on where it stood. */
export async function beatDrafts(pool: pg.Pool, now: Date, log: (m: string) => void = () => {}) {
  for (const { league_id: id } of await many(pool, `select d.league_id from drafts d join leagues l on l.id = d.league_id join seasons s on s.id = l.season_id where d.real_time and d.status = 'live' and s.test_now is not null and s.paused_at is null`)) {
    const season = await tx(pool, async c => {
      const d = await maybe(c, `select beat_at from drafts where league_id = $1 and status = 'live' for update skip locked`, [id]);
      if (!d) return null;
      const gone = d.beat_at ? Math.min(5_000, Math.max(0, +now - +d.beat_at)) : 0;
      await c.query('update drafts set beat_at = greatest(beat_at, $2) where league_id = $1', [id, now]);
      return one(c, `update seasons set test_now = test_now + make_interval(secs => $2) where id = (select season_id from leagues where id = $1) returning id, test_now`, [id, gone / 1000]);
    }).catch(e => { log(`test draft ${id}: ${e.message}`); return null; });
    if (season) await tickDrafts(pool, season.test_now, log, season.id);
  }
}

export async function draftState(db: Db, leagueId: string, now: Date) {
  const d = await one(db, 'select * from drafts where league_id = $1', [leagueId]);
  const picks = await many(db, `select p.*, t.name team_name, a.character from draft_picks p join fantasy_teams t on t.id = p.fantasy_team_id left join ai_owners a on a.fantasy_team_id = t.id where p.league_id = $1 order by pick_number`, [leagueId]);
  const secondsLeft = d.status === 'live' ? Math.max(0, Math.ceil((d.pick_deadline.getTime() - now.getTime()) / 1000)) : null;
  return { ...d, secondsLeft, picks, onTheClock: picks.find(p => p.pick_number === d.current_pick) ?? null };
}

async function ownTeam(db: Db, userId: string, teamId: string) {
  const t = await one(db, 'select t.*, l.season_id from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1', [teamId]);
  if (t.user_id !== userId) throw new HttpError(403, 'not_your_team');
  return t;
}

/** Fighters an owner wants next, best first. Only the owner can see it. */
export async function draftQueue(db: Db, userId: string, teamId: string) {
  await ownTeam(db, userId, teamId);
  return { fighterIds: (await many(db, 'select fighter_id from draft_queues where fantasy_team_id = $1 order by rank', [teamId])).map(q => q.fighter_id) };
}

export async function setDraftQueue(db: Db, userId: string, teamId: string, fighterIds: unknown) {
  const t = await ownTeam(db, userId, teamId);
  if (!Array.isArray(fighterIds) || new Set(fighterIds).size !== fighterIds.length) throw new HttpError(400, 'bad_queue');
  const { n } = await one(db, 'select count(*)::int n from fighters where season_id = $1 and id = any($2::uuid[])', [t.season_id, fighterIds]);
  if (n !== fighterIds.length) throw new HttpError(400, 'bad_queue');
  // Two saves at once would otherwise insert the same fighters twice.
  await db.query('select 1 from fantasy_teams where id = $1 for update', [teamId]);
  await db.query('delete from draft_queues where fantasy_team_id = $1', [teamId]);
  for (const [i, f] of fighterIds.entries()) await db.query('insert into draft_queues values ($1,$2,$3)', [teamId, f, i + 1]);
  return { fighterIds };
}

export async function freeAgents(db: Db, leagueId: string) {
  return many(db, `select f.id, f.level, c.slug, coalesce(f.nickname, c.name) name from fighters f join characters c on c.id = f.character_id join leagues l on l.season_id = f.season_id
    where l.id = $1 and f.id not in (select fighter_id from roster_entries where league_id = $1 and released_at is null)
    order by f.level desc, c.name`, [leagueId]);
}

/** Computers pick at once in a draft without a wait for them, and so does an owner who turned on "Pick for me", until someone else is on the clock. */
export async function pickForAbsent(db: Db, leagueId: string, now: Date) {
  while (await maybe(db, `select 1 from drafts d join draft_picks p on p.league_id = d.league_id and p.pick_number = d.current_pick join fantasy_teams t on t.id = p.fantasy_team_id
    where d.league_id = $1 and d.status = 'live' and ((t.computer and d.ai_seconds = 0) or t.auto_pick)`, [leagueId])) await onePick(db, null, leagueId, null, now);
}

/** A manager season can't begin without teams. A draft that isn't over by then is picked to its end from everyone's lists. */
export async function finishByNow(db: Db, seasonId: string, now: Date) {
  const l = await maybe(db, `select id, status from leagues where season_id = $1 and manager and status in ('forming','drafting')`, [seasonId]);
  if (!l) return;
  if (l.status === 'forming') await beginDraft(db, l.id, now);
  await db.query(`update drafts set status = 'live' where league_id = $1 and status = 'paused'`, [l.id]);
  while (await maybe(db, `select 1 from drafts where league_id = $1 and status = 'live'`, [l.id])) await onePick(db, null, l.id, null, now);
}

/** Turns "Pick for me" on or off, in a manager season's draft. */
export async function setAutoPick(db: Db, userId: string, teamId: string, on: unknown, now: Date) {
  const t = await ownTeam(db, userId, teamId);
  if (typeof on !== 'boolean') throw new HttpError(400, 'bad_setting');
  if (t.seat === null) throw new HttpError(409, 'fantasy_league');
  await db.query('select 1 from drafts where league_id = $1 for update', [t.league_id]);
  await db.query('update fantasy_teams set auto_pick = $2 where id = $1', [teamId, on]);
  await pickForAbsent(db, t.league_id, now);
  return { autoPick: on };
}

export async function makePick(db: Db, userId: string | null, leagueId: string, fighterId: string | null, now: Date) {
  await onePick(db, userId, leagueId, fighterId, now);
  await pickForAbsent(db, leagueId, now);
  return draftState(db, leagueId, now);
}

/** Pick for the team on the clock. Without a fighter, take the first one available from the owner's queue, else the highest level left. */
async function onePick(db: Db, userId: string | null, leagueId: string, fighterId: string | null, now: Date) {
  const d = await one(db, 'select * from drafts where league_id = $1 for update', [leagueId]);
  if (d.status !== 'live') throw new HttpError(409, 'draft_not_live');
  const pick = await one(db, `select p.*, t.user_id from draft_picks p join fantasy_teams t on t.id = p.fantasy_team_id where p.league_id = $1 and p.pick_number = $2`, [leagueId, d.current_pick]);
  if (userId && pick.user_id !== userId) throw new HttpError(403, 'not_your_pick');
  if (userId && now >= d.pick_deadline) throw new HttpError(409, 'pick_time_expired', 'time ran out, so this pick is being made automatically');
  const available = await freeAgents(db, leagueId);
  let choice = fighterId;
  let auto = false;
  if (!choice) {
    const q = await many(db, 'select fighter_id from draft_queues where fantasy_team_id = $1 order by rank', [pick.fantasy_team_id]);
    choice = q.map(x => x.fighter_id).find(f => available.some(a => a.id === f)) ?? null;
    const taste = choice ? undefined : TASTES[(await maybe(db, `select character from ai_owners where fantasy_team_id = $1 and kind = 'computer'`, [pick.fantasy_team_id]))?.character];
    if (taste && available.length) {
      const made = await many(db, 'select c.slug, p.fantasy_team_id owner from draft_picks p join fighters f on f.id = p.fighter_id join characters c on c.id = f.character_id where p.league_id = $1 order by p.pick_number', [leagueId]);
      const mine = choose(taste, pick.fantasy_team_id, available as any, made as any, Math.random);
      choice = mine.id;
      await db.query('insert into ai_pick_reasons (pick_id, why) values ($1,$2) on conflict (pick_id) do update set why = excluded.why', [pick.id, mine.why]);
    }
    choice ??= available[0]?.id ?? null;
    auto = true;
  }
  if (!choice || !available.some(a => a.id === choice)) throw new HttpError(409, 'fighter_unavailable');
  await db.query('update draft_picks set fighter_id = $2, autopicked = $3, made_at = $4 where id = $1', [pick.id, choice, auto, now]);
  await db.query(`insert into roster_entries (league_id, fantasy_team_id, fighter_id, acquired_via, acquired_at) values ($1,$2,$3,'draft',$4)`,
    [leagueId, pick.fantasy_team_id, choice, now]);
  const { total } = await one(db, 'select count(*)::int total from draft_picks where league_id = $1', [leagueId]);
  if (d.current_pick >= total) await finishDraft(db, leagueId, now);
  else {
    await db.query('update drafts set current_pick = current_pick + 1 where league_id = $1', [leagueId]);
    await db.query(`update drafts set pick_deadline = $2::timestamptz + ${CLOCK} where league_id = $1`, [leagueId, now]);
  }
}

async function finishDraft(db: Db, leagueId: string, now: Date) {
  const l = await one(db, 'select * from leagues where id = $1', [leagueId]);
  await db.query(`update drafts set status = 'complete', completed_at = $2, pick_deadline = null where league_id = $1`, [leagueId, now]);
  await db.query(`update leagues set status = 'active' where id = $1`, [leagueId]);
  const teams = await many(db, 'select id, draft_slot from fantasy_teams where league_id = $1 order by draft_slot', [leagueId]);
  // Waiver priority starts in reverse draft order.
  for (const [i, t] of [...teams].reverse().entries()) await db.query('update fantasy_teams set waiver_priority = $2 where id = $1', [t.id, i + 1]);
  if (l.manager) return dealThings(db, leagueId, now); // their matches are the season's own
  const weeks = roundRobin(teams.map(t => t.id), l.regular_weeks);
  for (const [w, pairs] of weeks.entries()) {
    for (const [h, a] of pairs) {
      await db.query(`insert into fantasy_matchups (league_id, week_number, kind, home_team_id, away_team_id) values ($1,$2,'regular',$3,$4)`, [leagueId, w + 1, h, a]);
    }
  }
}

/** A fighter is locked for a week once its first set of that week has started (or is past scheduled time). */
export async function lockedFighters(db: Db, seasonId: string, week: number, now: Date) {
  const rows = await many(db, `select m.fighter_id, min(s.scheduled_at) first_set, bool_or(s.status <> 'scheduled' and s.status <> 'voting') started
    from sets s join season_weeks w on w.id = s.week_id
    join cpu_team_memberships m on m.cpu_team_id in (s.home_team_id, s.away_team_id) and m.from_week <= w.week_number and (m.to_week is null or m.to_week >= w.week_number)
    where s.season_id = $1 and w.week_number = $2 and s.status <> 'void' group by m.fighter_id`, [seasonId, week]);
  // A fighter an admin moved after their match locked is still locked for the week.
  const played = await many(db, `select distinct jsonb_array_elements_text(l.home_fighters || l.away_fighters) fighter_id from set_locked_settings l join sets s on s.id = l.set_id
    join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = $2 and s.status <> 'void'`, [seasonId, week]);
  return new Set([...rows.filter(r => r.started || r.first_set <= now), ...played].map(r => r.fighter_id));
}

export async function roster(db: Db, teamId: string) {
  return many(db, `select r.fighter_id, f.level, coalesce(f.nickname, c.name) name, r.acquired_via from roster_entries r join fighters f on f.id = r.fighter_id
    join characters c on c.id = f.character_id where r.fantasy_team_id = $1 and r.released_at is null order by f.level desc, c.name`, [teamId]);
}

export async function lineup(db: Db, teamId: string, week: number) {
  const t = await one(db, `select t.*, l.starters, exists(select 1 from season_weeks w where w.season_id = l.season_id and w.week_number = $2 and w.finalized_at is not null) finished
    from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1`, [teamId, week]);
  const saved = await many(db, 'select fighter_id, slot from lineup_slots where fantasy_team_id = $1 and week_number = $2', [teamId, week]);
  // A finished week keeps the lineup it was played with, whoever owns those fighters now.
  if (t.finished && saved.length) return { starters: saved.filter(s => s.slot === 'starter').map(s => s.fighter_id as string), bench: saved.filter(s => s.slot === 'bench').map(s => s.fighter_id as string) };
  const ros = await roster(db, teamId);
  let starters: string[];
  if (saved.length) starters = saved.filter(s => s.slot === 'starter').map(s => s.fighter_id).filter(f => ros.some(r => r.fighter_id === f));
  else {
    const prev = await many(db, `select fighter_id from lineup_slots where fantasy_team_id = $1 and slot = 'starter' and week_number =
      (select max(week_number) from lineup_slots where fantasy_team_id = $1 and week_number < $2)`, [teamId, week]);
    starters = prev.map(p => p.fighter_id).filter(f => ros.some(r => r.fighter_id === f));
  }
  for (const r of ros) if (starters.length < t.starters && !starters.includes(r.fighter_id)) starters.push(r.fighter_id);
  return { starters: starters.slice(0, t.starters), bench: ros.map(r => r.fighter_id).filter(f => !starters.slice(0, t.starters).includes(f)) };
}

/** `byAdmin` can set anyone's lineup, also after fighters have played. */
export async function setLineup(db: Db, userId: string | null, teamId: string, week: number, starters: string[], now: Date, byAdmin = false) {
  const t = await one(db, `select t.*, l.starters, l.season_id, l.manager from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1`, [teamId]);
  if (t.manager) throw new HttpError(409, 'manager_league');
  if (!byAdmin && t.user_id !== userId) throw new HttpError(403, 'not_your_team');
  if (!Array.isArray(starters)) throw new HttpError(400, 'wrong_starter_count');
  if (new Set(starters).size !== t.starters || starters.length !== t.starters) throw new HttpError(400, 'wrong_starter_count', `start exactly ${t.starters}`);
  const ros = (await roster(db, teamId)).map(r => r.fighter_id);
  if (!starters.every(s => ros.includes(s))) throw new HttpError(400, 'not_on_roster');
  const current = await lineup(db, teamId, week);
  const locked = await lockedFighters(db, t.season_id, week, now);
  for (const f of ros) {
    const was = current.starters.includes(f), will = starters.includes(f);
    if (!byAdmin && was !== will && locked.has(f)) throw new HttpError(409, 'fighter_locked', `${f} has already played this week`);
  }
  await db.query('delete from lineup_slots where fantasy_team_id = $1 and week_number = $2', [teamId, week]);
  for (const f of ros) await db.query('insert into lineup_slots values ($1,$2,$3,$4)', [teamId, week, f, starters.includes(f) ? 'starter' : 'bench']);
  return lineup(db, teamId, week);
}

export async function teamWeekPoints(db: Db, teamId: string, week: number) {
  const t = await one(db, 'select l.season_id from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1', [teamId]);
  const { starters } = await lineup(db, teamId, week);
  const rows = await many(db, `select p.fighter_id, coalesce(sum(p.total), 0) pts from fighter_set_points p join sets s on s.id = p.set_id
    join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = $2 and p.fighter_id = any($3) group by p.fighter_id`,
    [t.season_id, week, starters]);
  const pts = Object.fromEntries(starters.map(f => [f, rows.find(r => r.fighter_id === f)?.pts ?? 0]));
  const extra = (await maybe(db, 'select points::float from fantasy_adjustments where fantasy_team_id = $1 and week_number = $2', [teamId, week]))?.points ?? 0; // from an admin
  return { total: Math.round((Object.values(pts).reduce((a: number, b: any) => a + b, 0) + extra) * 100) / 100, byFighter: pts };
}

/** Freeze lineups for the week (so later roster moves don't rewrite history), score matchups, snapshot standings. */
export async function finalizeLeagueWeek(db: Db, leagueId: string, week: number) {
  const teams = await many(db, 'select id from fantasy_teams where league_id = $1', [leagueId]);
  for (const t of teams) {
    const lu = await lineup(db, t.id, week);
    await db.query('delete from lineup_slots where fantasy_team_id = $1 and week_number = $2', [t.id, week]);
    await db.query(`insert into lineup_slots select $1::uuid, $2::int, f, case when f = any($4::uuid[]) then 'starter' else 'bench' end from unnest($3::uuid[]) f`, [t.id, week, [...lu.starters, ...lu.bench], lu.starters]);
  }
  await scoreLeagueWeek(db, leagueId, week);
}

/** Scores a week's matchups from its saved lineups and updates the standings. Can run again after a correction. */
export async function scoreLeagueWeek(db: Db, leagueId: string, week: number) {
  const ms = await many(db, 'select * from fantasy_matchups where league_id = $1 and week_number = $2', [leagueId, week]);
  // One question for the whole league. Asking per team made closing a week take minutes with hundreds of leagues.
  const totals = new Map((await many(db, `with points as (select p.fighter_id, sum(p.total) pts from fighter_set_points p join sets s on s.id = p.set_id join season_weeks w on w.id = s.week_id
      where s.season_id = (select season_id from leagues where id = $1) and w.week_number = $2 group by p.fighter_id)
    select t.id, coalesce(sum(p.pts), 0) + coalesce(max(a.points), 0) total from fantasy_teams t
    left join lineup_slots l on l.fantasy_team_id = t.id and l.week_number = $2 and l.slot = 'starter' left join points p on p.fighter_id = l.fighter_id
    left join fantasy_adjustments a on a.fantasy_team_id = t.id and a.week_number = $2 where t.league_id = $1 group by t.id`, [leagueId, week])).map(t => [t.id, Math.round(t.total * 100) / 100]));
  for (const m of ms) {
    const h = totals.get(m.home_team_id)!, a = totals.get(m.away_team_id)!;
    await db.query('update fantasy_matchups set home_points = $2, away_points = $3, winner_id = $4 where id = $1',
      [m.id, h, a, h === a ? null : h > a ? m.home_team_id : m.away_team_id]);
  }
  await snapshotFantasyStandings(db, leagueId, week);
}

export async function fantasyStandingsRows(db: Db, leagueId: string, throughWeek: number) {
  const teams = await many(db, 'select id, name from fantasy_teams where league_id = $1', [leagueId]);
  const ms = await many(db, `select * from fantasy_matchups where league_id = $1 and kind = 'regular' and week_number <= $2 and home_points is not null`, [leagueId, throughWeek]);
  const rec = new Map(teams.map(t => [t.id, { id: t.id, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 }]));
  for (const m of ms) {
    const h = rec.get(m.home_team_id)!, a = rec.get(m.away_team_id)!;
    h.pointsFor += m.home_points; h.pointsAgainst += m.away_points; a.pointsFor += m.away_points; a.pointsAgainst += m.home_points;
    if (!m.winner_id) { h.ties++; a.ties++; } else if (m.winner_id === h.id) { h.wins++; a.losses++; } else { a.wins++; h.losses++; }
  }
  return rankFantasy([...rec.values()]) as Array<{ id: string; wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number }>;
}

export async function snapshotFantasyStandings(db: Db, leagueId: string, week: number) {
  const rows = await fantasyStandingsRows(db, leagueId, week);
  await db.query('delete from fantasy_standings where league_id = $1 and week_number = $2', [leagueId, week]);
  const col = (f: (r: (typeof rows)[number], i: number) => unknown) => rows.map(f);
  await db.query('insert into fantasy_standings select $1::uuid, $2::int, s.* from unnest($3::uuid[], $4::int[], $5::int[], $6::int[], $7::numeric[], $8::numeric[], $9::int[]) s',
    [leagueId, week, col(r => r.id), col(r => r.wins), col(r => r.losses), col(r => r.ties), col(r => Math.round(r.pointsFor * 100) / 100), col(r => Math.round(r.pointsAgainst * 100) / 100), col((_, i) => i + 1)]);
}

/** The fantasy playoff pairs for the week after `finishedWeek`, best seed first. */
export async function fantasyPlayoffPairs(db: Db, l: any, finishedWeek: number): Promise<Array<[string, string]>> {
  const leagueId = l.id;
  if (l.playoff_teams === 0) return [];
  const plan = fantasyPlayoffPlan(l.playoff_teams, l.regular_weeks + 1);
  const step = plan.find(p => p.week === finishedWeek + 1);
  if (!step) return [];
  const seeds = (await fantasyStandingsRows(db, leagueId, l.regular_weeks)).slice(0, l.playoff_teams).map(r => r.id);
  const created: Array<[string, string]> = [];
  if (step.round === 'semifinal' || (step.round === 'final' && l.playoff_teams === 2)) {
    for (const [a, b] of step.pairs) created.push([seeds[a - 1]!, seeds[b - 1]!]);
  } else {
    const semis = await many(db, `select * from fantasy_matchups where league_id = $1 and kind = 'playoff' and week_number = $2`, [leagueId, finishedWeek]);
    const winners = semis.map(s => s.winner_id ?? (s.home_points >= s.away_points ? s.home_team_id : s.away_team_id));
    if (l.playoff_teams === 3) created.push([seeds[0]!, winners[0]]);
    else created.push(winners.sort((x, y) => seeds.indexOf(x) - seeds.indexOf(y)) as [string, string]);
  }
  return created;
}

/** Create the fantasy playoff matchups for the week after the regular season (and the final after semis). */
export async function scheduleFantasyPlayoffs(db: Db, leagueId: string, finishedWeek: number) {
  const l = await one(db, 'select * from leagues where id = $1', [leagueId]), created = await fantasyPlayoffPairs(db, l, finishedWeek);
  for (const [h, a] of created) {
    await db.query(`insert into fantasy_matchups (league_id, week_number, kind, home_team_id, away_team_id) values ($1,$2,'playoff',$3,$4)`, [leagueId, finishedWeek + 1, h, a]);
  }
  if (created.length && finishedWeek === l.regular_weeks) await db.query(`update leagues set status = 'playoffs' where id = $1`, [leagueId]);
  return created;
}

// Keep the board and settlement on the same priority rules.
async function waiverOrder(db: Db, leagueId: string, regularWeeks: number, standings: boolean) {
  if (standings) return (await fantasyStandingsRows(db, leagueId, regularWeeks)).reverse();
  return many<{ id: string }>(db, 'select id from fantasy_teams where league_id=$1 order by waiver_priority, id', [leagueId]);
}

export async function transactions(db: Db, leagueId: string, userId: string, now: Date) {
  const mine = await maybe(db, 'select id from fantasy_teams where league_id=$1 and user_id=$2', [leagueId, userId]);
  if (!mine) throw new HttpError(403, 'members_only');
  const l = await one(db, `select l.*, s.config from leagues l join seasons s on s.id=l.season_id where l.id=$1`, [leagueId]);
  const week = (await currentWeek(db, l.season_id, now)).week_number;
  const order = setting(l.config, 'fantasy.waiverOrder');
  const priority = await waiverOrder(db, leagueId, l.regular_weeks, order === 'standings');
  const teams = await many(db, `select t.id,t.name, array(select fighter_id from roster_entries r
    where r.fantasy_team_id=t.id and r.released_at is null order by r.acquired_at,r.fighter_id) roster
    from fantasy_teams t where t.league_id=$1 order by t.name`, [leagueId]);
  const claims = await many(db, `select id,fantasy_team_id,add_fighter_id,drop_fighter_id,week_number,status,created_at,processed_at
    from waiver_claims where league_id=$1 and (fantasy_team_id=$2 or status='won') order by created_at,id`, [leagueId,mine.id]);
  const trades = await many(db, `select o.*,
    array(select fighter_id from owner_trade_items where trade_id=o.id and from_team_id=o.proposer_id order by fighter_id) give,
    array(select fighter_id from owner_trade_items where trade_id=o.id and from_team_id=o.counterparty_id order by fighter_id) receive,
    (select count(*)::int from owner_trade_vetoes where trade_id=o.id) vetoes,
    exists(select 1 from owner_trade_vetoes where trade_id=o.id and fantasy_team_id=$2) voted
    from owner_trades o where league_id=$1 and (status in ('accepted','completed','vetoed','expired')
      or proposer_id=$2 or counterparty_id=$2) order by proposed_at desc,id`, [leagueId,mine.id]);
  return { mine: mine.id, out: (await teamsOut(db, l as any)).has(mine.id), now, week, order, priority: priority.map(t => t.id), teams, claims, trades,
    deadline: l.trade_deadline_week, vetoHours: l.trade_veto ? setting(l.config, 'fantasy.vetoHours') : 0,
    vetoesNeeded: vetoesNeeded(teams.length, setting(l.config, 'fantasy.vetoes')), claimHour: setting(l.config, 'fantasy.waivers') === 'day' ? setting(l.config, 'fantasy.waiverHour') : null };
}

/** Teams that are out of the playoffs: they missed them, can't reach them any more, or lost there. They don't claim. */
export async function teamsOut(db: Db, l: { id: string; status: string; regular_weeks: number; playoff_teams: number }): Promise<Set<string>> {
  if (!['active', 'playoffs', 'complete'].includes(l.status) || !l.playoff_teams) return new Set();
  const left = new Map<string, number>(), out = new Set<string>();
  for (const m of await many(db, 'select kind, home_team_id h, away_team_id a, home_points hp, away_points ap, winner_id from fantasy_matchups where league_id = $1', [l.id])) {
    if (m.kind === 'regular' && m.hp === null) for (const t of [m.h, m.a]) left.set(t, (left.get(t) ?? 0) + 1);
    if (m.kind === 'playoff' && m.hp !== null) out.add((m.winner_id ?? (m.hp >= m.ap ? m.h : m.a)) === m.h ? m.a : m.h);
  }
  for (const t of missedPlayoffs(await fantasyStandingsRows(db, l.id, l.regular_weeks), left, l.playoff_teams)) out.add(t);
  return out;
}

// Waivers ---------------------------------------------------------------------

export async function claimWaiver(db: Db, userId: string, teamId: string, add: string, drop: string | null, week: number, now: Date) {
  const t = await one(db, 'select * from fantasy_teams where id = $1', [teamId]);
  if (t.user_id !== userId) throw new HttpError(403, 'not_your_team');
  const l = await one(db, 'select id, status, roster_size, manager, regular_weeks, playoff_teams from leagues where id=$1 for update', [t.league_id]);
  if (l.manager) throw new HttpError(409, 'manager_league');
  if (!['active','playoffs'].includes(l.status)) throw new HttpError(409, 'rosters_closed');
  if ((await teamsOut(db, l as any)).has(teamId)) throw new HttpError(409, 'out_of_playoffs');
  if (!drop && (await roster(db, teamId)).length >= l.roster_size) throw new HttpError(400, 'choose_drop');
  const fa = await freeAgents(db, t.league_id);
  if (!fa.some(f => f.id === add)) throw new HttpError(409, 'not_a_free_agent');
  if (await maybe(db, `select 1 from waiver_claims where fantasy_team_id=$1 and add_fighter_id=$2 and status='pending'`, [teamId,add]))
    throw new HttpError(409, 'claim_pending');
  if (drop && !(await roster(db, teamId)).some(r => r.fighter_id === drop)) throw new HttpError(400, 'drop_not_on_roster');
  // By the season's own clock, and always after the team's other claims: they are tried in the order they were made.
  return one(db, `insert into waiver_claims (league_id, fantasy_team_id, add_fighter_id, drop_fighter_id, week_number, status, created_at) values ($1,$2,$3,$4,$5,'pending',
    greatest($6::timestamptz, (select max(created_at) + interval '1 millisecond' from waiver_claims where fantasy_team_id = $2 and status = 'pending'))) returning *`, [t.league_id, teamId, add, drop, week, now]);
}

/** The last time daily claims were due. Those made after it wait for the next day. */
export const claimsDue = async (db: Db, now: Date, hour: number): Promise<Date> => (await one(db, `select max(at) at from (select
  (($1::timestamptz at time zone 'America/New_York')::date - d + make_time($2, 0, 0)) at time zone 'America/New_York' at from generate_series(0, 1) d) x where at <= $1`, [now, hour])).at;

/** With `during`, the week is still on: claims with a fighter who has played wait, and so do those made after `during.until`. */
export async function runWaivers(db: Db, leagueId: string, now: Date, during?: { until?: Date }) {
  const l = await one(db, 'select * from leagues where id = $1 for update', [leagueId]);
  const { config } = await one(db, 'select config from seasons where id = $1', [l.season_id]);
  // Whoever has just gone out gets nothing more.
  await db.query(`update waiver_claims set status = 'cancelled', processed_at = $2 where league_id = $1 and status = 'pending' and fantasy_team_id = any($3::uuid[])`, [leagueId, now, [...await teamsOut(db, l as any)]]);
  const teams = await waiverOrder(db, leagueId, l.regular_weeks, setting(config, 'fantasy.waiverOrder') === 'standings');
  const locked = during ? await lockedNow(db, l.season_id, now) : new Set<string>();
  const claims = (await many(db, `select * from waiver_claims where league_id = $1 and status = 'pending' and ($2::timestamptz is null or created_at <= $2) order by created_at,id for update`, [leagueId, during?.until ?? null]))
    .filter(c => !locked.has(c.add_fighter_id) && !locked.has(c.drop_fighter_id));
  if (!claims.length) return { processed: 0 };
  const rosters = new Map<string, Set<string>>();
  for (const t of teams) rosters.set(t.id, new Set((await roster(db, t.id)).map(r => r.fighter_id)));
  const fa = new Set((await freeAgents(db, leagueId)).map(f => f.id));
  const before = new Map([...rosters].map(([k, v]) => [k, new Set(v)]));
  const r = processWaivers(teams.map(t => t.id), claims.map(c => ({ id: c.id, teamId: c.fantasy_team_id, add: c.add_fighter_id, drop: c.drop_fighter_id, createdAt: +c.created_at })),
    rosters, fa, l.roster_size);
  for (const [id, status] of r.results) await db.query('update waiver_claims set status = $2, processed_at = $3 where id = $1', [id, status, now]);
  for (const [teamId, after] of rosters) {
    const prev = before.get(teamId)!;
    if (during) await swapSlots(db, l.season_id, teamId, now, [...prev], [...prev].filter(f => !after.has(f)), [...after].filter(f => !prev.has(f)));
    for (const f of prev) if (!after.has(f)) await db.query('update roster_entries set released_at = $3 where fantasy_team_id = $1 and fighter_id = $2 and released_at is null', [teamId, f, now]);
    for (const f of after) if (!prev.has(f)) await db.query(`insert into roster_entries (league_id, fantasy_team_id, fighter_id, acquired_via, acquired_at) values ($1,$2,$3,'waiver',$4)`, [leagueId, teamId, f, now]);
  }
  for (const [i, teamId] of r.priority.entries()) await db.query('update fantasy_teams set waiver_priority = $2 where id = $1', [teamId, i + 1]);
  return { processed: claims.length };
}

// Owner trades -----------------------------------------------------------------

export async function proposeTrade(db: Db, userId: string, input: { fromTeamId: string; toTeamId: string; give: string[]; get: string[] }, week: number, now: Date) {
  const from = await one(db, 'select t.*, l.trade_deadline_week, l.status, l.manager from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1', [input.fromTeamId]);
  if (from.manager) throw new HttpError(409, 'manager_league');
  if (from.user_id !== userId) throw new HttpError(403, 'not_your_team');
  if (!['active','playoffs'].includes(from.status)) throw new HttpError(409, 'rosters_closed');
  if (week > from.trade_deadline_week) throw new HttpError(409, 'trade_deadline_passed');
  const to = await one(db, 'select * from fantasy_teams where id = $1', [input.toTeamId]);
  if (to.league_id !== from.league_id || to.id === from.id) throw new HttpError(400, 'bad_counterparty');
  if (!Array.isArray(input.give) || !Array.isArray(input.get) || !input.give.length || !input.get.length) throw new HttpError(400, 'empty_trade');
  if ([input.give,input.get].some(ids => new Set(ids).size !== ids.length)) throw new HttpError(400, 'duplicate_fighter');
  if (input.give.length !== input.get.length) throw new HttpError(400, 'uneven_trade', 'rosters are fixed size: trade the same number of fighters each way');
  const fr = (await roster(db, from.id)).map(r => r.fighter_id), tr = (await roster(db, to.id)).map(r => r.fighter_id);
  if (!input.give.every(f => fr.includes(f)) || !input.get.every(f => tr.includes(f))) throw new HttpError(400, 'not_on_roster');
  const trade = await one(db, `insert into owner_trades (league_id, proposer_id, counterparty_id, status, proposed_at) values ($1,$2,$3,'proposed',$4) returning *`,
    [from.league_id, from.id, to.id, now]);
  for (const f of input.give) await db.query('insert into owner_trade_items values ($1,$2,$3)', [trade.id, from.id, f]);
  for (const f of input.get) await db.query('insert into owner_trade_items values ($1,$2,$3)', [trade.id, to.id, f]);
  return trade;
}

export async function respondTrade(db: Db, userId: string, tradeId: string, action: 'accept' | 'reject' | 'cancel', now: Date) {
  const t = await one(db, `select o.*, c.user_id counter_user, p.user_id proposer_user, l.trade_veto, l.trade_deadline_week, l.status league_status, l.season_id, s.config from owner_trades o
    join fantasy_teams c on c.id = o.counterparty_id join fantasy_teams p on p.id = o.proposer_id join leagues l on l.id = o.league_id join seasons s on s.id = l.season_id where o.id = $1 for update of o`, [tradeId]);
  if (t.status !== 'proposed') throw new HttpError(409, 'not_pending');
  if (action === 'cancel') {
    if (t.proposer_user !== userId) throw new HttpError(403, 'not_your_trade');
    await db.query(`update owner_trades set status = 'cancelled' where id = $1`, [tradeId]);
    return { status: 'cancelled' };
  }
  if (t.counter_user !== userId) throw new HttpError(403, 'not_your_trade');
  if (action === 'reject') { await db.query(`update owner_trades set status = 'rejected' where id = $1`, [tradeId]); return { status: 'rejected' }; }
  if (!['active','playoffs'].includes(t.league_status)) throw new HttpError(409, 'rosters_closed');
  if ((await currentWeek(db, t.season_id, now)).week_number > t.trade_deadline_week) throw new HttpError(409, 'trade_deadline_passed');
  const vetoHours = t.trade_veto ? setting(t.config, 'fantasy.vetoHours') : 0;
  const deadline = new Date(now.getTime() + vetoHours * 3600 * 1000);
  await db.query(`update owner_trades set status = 'accepted', accepted_at = $2, veto_deadline = $3 where id = $1`, [tradeId, now, deadline]);
  if (!vetoHours) return completeTrade(db, tradeId, now);
  return { status: 'accepted', vetoDeadline: deadline };
}

export async function vetoTrade(db: Db, userId: string, tradeId: string, now: Date) {
  const t = await one(db, 'select * from owner_trades where id = $1 for update', [tradeId]);
  if (t.status !== 'accepted' || now >= t.veto_deadline) throw new HttpError(409, 'veto_closed');
  const mine = await maybe(db, 'select id from fantasy_teams where league_id = $1 and user_id = $2', [t.league_id, userId]);
  if (!mine || mine.id === t.proposer_id || mine.id === t.counterparty_id) throw new HttpError(403, 'cannot_veto');
  await db.query('insert into owner_trade_vetoes (trade_id, fantasy_team_id, cast_at) values ($1,$2,$3) on conflict do nothing', [tradeId, mine.id, now]);
  return { ok: true };
}

/** True if any of the fighters has played in a week that isn't finalized yet. */
/** Fighters who have played, or are about to, in a week that isn't final yet. */
async function lockedNow(db: Db, seasonId: string, now: Date) {
  const all = new Set<string>();
  const weeks = await many(db, 'select week_number from season_weeks where season_id = $1 and starts_at <= $2 and finalized_at is null', [seasonId, now]);
  for (const w of weeks) for (const f of await lockedFighters(db, seasonId, w.week_number, now)) all.add(f);
  return all;
}

/** Each arriving fighter takes a departing fighter's slot this week, so a bench fighter who already played can't move up. One who replaces nobody sits on the bench. */
async function swapSlots(db: Db, seasonId: string, teamId: string, now: Date, had: string[], out: string[], incoming: string[]) {
  if (!out.length && !incoming.length) return;
  const { week_number: week } = await currentWeek(db, seasonId, now);
  if ((await one(db, 'select finalized_at from season_weeks where season_id = $1 and week_number = $2', [seasonId, week])).finalized_at) return;
  const { starters } = await lineup(db, teamId, week), rows = had.map(f => [out.includes(f) ? incoming[out.indexOf(f)] : f, starters.includes(f) ? 'starter' : 'bench']);
  await db.query('delete from lineup_slots where fantasy_team_id = $1 and week_number = $2', [teamId, week]);
  for (const [f, slot] of [...rows, ...incoming.slice(out.length).map(f => [f, 'bench'])]) if (f) await db.query('insert into lineup_slots values ($1,$2,$3,$4)', [teamId, week, f, slot]);
}

/**
 * Finish an accepted trade once its veto window has passed. If a traded fighter has already played this week, the trade
 * stays accepted and tick() retries it, so it goes through after the week is finalized and the points stay put.
 */
export async function completeTrade(db: Db, tradeId: string, now: Date) {
  const t = await one(db, `select o.*, (select count(*)::int from fantasy_teams where league_id = o.league_id) teams, l.trade_veto, l.season_id, s.config
    from owner_trades o join leagues l on l.id = o.league_id join seasons s on s.id = l.season_id where o.id = $1 for update of o`, [tradeId]);
  if (t.status !== 'accepted') return { status: t.status };
  const { v } = await one(db, 'select count(*)::int v from owner_trade_vetoes where trade_id = $1', [tradeId]);
  if (tradeVetoed(t.teams, v, t.trade_veto, setting(t.config, 'fantasy.vetoes'))) {
    await db.query(`update owner_trades set status = 'vetoed' where id = $1`, [tradeId]);
    return { status: 'vetoed' };
  }
  const items = await many(db, 'select * from owner_trade_items where trade_id = $1', [tradeId]);
  const rosters = new Map<string, string[]>();
  for (const teamId of [t.proposer_id, t.counterparty_id]) rosters.set(teamId, (await roster(db, teamId)).map(r => r.fighter_id));
  if (items.some(it => !rosters.get(it.from_team_id)!.includes(it.fighter_id))) {
    await db.query(`update owner_trades set status = 'expired' where id = $1`, [tradeId]);
    return { status: 'expired' };
  }
  const locked = await lockedNow(db, t.season_id, now);
  if (items.some(it => locked.has(it.fighter_id))) return { status: 'accepted', waitingForWeekEnd: true };

  for (const teamId of [t.proposer_id, t.counterparty_id]) await swapSlots(db, t.season_id, teamId, now, rosters.get(teamId)!,
    items.filter(it => it.from_team_id === teamId).map(it => it.fighter_id), items.filter(it => it.from_team_id !== teamId).map(it => it.fighter_id));
  for (const it of items) {
    await db.query('update roster_entries set released_at = $3 where fantasy_team_id = $1 and fighter_id = $2 and released_at is null', [it.from_team_id, it.fighter_id, now]);
    const toTeam = it.from_team_id === t.proposer_id ? t.counterparty_id : t.proposer_id;
    await db.query(`insert into roster_entries (league_id, fantasy_team_id, fighter_id, acquired_via, acquired_at) values ($1,$2,$3,'trade',$4)`, [t.league_id, toTeam, it.fighter_id, now]);
  }
  await db.query(`update owner_trades set status = 'completed', completed_at = $2 where id = $1`, [tradeId, now]);
  return { status: 'completed' };
}
