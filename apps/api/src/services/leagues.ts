// Admin edits to any fantasy league (B.19): its settings, owners, rosters, lineups, draft and matchups.
// A fighter is only ever on one roster in a league. Edits to finished weeks score those weeks again.

import { isDeepStrictEqual } from 'node:util';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { ids, only, openSeason, record, undoers, whole, type Change, type Editor } from './admin.js';
import { checkDraftTime, checkSize, checkVisibility, cleanName, CLOCK, joinLeague, lineup, lockedFighters, ownRules, pickForAbsent, roster, setLineup } from './fantasy.js';
import { tradesForAdmin } from './managerTrades.js';
import { recalculateLeague } from './results.js';
import { currentWeek, fightersIn } from './season.js';
import { movesView } from './stepIn.js';
import { checkLeagueSizes } from './settings.js';

export async function open(db: Db, leagueId: string) {
  const { season_id } = await one(db, 'select season_id from leagues where id = $1', [leagueId]);
  const season = await openSeason(db, season_id);
  return { season, l: await one(db, 'select l.*, $2::int season_weeks from leagues l where l.id = $1 for update', [leagueId, season.regular_weeks]) };
}
export const clock = (season: any, by: Editor): Date => season.test_now ?? by.now;
export const userBy = async (db: Db, handle: unknown) => {
  const u = typeof handle === 'string' ? await maybe(db, `select id, handle from users where lower(handle) = lower($1) and status = 'active'`, [handle.trim().replace(/^@/, '')]) : null;
  if (!u) throw new HttpError(400, 'unknown_user');
  return u;
};

export async function leaguesOf(db: Db, seasonId: string) {
  return many(db, `select l.id, l.name, l.visibility, l.status, l.max_teams "maxTeams", u.handle commissioner, (select count(*)::int from fantasy_teams t where t.league_id = l.id) teams
    from leagues l join users u on u.id = l.commissioner_id where l.season_id = $1 order by l.name`, [seasonId]);
}

const settingsOf = (l: any) => ({
  name: l.name, visibility: l.visibility, maxTeams: l.max_teams, draftAt: l.draft_at?.toISOString() ?? null, rosterSize: l.roster_size, starters: l.starters, playoffTeams: l.playoff_teams,
  tradeVeto: l.trade_veto, tradeDeadlineWeek: l.trade_deadline_week, commissioner: l.commissioner,
});
const withCommissioner = async (db: Db, l: any) => ({ ...l, commissioner: (await one(db, 'select handle from users where id = $1', [l.commissioner_id])).handle });

export async function editLeague(db: Db, by: Editor, leagueId: string, change: any): Promise<Change> {
  const { season, l } = await open(db, leagueId), old: any = settingsOf(await withCommissioner(db, l)), next: any = { ...old };
  for (const k of Object.keys(old)) if (change[k] !== undefined) next[k] = change[k];
  next.name = cleanName(next.name, 'bad_name');
  next.draftAt = next.draftAt ? new Date(next.draftAt) : null;
  if (next.draftAt && Number.isNaN(+next.draftAt)) throw new HttpError(400, 'bad_draft_time');
  next.draftAt = next.draftAt?.toISOString() ?? null;
  checkVisibility(next.visibility);
  checkSize(next.maxTeams);
  const changed = Object.keys(old).filter(k => old[k] !== next[k]), has = (...keys: string[]) => keys.some(k => changed.includes(k));
  if (!changed.length) return { id: null };
  if (l.manager && has('maxTeams', 'rosterSize', 'starters', 'playoffTeams', 'tradeVeto')) throw new HttpError(409, 'owners_fixed'); // the season sets these
  if (has('maxTeams', 'draftAt', 'playoffTeams') && l.status !== 'forming' || has('rosterSize') && l.status === 'drafting') throw new HttpError(409, 'draft_started');
  if (has('rosterSize') && l.status !== 'forming' && Object.values(await rostersOf(db, leagueId)).some(r => r.length > next.rosterSize)) throw new HttpError(409, 'roster_too_big');
  if (typeof next.tradeVeto !== 'boolean' || !whole(next.tradeDeadlineWeek, [0, 30]) || !whole(next.rosterSize, [1, 13]) || !whole(next.starters, [1, 13]) || ![0, 2, 3, 4].includes(next.playoffTeams)) throw new HttpError(400, 'bad_setting');
  if (has('draftAt') && next.draftAt) await checkDraftTime(db, season.id, next.draftAt, clock(season, by));
  if (has('maxTeams', 'rosterSize', 'starters', 'playoffTeams')) checkLeagueSizes(next.maxTeams, next.rosterSize, next.starters, next.playoffTeams, await fightersIn(db, season.id), old as any);
  const { n } = await one(db, 'select count(*)::int n from fantasy_teams where league_id = $1', [leagueId]);
  if (next.maxTeams < n) throw new HttpError(409, 'too_many_teams');
  const commissioner = has('commissioner') ? await userBy(db, next.commissioner) : null;
  next.commissioner = commissioner?.handle ?? next.commissioner;
  await db.query(`update leagues set name = $2, visibility = $3, max_teams = $4, draft_at = $5, roster_size = $6, starters = $7, playoff_teams = $8, trade_veto = $9, trade_deadline_week = $10,
      commissioner_id = coalesce($11, commissioner_id), custom_rules = custom_rules or $12, regular_weeks = $13 where id = $1`,
    [leagueId, next.name, next.visibility, next.maxTeams, next.draftAt, next.rosterSize, next.starters, next.playoffTeams, next.tradeVeto, next.tradeDeadlineWeek, commissioner?.id ?? null,
      has('rosterSize', 'starters', 'playoffTeams', 'tradeVeto'), has('playoffTeams') ? ownRules({ ...l, playoff_teams: next.playoffTeams }).regularWeeks : l.regular_weeks]);
  return record(db, by, season.id, 'league.edit', 'leagues', leagueId, only(old, changed), only(next, changed));
}
undoers['league.edit'] = async (db, by, c, still) => {
  still(settingsOf(await withCommissioner(db, await one(db, 'select * from leagues where id = $1', [c.entity_id]))));
  return editLeague(db, by, c.entity_id, c.before);
};

// Teams and owners -------------------------------------------------------------------

const teamFields = (t: any) => ({ name: t.name, owner: t.handle, waiverPriority: t.waiver_priority });
const teamRow = (db: Db, id: string) => one(db, 'select t.*, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.id = $1', [id]);

export async function editFantasyTeam(db: Db, by: Editor, teamId: string, change: any): Promise<Change> {
  const { season, l } = await open(db, (await one(db, 'select league_id from fantasy_teams where id = $1', [teamId])).league_id);
  const t = await teamRow(db, teamId), old: any = teamFields(t), next: any = { ...old };
  for (const k of Object.keys(old)) if (change[k] !== undefined) next[k] = change[k];
  next.name = cleanName(next.name, 'bad_team_name');
  const { n } = await one(db, 'select count(*)::int n from fantasy_teams where league_id = $1', [l.id]);
  if (!whole(next.waiverPriority, [1, n])) throw new HttpError(400, 'bad_waiver_place');
  if (next.owner !== old.owner) {
    const u = await userBy(db, next.owner);
    if (await maybe(db, 'select 1 from fantasy_teams where league_id = $1 and user_id = $2 and id <> $3', [l.id, u.id, teamId])) throw new HttpError(409, 'owner_has_team');
    await db.query('update fantasy_teams set user_id = $2 where id = $1', [teamId, u.id]);
    if (l.commissioner_id === t.user_id) await db.query('update leagues set commissioner_id = $2 where id = $1', [l.id, u.id]);
    next.owner = u.handle;
  }
  await db.query('update fantasy_teams set name = $2 where id = $1', [teamId, next.name]);
  if (next.waiverPriority !== old.waiverPriority) {
    const others = (await many(db, 'select id from fantasy_teams where league_id = $1 and id <> $2 order by waiver_priority', [l.id, teamId])).map(x => x.id);
    others.splice(next.waiverPriority - 1, 0, teamId);
    for (const [i, id] of others.entries()) await db.query('update fantasy_teams set waiver_priority = $2 where id = $1', [id, i + 1]);
  }
  const changed = Object.keys(old).filter(k => old[k] !== next[k]);
  return record(db, by, season.id, 'league.team', 'fantasy_teams', teamId, { ...only(old, changed) }, { ...only(next, changed) });
}
undoers['league.team'] = async (db, by, c, still) => { still(teamFields(await teamRow(db, c.entity_id))); return editFantasyTeam(db, by, c.entity_id, c.before); };

export async function addFantasyTeam(db: Db, by: Editor, leagueId: string, input: any): Promise<Change> {
  const { season, l } = await open(db, leagueId), u = await userBy(db, input.owner);
  if (l.status !== 'forming') throw new HttpError(409, 'draft_started');
  if (await maybe(db, 'select 1 from fantasy_teams where league_id = $1 and user_id = $2', [leagueId, u.id])) throw new HttpError(409, 'owner_has_team');
  const t = await joinLeague(db, u.id, leagueId, input.name, l.invite_code);
  await db.query(`update league_asks set status = 'in', answered_at = now(), answered_by = $3 where league_id = $1 and user_id = $2`, [leagueId, u.id, by.id]);
  return record(db, by, season.id, 'league.team_add', 'fantasy_teams', t.id, {}, { name: t.name, owner: u.handle });
}

/** An admin lets someone into a manager season's league, or doesn't. Whoever is refused can't ask again, but an admin can still add them by handle. */
export async function answerAsk(db: Db, by: Editor, askId: string, letIn: unknown): Promise<Change> {
  if (typeof letIn !== 'boolean') throw new HttpError(400, 'bad_choice');
  const { league_id } = await one(db, 'select league_id from league_asks where id::text = $1', [askId]), { season, l } = await open(db, league_id);
  const a = await one(db, 'select a.*, u.handle from league_asks a join users u on u.id = a.user_id where a.id::text = $1', [askId]);
  if (a.status !== 'waiting') throw new HttpError(409, 'ask_settled');
  if (l.status !== 'forming') throw new HttpError(409, 'draft_started');
  if (letIn) await joinLeague(db, a.user_id, l.id, a.team_name, l.invite_code);
  await db.query('update league_asks set status = $2, answered_at = now(), answered_by = $3 where id = $1', [a.id, letIn ? 'in' : 'refused', by.id]);
  await db.query(`insert into notifications (user_id, kind, data) values ($1,'join_answer',$2)`, [a.user_id, { ...(letIn ? { leagueId: l.id } : {}), leagueName: l.name, body: letIn ? 'You’re in.' : 'An admin didn’t let you in.' }]);
  return record(db, by, season.id, 'league.ask', 'league_asks', a.id, {}, { name: a.team_name, owner: a.handle, letIn });
}
const asksOf = (db: Db, leagueId: string) => many(db, `select a.id, a.team_name "teamName", a.asked_at "at", u.handle, u.created_at "accountSince" from league_asks a join users u on u.id = a.user_id
  where a.league_id = $1 and a.status = 'waiting' order by a.asked_at, a.id`, [leagueId]);

export async function removeFantasyTeam(db: Db, by: Editor, teamId: string): Promise<Change> {
  const t = await teamRow(db, teamId), { season, l } = await open(db, t.league_id);
  if (l.status !== 'forming') throw new HttpError(409, 'draft_started');
  const next = t.user_id === l.commissioner_id ? await maybe(db, 'select user_id from fantasy_teams where league_id = $1 and id <> $2 order by joined_at limit 1', [l.id, teamId]) : null;
  if (t.user_id === l.commissioner_id && !next) throw new HttpError(409, 'last_team');
  if (next) await db.query('update leagues set commissioner_id = $2 where id = $1', [l.id, next.user_id]);
  for (const table of ['draft_queues', 'waiver_claims']) await db.query(`delete from ${table} where fantasy_team_id = $1`, [teamId]);
  await db.query('delete from fantasy_teams where id = $1', [teamId]);
  await db.query('update fantasy_teams set waiver_priority = waiver_priority - 1 where league_id = $1 and waiver_priority > $2', [l.id, t.waiver_priority]);
  return record(db, by, season.id, 'league.team_remove', 'fantasy_teams', teamId, { name: t.name, owner: t.handle }, {});
}

// Rosters and lineups -------------------------------------------------------------------

export const rostersOf = async (db: Db, leagueId: string): Promise<Record<string, string[]>> => Object.fromEntries((await many(db, `select t.id, coalesce(json_agg(r.fighter_id order by r.fighter_id) filter (where r.id is not null), '[]') fighters
  from fantasy_teams t left join roster_entries r on r.fantasy_team_id = t.id and r.released_at is null where t.league_id = $1 group by t.id`, [leagueId])).map(r => [r.id, r.fighters]));

/** Fighters of these weeks that have played, so their points already count for the team that had them. */
export async function playedSoFar(db: Db, season: any, now: Date) {
  const out = new Set<string>();
  for (const w of await many(db, 'select week_number from season_weeks where season_id = $1 and starts_at <= $2 and finalized_at is null', [season.id, now])) for (const f of await lockedFighters(db, season.id, w.week_number, now)) out.add(f);
  return out;
}

/** Sets the rosters of any number of teams. Moving a fighter to one team takes them off the other. */
export async function setRosters(db: Db, by: Editor, leagueId: string, input: any): Promise<Change> {
  const { season, l } = await open(db, leagueId), old = await rostersOf(db, leagueId), now = clock(season, by);
  if (['forming', 'drafting'].includes(l.status)) throw new HttpError(409, 'not_drafted_yet');
  if (typeof input !== 'object' || !input) throw new HttpError(400, 'bad_roster');
  const fighters = new Set((await many(db, 'select id from fighters where season_id = $1', [season.id])).map(f => f.id));
  for (const [team, list] of Object.entries(input)) if (!(team in old) || !ids(list) || list.length > l.roster_size || list.some(f => !fighters.has(f))) throw new HttpError(400, 'bad_roster');
  const next: Record<string, string[]> = { ...old, ...Object.fromEntries(Object.entries<string[]>(input).map(([t, f]) => [t, [...f].sort()])) }, all = Object.values(next).flat();
  if (new Set(all).size !== all.length) throw new HttpError(409, 'fighter_on_two_rosters');
  const changed = Object.keys(old).filter(t => !isDeepStrictEqual(old[t], next[t])), moved = changed.flatMap(t => [...old[t]!.filter(f => !next[t]!.includes(f)), ...next[t]!.filter(f => !old[t]!.includes(f))]);
  const played = await playedSoFar(db, season, now);
  if (l.manager) { // owners' teams stay full, a locked week keeps its lineups, and offers with a moved fighter are off
    if (changed.some(t => old[t]!.length !== next[t]!.length)) throw new HttpError(400, 'uneven_trade');
    await db.query(`update manager_trades set status = 'dead', answered_at = $3 where league_id = $1 and status = 'offered' and (gives ?| $2::text[] or gets ?| $2::text[])`, [leagueId, moved, now]);
  } else if (moved.some(f => played.has(f))) throw new HttpError(409, 'fighter_has_played');
  for (const t of changed) for (const f of old[t]!.filter(f => !next[t]!.includes(f))) await db.query('update roster_entries set released_at = $3 where fantasy_team_id = $1 and fighter_id = $2 and released_at is null', [t, f, now]);
  for (const t of changed) for (const f of next[t]!.filter(f => !old[t]!.includes(f))) await db.query(`insert into roster_entries (league_id, fantasy_team_id, fighter_id, acquired_via, acquired_at) values ($1,$2,$3,'admin',$4)`, [leagueId, t, f, now]);
  return record(db, by, season.id, 'league.rosters', 'leagues', leagueId, { rosters: only(old, changed) }, { rosters: only(next, changed) });
}
undoers['league.rosters'] = async (db, by, c, still) => {
  still({ rosters: only(await rostersOf(db, c.entity_id), Object.keys(c.after.rosters)) });
  return setRosters(db, by, c.entity_id, c.before.rosters);
};

/** Who started for a team in a week. Past weeks use the fighters it had then. */
export async function weekLineup(db: Db, teamId: string, week: number) {
  const saved = await many(db, 'select l.fighter_id, l.slot from lineup_slots l join season_weeks w on w.week_number = l.week_number join leagues g on g.season_id = w.season_id join fantasy_teams t on t.league_id = g.id and t.id = l.fantasy_team_id where l.fantasy_team_id = $1 and l.week_number = $2 and w.finalized_at is not null', [teamId, week]);
  if (!saved.length) return lineup(db, teamId, week);
  return { starters: saved.filter(s => s.slot === 'starter').map(s => s.fighter_id as string), bench: saved.filter(s => s.slot === 'bench').map(s => s.fighter_id as string) };
}

export async function editLineup(db: Db, by: Editor, teamId: string, week: number, starters: unknown): Promise<Change> {
  const { season, l } = await open(db, (await one(db, 'select league_id from fantasy_teams where id = $1', [teamId])).league_id);
  if (['forming', 'drafting'].includes(l.status)) throw new HttpError(409, 'not_drafted_yet');
  const w = await maybe(db, 'select finalized_at from season_weeks where season_id = $1 and week_number = $2', [season.id, week]);
  if (!w || !ids(starters)) throw new HttpError(400, 'bad_lineup');
  const old = await weekLineup(db, teamId, week);
  if (w.finalized_at) {
    const had = [...old.starters, ...old.bench];
    if (starters.length > l.starters || !starters.every(f => had.includes(f))) throw new HttpError(400, 'bad_lineup');
    await db.query('delete from lineup_slots where fantasy_team_id = $1 and week_number = $2', [teamId, week]);
    for (const f of had) await db.query('insert into lineup_slots values ($1,$2,$3,$4)', [teamId, week, f, starters.includes(f) ? 'starter' : 'bench']);
    await recalculateLeague(db, l, week);
  } else await setLineup(db, null, teamId, week, starters, clock(season, by), true);
  return record(db, by, season.id, 'league.lineup', 'fantasy_teams', teamId, { week, starters: [...old.starters].sort() }, { week, starters: [...starters].sort() });
}
undoers['league.lineup'] = async (db, by, c, still) => {
  still({ week: c.after.week, starters: [...(await weekLineup(db, c.entity_id, c.after.week)).starters].sort() });
  return editLineup(db, by, c.entity_id, c.before.week, c.before.starters);
};

// Drafts and matchups ------------------------------------------------------------------------

/** Gives a pick that was made to another fighter. If another pick has them, the two picks trade fighters. */
export async function editPick(db: Db, by: Editor, pickId: string, fighterId: unknown): Promise<Change> {
  const pick = await one(db, 'select * from draft_picks where id = $1', [pickId]), { season, l } = await open(db, pick.league_id);
  if (!pick.fighter_id) throw new HttpError(409, 'pick_not_made');
  if (fighterId === pick.fighter_id) return { id: null };
  if (typeof fighterId !== 'string' || !await maybe(db, 'select 1 from fighters where id::text = $1 and season_id = $2', [fighterId, season.id])) throw new HttpError(400, 'bad_fighter');
  if (!['setup', 'drafting'].includes(season.phase)) throw new HttpError(409, 'season_has_started');
  const other = await maybe(db, 'select * from draft_picks where league_id = $1 and fighter_id = $2', [l.id, fighterId]);
  const swaps = [[pick, fighterId], ...(other ? [[other, pick.fighter_id]] : [])] as Array<[any, string]>;
  // Rosters have to match the draft still, or this would undo a later move.
  for (const [p] of swaps) if (!(await roster(db, p.fantasy_team_id)).some(r => r.fighter_id === p.fighter_id)) throw new HttpError(409, 'roster_has_changed');
  if (!other && await maybe(db, 'select 1 from roster_entries where league_id = $1 and fighter_id = $2 and released_at is null', [l.id, fighterId])) throw new HttpError(409, 'fighter_on_two_rosters');
  for (const [p] of swaps) await db.query('delete from roster_entries where fantasy_team_id = $1 and fighter_id = $2 and released_at is null', [p.fantasy_team_id, p.fighter_id]);
  for (const [p, f] of swaps) {
    await db.query('update draft_picks set fighter_id = $2, autopicked = false where id = $1', [p.id, f]);
    await db.query(`insert into roster_entries (league_id, fantasy_team_id, fighter_id, acquired_via, acquired_at) values ($1,$2,$3,'draft',$4)`, [l.id, p.fantasy_team_id, f, clock(season, by)]);
  }
  return record(db, by, season.id, 'league.pick', 'draft_picks', pickId, { fighterId: pick.fighter_id, pick: pick.pick_number }, { fighterId, pick: pick.pick_number });
}
undoers['league.pick'] = async (db, by, c, still) => {
  const p = await one(db, 'select * from draft_picks where id = $1', [c.entity_id]);
  still({ fighterId: p.fighter_id, pick: p.pick_number });
  return editPick(db, by, c.entity_id, c.before.fighterId);
};

/** Stops or continues a running draft. The pick clock starts over when it continues. */
export async function pauseDraft(db: Db, by: Editor, leagueId: string, paused: unknown): Promise<Change> {
  const { season } = await open(db, leagueId), d = await one(db, 'select * from drafts where league_id = $1 for update', [leagueId]);
  if (typeof paused !== 'boolean') throw new HttpError(400, 'bad_setting');
  if (!['live', 'paused'].includes(d.status)) throw new HttpError(409, 'draft_not_live');
  if ((d.status === 'paused') === paused) return { id: null };
  await db.query(`update drafts set status = $2, pick_deadline = $3::timestamptz + ${CLOCK} where league_id = $1`, [leagueId, paused ? 'paused' : 'live', clock(season, by)]);
  if (!paused) await pickForAbsent(db, leagueId, clock(season, by));
  return record(db, by, season.id, 'league.draft', 'leagues', leagueId, { paused: !paused }, { paused });
}

const pairOf = (m: any) => ({ homeTeamId: m.home_team_id, awayTeamId: m.away_team_id });

/** Changes who meets in a week. A team that already had a matchup that week trades places with the one it replaces. */
export async function editMatchup(db: Db, by: Editor, matchupId: string, change: any): Promise<Change> {
  const m = await one(db, 'select * from fantasy_matchups where id = $1', [matchupId]), { season, l } = await open(db, m.league_id), old: any = pairOf(m), next: any = { ...old };
  for (const k of Object.keys(old)) if (change[k] !== undefined) next[k] = change[k];
  const teams = (await many(db, 'select id from fantasy_teams where league_id = $1', [l.id])).map(t => t.id);
  if (next.homeTeamId === next.awayTeamId || !teams.includes(next.homeTeamId) || !teams.includes(next.awayTeamId)) throw new HttpError(400, 'bad_teams');
  if (isDeepStrictEqual(old, next)) return { id: null };
  const put = (id: string, p: any) => db.query('update fantasy_matchups set home_team_id = $2, away_team_id = $3 where id = $1', [id, p.homeTeamId, p.awayTeamId]);
  const left = Object.values<string>(old).filter(t => !Object.values(next).includes(t));
  for (const team of Object.values<string>(next).filter(t => !Object.values(old).includes(t))) {
    const other = await maybe(db, 'select * from fantasy_matchups where league_id = $1 and week_number = $2 and id <> $3 and $4 in (home_team_id, away_team_id)', [l.id, m.week_number, matchupId, team]), replaced = left.shift();
    if (other) await put(other.id, { homeTeamId: other.home_team_id === team ? replaced : other.home_team_id, awayTeamId: other.away_team_id === team ? replaced : other.away_team_id });
  }
  await put(matchupId, next);
  await recalculateLeague(db, l, m.week_number);
  return record(db, by, season.id, 'league.matchup', 'fantasy_matchups', matchupId, { ...old, week: m.week_number }, { ...next, week: m.week_number });
}
undoers['league.matchup'] = async (db, by, c, still) => {
  const m = await one(db, 'select * from fantasy_matchups where id = $1', [c.entity_id]);
  still({ ...pairOf(m), week: m.week_number });
  return editMatchup(db, by, c.entity_id, only(c.before, ['homeTeamId', 'awayTeamId']));
};

// What the admin page shows -----------------------------------------------------------------------

export async function leagueEditor(db: Db, leagueId: string, now: Date, week?: number) {
  const l = await withCommissioner(db, await one(db, 'select * from leagues where id = $1', [leagueId])), season = await one(db, 'select * from seasons where id = $1', [l.season_id]);
  const shown = week ?? (await currentWeek(db, season.id, season.test_now ?? now)).week_number, drafted = !['forming', 'drafting'].includes(l.status);
  const rosters = await rostersOf(db, leagueId), draft = await maybe(db, 'select status, current_pick "currentPick", pick_seconds "pickSeconds" from drafts where league_id = $1', [leagueId]), teams = [];
  for (const t of await many(db, 'select t.*, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 order by t.draft_slot nulls last, t.joined_at', [leagueId])) {
    teams.push({ id: t.id, ...teamFields(t), roster: rosters[t.id], lineup: drafted ? await weekLineup(db, t.id, shown) : { starters: [], bench: [] },
      adjustment: (await maybe(db, 'select points::float from fantasy_adjustments where fantasy_team_id = $1 and week_number = $2', [t.id, shown]))?.points ?? 0 });
  }
  return {
    id: l.id, status: l.status, week: shown, settings: settingsOf(l), teams, inviteCode: l.invite_code, asks: l.status === 'forming' ? await asksOf(db, leagueId) : [], managerTrades: l.manager ? await tradesForAdmin(db, leagueId) : null, ...await movesView(db, leagueId),
    draft: draft && { ...draft, picks: await many(db, 'select id, pick_number "number", round, fantasy_team_id "teamId", fighter_id "fighterId" from draft_picks where league_id = $1 order by pick_number', [leagueId]) },
    matchups: await many(db, 'select id, kind, home_team_id "homeTeamId", away_team_id "awayTeamId", home_points::float "homePoints", away_points::float "awayPoints" from fantasy_matchups where league_id = $1 and week_number = $2 order by id', [leagueId, shown]),
  };
}
