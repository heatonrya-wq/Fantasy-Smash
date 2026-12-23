// Where an admin steps in while a season runs: votes, owner trades, waiver claims, live drafts, league chat, and making or deleting a league.

import { isDeepStrictEqual } from 'node:util';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { openSeason, record, relockSet, whole, type Change, type Editor } from './admin.js';
import * as fantasy from './fantasy.js';
import { clock, open, playedSoFar, rostersOf, setRosters, userBy } from './leagues.js';
import { recalculateLeague } from './results.js';
import { closeWindow, liveTally, resultOf } from './votes.js';
import { hideLine, talkView } from './aiTalk.js';
import { emptySeats } from './managerDraft.js';
import { wipe } from './wipe.js';

const MINUTE = 60_000;

// Votes -----------------------------------------------------------------------------

const WINDOW = `select w.*, t.name team, s.scheduled_at, s.status set_status, sw.week_number week, sw.ends_at week_ends, sw.finalized_at, se.config, se.test_now
  from vote_windows w join cpu_teams t on t.id = w.cpu_team_id join seasons se on se.id = w.season_id left join sets s on s.id = w.set_id
  left join season_weeks sw on sw.season_id = w.season_id and case when w.set_id is null then w.opens_at >= sw.starts_at and w.opens_at < sw.ends_at else sw.id = s.week_id end`;

/** When a vote has to be over: a match vote when the match locks, a weekly one when its week ends. */
const latest = (w: any): Date => (w.set_id ? new Date(+w.scheduled_at - w.config.gameDayVote.closesMinutesBefore * MINUTE) : w.week_ends);
/** Whether its result can still change anything. */
const counts = (w: any) => (w.set_id ? ['scheduled', 'voting', 'locked'].includes(w.set_status) : w.status !== 'applied' && !w.finalized_at);

/** Every vote whose result can still change something. Totals and how many people voted, but never who voted for what. */
export async function votesView(db: Db, seasonId: string, now: Date) {
  const season = await one(db, 'select test_now from seasons where id = $1', [seasonId]), at: Date = season.test_now ?? now;
  const windows = (await many(db, `${WINDOW} where w.season_id = $1 and (w.status <> 'applied' or s.status = 'locked') and (w.set_id is null or s.status in ('scheduled','voting','locked')) and w.closes_at > $2 order by w.closes_at, t.name`,
    [seasonId, new Date(+at - 14 * 24 * 60 * MINUTE)])).filter(counts);
  const questions = await many(db, `select q.*, (select count(*)::int from ballots b where b.question_id = q.id) voters from vote_questions q where q.window_id = any($1) order by q.type, q.prompt`, [windows.map(w => w.id)]);
  const out = [];
  for (const w of windows) {
    const shown = [];
    for (const q of questions.filter(q => q.window_id === w.id)) {
      const t = await liveTally(db, q.id), won: any[] | null = q.result && (q.result.values ?? (q.result.value ? [q.result.value] : []));
      const values = won && await many(db, 'select id, value from vote_options where question_id = $1', [q.id]);
      shown.push({ id: q.id, prompt: q.prompt, type: q.type, count: q.params.count ?? 1, voters: q.voters, options: t.options, decided: (q.params.decided ?? null) as string[] | null,
        winners: values && values.filter(o => won!.some(v => isDeepStrictEqual(v, o.value))).map(o => o.id as string) });
    }
    out.push({ id: w.id, team: w.team, setId: w.set_id, week: w.week, status: w.status, opensAt: w.opens_at, closesAt: w.closes_at, latest: latest(w), locked: w.set_status === 'locked', questions: shown });
  }
  return { now: at, windows: out };
}

/** Sets what a vote decides, whatever the ballots say. An empty list means nothing wins. Null lets the ballots decide again. */
export async function decideVote(db: Db, by: Editor, questionId: string, choice: unknown): Promise<Change> {
  const { window_id } = await one(db, 'select window_id from vote_questions where id::text = $1', [questionId]);
  await db.query('select 1 from vote_windows where id = $1 for update', [window_id]);
  const w = await one(db, `${WINDOW} where w.id = $1`, [window_id]), q = await one(db, 'select * from vote_questions where id::text = $1', [questionId]);
  if (!counts(w)) throw new HttpError(409, 'vote_applied');
  const options = (await many(db, 'select id from vote_options where question_id = $1', [q.id])).map(o => o.id);
  if (choice !== null && (!Array.isArray(choice) || new Set(choice).size !== choice.length || choice.length > (q.params.count ?? 1) || !choice.every(o => options.includes(o)))) throw new HttpError(400, 'bad_vote_choice');
  const { decided = null, ...params } = q.params;
  await db.query('update vote_questions set params = $2 where id = $1', [q.id, choice === null ? params : { ...params, decided: choice }]);
  if (['closed', 'applied'].includes(w.status)) await db.query('update vote_questions set result = $2 where id = $1', [q.id, await resultOf(db, q.id)]);
  if (w.set_status === 'locked') await relockSet(db, by, w.set_id); // so the match uses it
  return record(db, by, w.season_id, 'vote.decide', 'vote_questions', q.id, { decided }, { decided: choice, team: w.team, prompt: q.prompt });
}

/** Closes a vote now, gives it longer, or opens one that has closed again. */
export async function timeVote(db: Db, by: Editor, windowId: string, input: any): Promise<Change> {
  await one(db, 'select 1 from vote_windows where id::text = $1 for update', [windowId]);
  const w = await one(db, `${WINDOW} where w.id::text = $1`, [windowId]), now: Date = w.test_now ?? by.now;
  if (!counts(w) || w.set_status === 'locked') throw new HttpError(409, 'vote_applied');
  const said = { status: w.status, closesAt: w.closes_at.toISOString() }, about = { team: w.team };
  if (input.close === true) {
    if (w.status !== 'open') throw new HttpError(409, 'window_closed');
    await db.query('update vote_windows set closes_at = $2 where id = $1', [w.id, now]);
    await closeWindow(db, w.id);
    return record(db, by, w.season_id, 'vote.time', 'vote_windows', w.id, said, { status: 'closed', closesAt: now.toISOString(), ...about });
  }
  const closes = typeof input.closesAt === 'string' ? new Date(input.closesAt) : new Date(NaN);
  if (Number.isNaN(+closes) || closes <= now || closes > latest(w)) throw new HttpError(400, 'bad_vote_end');
  await db.query(`update vote_windows set status = 'open', closes_at = $2 where id = $1`, [w.id, closes]);
  await db.query('update vote_questions set result = null where window_id = $1', [w.id]);
  if (w.set_id) await db.query(`update sets set status = 'voting' where id = $1 and status = 'scheduled'`, [w.set_id]);
  return record(db, by, w.season_id, 'vote.time', 'vote_windows', w.id, said, { status: 'open', closesAt: closes.toISOString(), ...about });
}

// Owner trades and waivers ------------------------------------------------------------

export async function movesView(db: Db, leagueId: string) {
  const items = `(select coalesce(json_agg(json_build_object('teamId', i.from_team_id, 'fighterId', i.fighter_id)), '[]') from owner_trade_items i where i.trade_id = o.id)`;
  return {
    trades: await many(db, `select o.id, o.status, o.proposer_id "fromId", o.counterparty_id "toId", o.proposed_at "at", o.veto_deadline "vetoUntil", ${items} items,
      (select count(*)::int from owner_trade_vetoes v where v.trade_id = o.id) vetoes from owner_trades o where o.league_id = $1 order by (o.status in ('proposed','accepted')) desc, o.proposed_at desc limit 40`, [leagueId]),
    claims: await many(db, `select id, fantasy_team_id "teamId", add_fighter_id "add", drop_fighter_id "drop", created_at "at" from waiver_claims where league_id = $1 and status = 'pending' order by created_at, id`, [leagueId]),
    messages: await many(db, `select m.id, m.kind, m.body, m.created_at "at", u.handle, u.id "userId", u.muted from league_messages m left join users u on u.id = m.user_id where m.league_id = $1 and m.ai_line_id is null order by m.created_at desc, m.id desc limit 100`, [leagueId]),
    talk: await talkView(db, leagueId),
  };
}

/** finish: skip the rest of the veto time. block: it doesn't happen. reverse: give everyone back after it went through. */
export async function ruleOnTrade(db: Db, by: Editor, tradeId: string, action: unknown): Promise<Change> {
  const { league_id } = await one(db, 'select league_id from owner_trades where id::text = $1', [tradeId]), { season, l } = await open(db, league_id);
  const t = await one(db, 'select * from owner_trades where id::text = $1 for update', [tradeId]);
  let status: string;
  if (action === 'finish') {
    if (t.status !== 'accepted') throw new HttpError(409, 'trade_not_accepted');
    await db.query('delete from owner_trade_vetoes where trade_id = $1', [t.id]);
    await db.query('update owner_trades set veto_deadline = $2 where id = $1', [t.id, clock(season, by)]); // nobody can veto it any more
    await fantasy.completeTrade(db, t.id, clock(season, by));
    ({ status } = await one(db, 'select status from owner_trades where id = $1', [t.id]));
  } else if (action === 'block') {
    if (!['proposed', 'accepted'].includes(t.status)) throw new HttpError(409, 'trade_is_over');
    status = 'vetoed';
    await db.query('update owner_trades set status = $2 where id = $1', [t.id, status]);
  } else if (action === 'reverse') {
    if (t.status !== 'completed') throw new HttpError(409, 'trade_not_completed');
    const items = await many(db, 'select * from owner_trade_items where trade_id = $1', [t.id]), rosters = await rostersOf(db, l.id), next: Record<string, string[]> = {};
    for (const team of [t.proposer_id, t.counterparty_id]) {
      const got = items.filter(i => i.from_team_id !== team).map(i => i.fighter_id), gave = items.filter(i => i.from_team_id === team).map(i => i.fighter_id);
      if (!got.every(f => rosters[team]!.includes(f))) throw new HttpError(409, 'roster_has_changed');
      next[team] = [...rosters[team]!.filter(f => !got.includes(f)), ...gave];
    }
    await setRosters(db, by, l.id, next);
    status = 'cancelled';
    await db.query('update owner_trades set status = $2 where id = $1', [t.id, status]);
  } else throw new HttpError(400, 'bad_setting');
  return record(db, by, season.id, 'league.trade', 'owner_trades', t.id, { status: t.status }, { status, action, leagueId: l.id });
}

/** approve: the claim goes through now, whatever the waiver order. cancel: it is dropped. */
export async function ruleOnClaim(db: Db, by: Editor, claimId: string, action: unknown): Promise<Change> {
  const { league_id } = await one(db, 'select league_id from waiver_claims where id::text = $1', [claimId]), { season, l } = await open(db, league_id);
  const c = await one(db, 'select * from waiver_claims where id::text = $1 for update', [claimId]);
  if (c.status !== 'pending') throw new HttpError(409, 'claim_is_over');
  if (action !== 'approve' && action !== 'cancel') throw new HttpError(400, 'bad_setting');
  if (action === 'approve') {
    const rosters = await rostersOf(db, l.id), had = rosters[c.fantasy_team_id]!;
    if (Object.values(rosters).flat().includes(c.add_fighter_id)) throw new HttpError(409, 'fighter_on_two_rosters');
    if (c.drop_fighter_id && !had.includes(c.drop_fighter_id)) throw new HttpError(409, 'roster_has_changed');
    await setRosters(db, by, l.id, { [c.fantasy_team_id]: [...had.filter(f => f !== c.drop_fighter_id), c.add_fighter_id] });
  }
  const status = action === 'approve' ? 'won' : 'cancelled';
  await db.query('update waiver_claims set status = $2, processed_at = $3 where id = $1', [c.id, status, clock(season, by)]);
  return record(db, by, season.id, 'league.claim', 'waiver_claims', c.id, { status: 'pending' }, { status, leagueId: l.id });
}

/** Settles every waiting claim now, in waiver order, instead of when the week ends. */
export async function waiversNow(db: Db, by: Editor, leagueId: string): Promise<Change> {
  const { season, l } = await open(db, leagueId), now = clock(season, by);
  const claims = await many(db, `select add_fighter_id, drop_fighter_id from waiver_claims where league_id = $1 and status = 'pending'`, [l.id]);
  if (!claims.length) throw new HttpError(409, 'no_claims');
  const played = await playedSoFar(db, season, now);
  if (claims.some(c => played.has(c.add_fighter_id) || played.has(c.drop_fighter_id))) throw new HttpError(409, 'fighter_has_played');
  const { processed } = await fantasy.runWaivers(db, l.id, now, {});
  if (!processed) throw new HttpError(409, 'fighter_has_played');
  return record(db, by, season.id, 'league.waivers', 'leagues', l.id, {}, { claims: processed });
}

/** Points on top of what a team's starters score in a week. Below zero takes points away. */
export async function adjustPoints(db: Db, by: Editor, teamId: string, week: number, points: unknown): Promise<Change> {
  const { league_id, name } = await one(db, 'select league_id, name from fantasy_teams where id::text = $1', [teamId]), { season, l } = await open(db, league_id);
  if (typeof points !== 'number' || !Number.isFinite(points) || Math.abs(points) > 1000) throw new HttpError(400, 'bad_extra_points');
  if (!Number.isInteger(week) || !await maybe(db, 'select 1 from season_weeks where season_id = $1 and week_number = $2', [season.id, week])) throw new HttpError(400, 'bad_setting');
  const value = Math.round(points * 100) / 100, old = await maybe(db, 'select points::float from fantasy_adjustments where fantasy_team_id = $1 and week_number = $2', [teamId, week]);
  if (value) await db.query('insert into fantasy_adjustments values ($1,$2,$3) on conflict (fantasy_team_id, week_number) do update set points = excluded.points', [teamId, week, value]);
  else await db.query('delete from fantasy_adjustments where fantasy_team_id = $1 and week_number = $2', [teamId, week]);
  await recalculateLeague(db, l, week);
  return record(db, by, season.id, 'league.points', 'fantasy_teams', teamId, { week, points: old?.points ?? 0 }, { week, points: value, name });
}

// Drafts --------------------------------------------------------------------------------

export async function runDraft(db: Db, by: Editor, leagueId: string, input: any): Promise<Change> {
  const { season, l } = await open(db, leagueId), now = clock(season, by);
  const done = (after: object) => record(db, by, season.id, 'league.draft_step', 'leagues', l.id, {}, { action: input.action, ...after });
  if (!['setup', 'drafting'].includes(season.phase)) throw new HttpError(409, 'season_has_started');
  if (input.action === 'start') {
    const teams = (await many(db, 'select id from fantasy_teams where league_id = $1', [l.id])).map(t => t.id), order = input.order ?? null;
    if (order !== null && (!Array.isArray(order) || order.length !== teams.length || new Set(order).size !== order.length || !order.every(t => teams.includes(t)))) throw new HttpError(400, 'bad_draft_order');
    await fantasy.beginDraft(db, l.id, now, Math.random, order);
    return done(order ? { order } : {});
  }
  const d = await maybe(db, 'select * from drafts where league_id = $1 for update', [l.id]);
  if (!d) throw new HttpError(409, 'draft_not_live');
  if (input.action === 'restart') {
    // Back to before the draft: owners stay, so people can be added, removed or put in another order.
    if (await maybe(db, `select 1 from owner_trades where league_id = $1 union all select 1 from waiver_claims where league_id = $1 union all select 1 from manager_trades where league_id = $1 limit 1`, [l.id])) throw new HttpError(409, 'league_has_moves');
    await db.query('delete from lineup_slots where fantasy_team_id in (select id from fantasy_teams where league_id = $1)', [l.id]);
    for (const table of ['roster_entries', 'fantasy_matchups', 'draft_picks', 'drafts']) await db.query(`delete from ${table} where league_id = $1`, [l.id]);
    if (l.manager) await emptySeats(db, l.id);
    await db.query('update fantasy_teams set draft_slot = null where league_id = $1', [l.id]);
    await db.query(`update leagues set status = 'forming', draft_at = null where id = $1`, [l.id]); // no time, or it would start again at once
    return done({});
  }
  if (!['live', 'paused'].includes(d.status)) throw new HttpError(409, 'draft_not_live');
  const deadline = () => db.query(`update drafts set pick_deadline = $2::timestamptz + ${fantasy.CLOCK} where league_id = $1`, [l.id, now]);
  if (input.action === 'clock') {
    if (!whole(input.seconds, [10, 32_000])) throw new HttpError(400, 'bad_setting');
    await db.query('update drafts set pick_seconds = $2, early_rounds = null, early_seconds = null where league_id = $1', [l.id, input.seconds]); // one clock from here on
    await deadline();
    return done({ seconds: input.seconds });
  }
  if (input.action === 'pick') { // for whoever is on the clock. Without a fighter it picks as if their time ran out.
    if (d.status !== 'live') throw new HttpError(409, 'draft_not_live');
    const fighterId = input.fighterId || null;
    await fantasy.makePick(db, null, l.id, fighterId, now);
    return done({ pick: d.current_pick, fighterId });
  }
  if (input.action === 'undo') {
    const pick = await maybe(db, 'select * from draft_picks where league_id = $1 and pick_number = $2', [l.id, d.current_pick - 1]);
    if (!pick?.fighter_id) throw new HttpError(409, 'pick_not_made');
    await db.query('delete from roster_entries where fantasy_team_id = $1 and fighter_id = $2 and released_at is null', [pick.fantasy_team_id, pick.fighter_id]);
    await db.query('update draft_picks set fighter_id = null, autopicked = false where id = $1', [pick.id]);
    await db.query('update drafts set current_pick = $2 where league_id = $1', [l.id, pick.pick_number]);
    await deadline();
    return done({ pick: pick.pick_number, fighterId: pick.fighter_id });
  }
  throw new HttpError(400, 'bad_setting');
}

// Seasons ---------------------------------------------------------------------------------

/** Hides an open season again, until its first week starts. Its leagues stay and come back when it opens. */
export async function hideSeason(db: Db, by: Editor, seasonId: string): Promise<Change> {
  const season = await openSeason(db, seasonId);
  if (season.phase !== 'drafting') throw new HttpError(409, 'season_has_started');
  await db.query(`update seasons set phase = 'setup' where id = $1`, [season.id]);
  return record(db, by, season.id, 'season.hide', 'seasons', season.id, { phase: 'drafting' }, { phase: 'setup' });
}

const notPlaying = async (db: Db, seasonId: string) => {
  if (await maybe(db, `select 1 from sets where season_id = $1 and status = 'live'`, [seasonId])) throw new HttpError(409, 'match_is_live');
};

/** Ends a season before it is played out. It is also paused, so nothing left on the schedule starts. */
export async function endSeason(db: Db, by: Editor, seasonId: string): Promise<Change> {
  const season = await openSeason(db, seasonId), leagues = await many(db, `select id, status from leagues where season_id = $1 and status <> 'complete'`, [season.id]);
  if (season.phase === 'complete') throw new HttpError(409, 'season_over');
  await notPlaying(db, season.id);
  await db.query(`update seasons set phase = 'complete', paused_at = coalesce(paused_at, $2) where id = $1`, [season.id, clock(season, by)]);
  await db.query(`update leagues set status = 'complete' where season_id = $1`, [season.id]);
  return record(db, by, season.id, 'season.end', 'seasons', season.id, { phase: season.phase, leagues: Object.fromEntries(leagues.map(l => [l.id, l.status])) }, { phase: 'complete' });
}

/** Takes back an early end. The season stays paused, so its matches can be moved before it continues. */
export async function reopenSeason(db: Db, by: Editor, seasonId: string): Promise<Change> {
  const season = await openSeason(db, seasonId), last = await maybe(db, `select action, before from audit_log where season_id = $1 and action in ('season.end','season.reopen') order by id desc limit 1`, [season.id]);
  if (season.phase !== 'complete' || last?.action !== 'season.end') throw new HttpError(409, 'season_played_out');
  await db.query('update seasons set phase = $2 where id = $1', [season.id, last.before.phase]);
  for (const [id, status] of Object.entries(last.before.leagues)) await db.query('update leagues set status = $2 where id::text = $1', [id, status]);
  return record(db, by, season.id, 'season.reopen', 'seasons', season.id, { phase: 'complete' }, { phase: last.before.phase });
}

/** Why season `s` can't be deleted now, or null. The list says it up front and deleting checks it again. */
const DELETE_BLOCKED = `case
  when exists (select 1 from sets where season_id = s.id and status = 'live') then 'match_is_live'
  when exists (select 1 from test_runs where season_id = s.id and status in ('running','waiting') and updated_at > now() - interval '30 seconds') then 'run_is_on' end`;

/** Every season, hidden and test ones too, with what would go with it if it were deleted. */
export const seasonList = (db: Db) => many(db, `select s.id, s.game_id, s.number, s.name, s.phase, s.starts_on, s.test_now is not null test, coalesce(s.config->'singles' = 'true', false) singles,
    (select count(*)::int from cpu_teams where season_id = s.id) teams, (select count(*)::int from sets where season_id = s.id and kind <> 'exhibition') matches,
    (select count(*)::int from vote_windows where season_id = s.id) votes, (select count(*)::int from leagues where season_id = s.id) leagues, ${DELETE_BLOCKED} blocked
  from seasons s order by s.starts_on desc, s.game_id, s.number desc`);

/** Gone for good, with its teams, matches, votes and fantasy leagues. `name` has to match, so nobody deletes the wrong one. Spaces around a pasted name don't count. */
export async function deleteSeason(db: Db, by: Editor, seasonId: string, name: unknown): Promise<Change> {
  const season = await openSeason(db, seasonId);
  if (typeof name !== 'string' || name.trim() !== season.name.trim()) throw new HttpError(409, 'wrong_season_name');
  const { blocked } = await one(db, `select ${DELETE_BLOCKED} blocked from seasons s where s.id = $1`, [season.id]);
  if (blocked) throw new HttpError(409, blocked);
  await wipe(db, 'seasons', season.id);
  return record(db, by, null, 'season.delete', 'seasons', season.id, { name: season.name }, {});
}

// Leagues and their chat -------------------------------------------------------------------

export async function makeLeague(db: Db, by: Editor, seasonId: string, input: any): Promise<Change> {
  const owner = await userBy(db, input.commissioner), season = await openSeason(db, seasonId);
  if (input.draftAt) await fantasy.checkDraftTime(db, season.id, input.draftAt, season.test_now ?? by.now);
  const l = await fantasy.createLeague(db, owner.id, { seasonId: season.id, name: input.name, visibility: input.visibility, maxTeams: input.maxTeams, draftAt: input.draftAt || undefined, teamName: input.teamName });
  await record(db, by, season.id, 'league.create', 'leagues', l.id, {}, { name: l.name, commissioner: owner.handle });
  return { id: l.id };
}

/** Gone for good, with its teams, rosters, results and chat. `name` has to match, so nobody deletes the wrong one. */
export async function deleteLeague(db: Db, by: Editor, leagueId: string, name: unknown): Promise<Change> {
  const { season, l } = await open(db, leagueId);
  if (name !== l.name) throw new HttpError(409, 'wrong_name');
  await wipe(db, 'leagues', l.id);
  return record(db, by, season.id, 'league.delete', 'leagues', l.id, { name: l.name }, {});
}

/** Old invite links and codes stop working. People already in the league stay. */
export async function newInvite(db: Db, by: Editor, leagueId: string): Promise<Change> {
  const { season, l } = await open(db, leagueId);
  await db.query('update leagues set invite_code = $2 where id = $1', [l.id, fantasy.inviteCode()]);
  return record(db, by, season.id, 'league.invite', 'leagues', l.id, {}, { changed: true });
}

/** A notice in one league's chat. Its members also get it in their inbox. */
export async function tellLeague(db: Db, by: Editor, leagueId: string, text: unknown): Promise<Change> {
  const { season, l } = await open(db, leagueId), body = typeof text === 'string' ? text.trim() : '';
  if (!body || body.length > 1000 || body.includes('\0')) throw new HttpError(400, 'bad_message');
  const m = await one(db, `insert into league_messages (league_id, kind, body, created_at) values ($1,'announcement',$2,clock_timestamp()) returning id`, [l.id, `From an admin: ${body}`]);
  return record(db, by, season.id, 'league.tell', 'league_messages', m.id, {}, { leagueId: l.id });
}

/** Takes a chat message away, also from inboxes. The history says whose it was, not what it said. */
export async function deleteMessage(db: Db, by: Editor, messageId: string): Promise<Change> {
  const line = (await maybe(db, 'select ai_line_id from league_messages where id::text = $1', [messageId]))?.ai_line_id;
  if (line) return hideLine(db, by, line);
  const m = await one(db, `select m.*, l.season_id, u.handle from league_messages m join leagues l on l.id = m.league_id left join users u on u.id = m.user_id where m.id::text = $1`, [messageId]);
  await db.query(`delete from notifications where data->>'messageId' = $1::text`, [m.id]);
  await db.query('delete from league_messages where id = $1', [m.id]);
  return record(db, by, m.season_id, 'league.message', 'league_messages', m.id, { by: m.handle ?? 'the site' }, { deleted: true });
}
