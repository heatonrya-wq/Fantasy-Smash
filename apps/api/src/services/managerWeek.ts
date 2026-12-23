// The weeks of a manager season (docs/manager-mode.md, step M.3): each owner's hidden plan and match choices, and what happens when they lock.
// HIDDEN: nothing but this file reads week_plans and match_choices. What it returns goes to the owner it is about and to nobody else.
// Refusals name only things the caller sent.

import { randomInt } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { MIN_STAGES, teamSwaps, type Sides } from '../domain/managerRules.js';
import { rng } from '../domain/odds.js';
import { emptyTeam, fillPlan, keepHomes, planProblems, stillOwned, withTeams, type Homes, type Owned, type Plan, type Problem, type TeamPlan } from '../domain/weekPlan.js';
import { copiesFor, growOld, heldIn, ownedSpirits, unseenCopies, type Held } from './spirits.js';
import { carried, GETTING_OLD, keeping, spread } from '../domain/spirits.js';
import { computerWeeks } from './managerComputers.js';
import { songsOf } from './music.js';
import { setting } from './settings.js';

export type { Problem };
const MINUTE = 60_000;
/** A week that can't be saved, with everything wrong in it. Its code is the first one's. */
export class PlanError extends HttpError { constructor(public problems: Problem[]) { super(400, problems[0]!.code, problems[0]!.value); } }
export const FREQUENCIES = ['low', 'medium', 'high'];
export interface Choices { songs?: Record<string, string>; rival?: string | null; ban?: string[]; protect?: string; itemFrequency?: string; smashBalls?: boolean }

const seasonOf = (db: Db, leagueId: string) => one(db, 'select s.*, l.trade_deadline_week deadline, l.status league_status from seasons s join leagues l on l.season_id = s.id where l.id = $1', [leagueId]);
const sizeOf = (season: any): number => season.config.managerSize;
/** An owner's teams, first squad first. */
export const teamsOf = async (db: Db, ownerId: string): Promise<string[]> => (await many(db, `select c.id from cpu_teams c join leagues l on l.season_id = c.season_id join fantasy_teams t on t.league_id = l.id and t.seat = c.seat
  where t.id = $1 order by c.squad`, [ownerId])).map(t => t.id);

/** `week`: also what that week is like, for the negative traits that can't hurt in every week. */
export async function ownedBy(db: Db, ownerId: string, week?: number): Promise<Owned> {
  const fighters = (await many(db, 'select fighter_id id from roster_entries where fantasy_team_id = $1 and released_at is null order by acquired_at, fighter_id', [ownerId])).map(r => r.id);
  const things = await many(db, 'select i.id, i.kind from holdings h join items i on i.id = h.item_id where h.fantasy_team_id = $1 and h.released_at is null order by i.name, i.id', [ownerId]);
  const of = (kind: string) => things.filter(t => t.kind === kind).map(t => t.id as string);
  return { fighters, items: of('item'), pokemon: of('pokemon'), assists: of('assist'), ...await ownedSpirits(db, ownerId, week) };
}

const homesOf = async (db: Db, fighters: string[]): Promise<Homes> => Object.fromEntries((await many(db, 'select id, home_stage_id from fighters where id = any($1)', [fighters])).map(f => [f.id, f.home_stage_id]));

/** When a week locks for everyone: when its first match does. Null for a week without matches. */
export async function weekLocksAt(db: Db, season: any, week: number): Promise<Date | null> {
  const { at } = await one(db, `select min(s.scheduled_at) at from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = $2 and s.kind <> 'exhibition' and s.status <> 'void'`, [season.id, week]);
  return at && new Date(+at - setting(season.config, 'gameDayVote.closesMinutesBefore') * MINUTE);
}
export const isLocked = async (db: Db, leagueId: string, week: number) => !!await maybe(db, 'select 1 from week_plans p join fantasy_teams t on t.id = p.fantasy_team_id where t.league_id = $1 and p.week = $2 and p.locked_at is not null limit 1', [leagueId, week]);

/** The first week still open to plan, or null when the season is over. */
export async function openWeekOf(db: Db, leagueId: string, now: Date): Promise<number | null> {
  const season = await seasonOf(db, leagueId);
  for (const { week_number: w } of await many(db, 'select week_number from season_weeks where season_id = $1 and finalized_at is null order by week_number', [season.id])) {
    if (await isLocked(db, leagueId, w)) continue;
    const at = await weekLocksAt(db, season, w);
    if (!at || at > now) return w;
  }
  return null;
}

/** After the trade deadline no fighter changes hands or teams (R). It is the end of a week, on the season's clock. */
export async function fightersLockAt(db: Db, season: any): Promise<Date | null> {
  return (await maybe(db, 'select ends_at from season_weeks where season_id = $1 and week_number = $2', [season.id, season.deadline]))?.ends_at ?? null;
}

/** What a week starts from: the saved plan, or else what was planned or played the week before (R: last week's choices carry on). */
async function basis(db: Db, ownerId: string, week: number): Promise<{ plan: Plan | null; version: number; played: Plan | null }> {
  const rows = await many(db, 'select week, plan, version, played from week_plans where fantasy_team_id = $1 and week <= $2 order by week desc', [ownerId, week]), own = rows.find(r => r.week === week);
  const from = rows.find(r => (r.week === week ? r.plan : r.played ?? r.plan));
  return { plan: from ? (from.week === week ? from.plan : from.played ?? from.plan) : null, version: own?.version ?? 0, played: own?.played ?? null };
}

/** The teams' fighters once a week after the deadline has locked, as they last played: an undone trade can still change them. Null before that. */
async function fixedTeams(db: Db, ownerId: string, season: any, week: number): Promise<Record<string, string[]> | null> {
  if (!season.deadline || week <= season.deadline + 1) return null;
  const r = await maybe(db, 'select played from week_plans where fantasy_team_id = $1 and week > $2 and week < $3 and played is not null order by week desc limit 1', [ownerId, season.deadline, week]);
  return r && Object.fromEntries(Object.entries<TeamPlan>(r.played.teams).map(([t, p]) => [t, p.fighters]));
}

/** After the deadline owners can't fill a place, so when an admin undoes a fighter trade then, each fighter who came back takes the place of the one who left. */
async function swappedBack(db: Db, ownerId: string, plan: Plan | null, fighters: string[], since: Date | null): Promise<Plan | null> {
  if (!plan || !since) return plan;
  const undone = await many(db, `select from_id, gives, gets from manager_trades where status = 'undone' and undone_at > $2 and (from_id = $1 or to_id = $1) order by undone_at, answered_at desc`, [ownerId, since]);
  if (!undone.length) return plan;
  const known = new Set((await many(db, 'select id from fighters where id::text = any($1)', [undone.flatMap(t => [...t.gives, ...t.gets])])).map(f => f.id as string)), only = (ids: string[]) => ids.filter(x => known.has(x));
  const teams = Object.fromEntries(Object.entries(plan.teams).map(([t, p]) => [t, { ...p, fighters: [...p.fighters] }]));
  for (const t of undone) {
    const [back, left] = t.from_id === ownerId ? [only(t.gives), only(t.gets)] : [only(t.gets), only(t.gives)];
    left.forEach((f, i) => {
      const own = back[i], team = Object.values(teams).find(p => p.fighters.includes(f));
      if (own && team && !fighters.includes(f) && !Object.values(teams).some(p => p.fighters.includes(own))) team.fighters[team.fighters.indexOf(f)] = own;
    });
  }
  return { ...plan, teams };
}

/** How many swaps of fighters between their own teams an owner may make for a week, and the teams they count from: those of the week before. None
 *  before the first lock, and after the deadline, when no fighter moves at all. */
export async function swapsFrom(db: Db, ownerId: string, season: any, week: number): Promise<{ most: number; before: Sides } | null> {
  if (week <= 1 || (season.deadline && week > season.deadline + 1) || (season.config.manager?.squads ?? 1) < 2) return null;
  const { plan } = await planOf(db, ownerId, week - 1);
  return { most: setting(season.config, 'managerPlan.teamSwaps') as number, before: Object.fromEntries(Object.entries(plan.teams).map(([t, p]) => [t, p.fighters])) };
}
const sidesOf = (plan: Plan): Sides => Object.fromEntries(Object.entries(plan.teams).map(([t, p]) => [t, p.fighters]));

/** An owner's plan for a week as it stands: what carries on, without what they no longer own. Only for that owner. */
export async function planOf(db: Db, ownerId: string, week: number) {
  const { league_id } = await one(db, 'select league_id from fantasy_teams where id = $1', [ownerId]), season = await seasonOf(db, league_id), b = await basis(db, ownerId, week);
  if (b.played) return { version: b.version, locked: true, plan: b.played.traits ? { ...b.played, traits: b.played.traits.map(carried) } : b.played };
  const fixed = await fixedTeams(db, ownerId, season, week), teams = await teamsOf(db, ownerId);
  const plan: Plan | null = fixed ? { traits: b.plan?.traits, leftOut: b.plan?.leftOut ?? [], teams: Object.fromEntries(teams.map(t => [t, { ...(b.plan?.teams[t] ?? emptyTeam()), fighters: fixed[t] ?? [] }])) } : b.plan;
  const owned = await ownedBy(db, ownerId, week), homes = await homesOf(db, owned.fighters), now = stillOwned(await swappedBack(db, ownerId, plan, owned.fighters, await fightersLockAt(db, season)), teams, owned, sizeOf(season));
  // Only a saved plan can have more swaps than allowed: when the week before it, or the season's limit, changed afterwards. Then last week's teams stay.
  const swaps = b.version ? await swapsFrom(db, ownerId, season, week) : null, kept = swaps && teamSwaps(swaps.before, sidesOf(now)) > swaps.most ? withTeams(now, swaps.before, owned.fighters, sizeOf(season)) : now;
  return { version: b.version, locked: false, plan: { ...kept, teams: Object.fromEntries(Object.entries(kept.teams).map(([t, p]) => [t, keepHomes(p, homes)])) } };
}

/** Saves an owner's plan. `version` is the one it was made from, so two people or sessions can't overwrite each other unseen. */
export async function savePlan(db: Db, ownerId: string, week: number, version: unknown, input: any, now: Date) {
  const { league_id } = await one(db, 'select league_id from fantasy_teams where id = $1', [ownerId]);
  await db.query('select 1 from leagues where id = $1 for update', [league_id]); // the lock waits for this, and this for the lock
  const season = await seasonOf(db, league_id), open = await openWeekOf(db, league_id, now), last = season.regular_weeks + season.playoff_rounds;
  if (season.league_status === 'forming' || season.league_status === 'drafting') throw new HttpError(409, 'draft_not_over');
  if (!Number.isInteger(week) || week < 1 || week > last) throw new HttpError(400, 'bad_week');
  if (open === null || week < open) throw new HttpError(409, 'week_locked');
  const teams = await teamsOf(db, ownerId), owned = await ownedBy(db, ownerId, week), size = sizeOf(season), was = await planOf(db, ownerId, week);
  if (version !== was.version) throw new HttpError(409, 'changed_since', `version ${was.version}`);
  // A team that isn't sent keeps what it has, and so does a part of a team.
  if (!input || typeof input !== 'object' || (input.teams !== undefined && (typeof input.teams !== 'object' || !input.teams || Array.isArray(input.teams)))) throw new HttpError(400, 'bad_plan');
  // A fighter that isn't sent keeps its traits. One sent without any gets them at random.
  const sent = input.traits, traits = !Array.isArray(sent) ? sent ?? was.plan.traits : [...(was.plan.traits ?? []).filter(p => !sent.some(x => x?.fighter === p.fighter)), ...sent.filter(x => !x || typeof x !== 'object' || x.main !== undefined || x.extras !== undefined || x.pay !== undefined || Object.keys(x).length !== 1)];
  const kept = owned.spirits && Array.isArray(traits) ? traits.map(p => (p && typeof p === 'object' && typeof p.fighter === 'string' ? keeping(p, owned.spirits!) : p)) : traits;
  const next = { ...(kept === undefined ? {} : { traits: kept }), leftOut: input.leftOut ?? was.plan.leftOut, teams: { ...was.plan.teams, ...Object.fromEntries(Object.entries<any>(input.teams ?? {}).map(([t, p]) => {
    const merged = { ...(was.plan.teams[t] ?? emptyTeam()), ...p };
    // A fighter who leaves takes their home along, unless the owner says what stays out.
    return [t, p?.homesOut === undefined && Array.isArray(merged.fighters) ? { ...merged, homesOut: merged.homesOut.filter((f: string) => merged.fighters.includes(f)) } : merged];
  })) } } as Plan;
  const wrong = planProblems(next, teams, owned, size, await homesOf(db, owned.fighters));
  if (wrong.length) throw new PlanError(wrong);
  const swaps = await swapsFrom(db, ownerId, season, week), made = swaps ? teamSwaps(swaps.before, sidesOf(next)) : 0;
  if (swaps && made > swaps.most) throw new PlanError([{ at: 'teams', code: 'too_many_swaps', value: `${made} of ${swaps.most}` }]);
  const until = await fightersLockAt(db, season);
  if (until && now > until && teams.some(t => [...next.teams[t]!.fighters].sort().join() !== [...was.plan.teams[t]!.fighters].sort().join())) throw new HttpError(409, 'fighters_locked');
  await db.query(`insert into week_plans (fantasy_team_id, week, plan, version, saved_at) values ($1,$2,$3,1,$4)
    on conflict (fantasy_team_id, week) do update set plan = excluded.plan, version = week_plans.version + 1, saved_at = excluded.saved_at`, [ownerId, week, next, now]);
  return planOf(db, ownerId, week);
}

/** Fixes a week for every owner at once. Runs when its first match locks, and again without effect. */
export async function lockWeek(db: Db, leagueId: string, week: number, now: Date, rand: () => number = rng(randomInt(2 ** 31))) {
  await db.query('select 1 from leagues where id = $1 for update', [leagueId]);
  if (await isLocked(db, leagueId, week)) return;
  const season = await seasonOf(db, leagueId);
  if (['forming', 'drafting'].includes(season.league_status)) throw new HttpError(409, 'draft_not_over');
  const at = await weekLocksAt(db, season, week);
  if (at) await computerWeeks(db, leagueId, week, new Date(+at - 1000));
  for (const { id } of await many(db, 'select id from fantasy_teams where league_id = $1 order by seat', [leagueId])) {
    const { plan } = await planOf(db, id, week), owned = await ownedBy(db, id, week), played = fillPlan(plan, owned, sizeOf(season), rand, await homesOf(db, owned.fighters), (await swapsFrom(db, id, season, week))?.before);
    if (played.traits) {
      const caught = Object.values(played.teams).flatMap(t => spread(t.fighters, played.traits!, owned.spirits!, rand));
      if (caught.length) played.caught = caught;
      await growOld(db, played.traits, week);
      played.traits = await copiesFor(db, leagueId, id, played.traits, now);
    }
    await db.query(`insert into week_plans (fantasy_team_id, week, played, locked_at) values ($1,$2,$3,$4) on conflict (fantasy_team_id, week) do update set played = excluded.played, locked_at = excluded.locked_at`, [id, week, played, now]);
  }
}

/** What an owner's words may not give away: everything in a plan or choice of theirs that hasn't been played. For checking a Claude owner's lines. */
export async function secretsOf(db: Db, ownerId: string, now: Date) {
  const { league_id } = await one(db, 'select league_id from fantasy_teams where id = $1', [ownerId]), week = await openWeekOf(db, league_id, now), owned = await ownedBy(db, ownerId), teams = await teamsOf(db, ownerId);
  const plan = week === null || !owned.fighters.length ? null : (await planOf(db, ownerId, week)).plan;
  const open = await many(db, `select m.choices from match_choices m join sets s on s.id = m.set_id where m.cpu_team_id = any($1) and s.status in ('scheduled','voting')`, [teams]);
  const homes = await many(db, 'select home_stage_id id from fighters where id = any($1) and home_stage_id is not null', [owned.fighters]);
  // A locked week's traits too, until each team's first match shows them. A new plan for the next week doesn't have them any more.
  const coming = owned.spirits ? await maybe(db, `select p.played, array(select c.id from cpu_teams c join sets s on c.id in (s.home_team_id, s.away_team_id) join season_weeks w on w.id = s.week_id join set_locked_settings k on k.set_id = s.id
    where c.id = any($2) and w.week_number = p.week) shown from week_plans p where p.fantasy_team_id = $1 and p.played is not null order by p.week desc limit 1`, [ownerId, teams]) : null;
  const waiting = coming ? teams.filter(t => !coming.shown.includes(t)).flatMap(t => coming.played.teams[t]?.fighters ?? []) : [], unseen = owned.spirits ? await unseenCopies(db, league_id) : new Set<string>();
  const spirits = [...(plan?.traits ?? []), ...(coming?.played.traits ?? []).filter((p: any) => waiting.includes(p.fighter)), ...Object.keys(owned.spirits?.copies ?? {}).filter(c => unseen.has(c)).map(main => ({ main, extras: [] })), ...(coming?.played.caught ?? []).filter((c: any) => waiting.includes(c.fighter)).map((c: any) => ({ extras: [c.trait] }))].flatMap((p: { fighter?: string; main?: string | number | null; extras?: number[] }) => [...(typeof p.main === 'string' ? [owned.spirits!.copies[p.main] ?? []].flat() : p.main ? [p.main] : []), ...(p.extras ?? []).filter(x => x !== GETTING_OLD || !owned.spirits?.old?.[p.fighter!])]); // everyone sees who has that one
  const paying = [...(plan?.traits ?? []), ...(coming?.played.traits ?? []).map(carried).filter((p: any) => waiting.includes(p.fighter))].filter(p => Object.values(p.pay ?? {}).some(Boolean)).map(p => p.fighter as string);
  return { things: [...owned.items, ...owned.pokemon, ...owned.assists], fighters: owned.fighters, spirits, paying: [...new Set(paying)], stages: [...new Set([...homes.map(h => h.id as string), ...open.flatMap(o => [...(o.choices?.ban ?? []), ...(o.choices?.protect ? [o.choices.protect] : [])])])] };
}

// Match choices --------------------------------------------------------------------

interface MatchRow { id: string; season_id: string; home_team_id: string; away_team_id: string; kind: string; week_number: number; game_id: string; config: any }

/** What a team can choose in a match. In the playoffs both teams host games, so both can protect and ban. Two home stages always stay in play, so with teams
 *  of one or two fighters there is nothing to ban or protect. */
export function choosable(set: { kind: string; home_team_id: string; config: any }, teamId: string): Array<keyof Choices> {
  const home = set.home_team_id === teamId, both = set.kind === 'playoff', bans = sizeOf(set) > MIN_STAGES, balls = (set.config.alwaysItems ?? []).includes('smash-ball') && setting(set.config, 'smashBalls');
  return ['songs', 'rival', ...(bans && (home || both) ? ['protect'] as const : []), ...(bans && (!home || both) ? ['ban'] as const : []), ...(home ? ['itemFrequency'] as const : []), ...(home && balls ? ['smashBalls'] as const : [])];
}

/** What a team last played with in the same place, which carries on. */
async function lastChoices(db: Db, set: MatchRow, teamId: string): Promise<Choices> {
  const r = await maybe(db, `select m.played from match_choices m join sets s on s.id = m.set_id where m.cpu_team_id = $1 and m.set_id <> $2 and m.played is not null
    and (s.kind = 'playoff' or $4 = 'playoff' or (s.home_team_id = $1) = $3) order by s.scheduled_at desc limit 1`, [teamId, set.id, set.home_team_id === teamId, set.kind]);
  return r?.played ?? {};
}

const matchRow = (db: Db, setId: string): Promise<MatchRow & { status: string; scheduled_at: Date }> => one(db, `select s.*, w.week_number, se.game_id, se.config from sets s join season_weeks w on w.id = s.week_id join seasons se on se.id = s.season_id
  where s.id = $1`, [setId]) as any;

/** A team's choices for a match before it locks: what was saved, on top of what carries on. Only for its owner. */
export async function choicesOf(db: Db, setId: string, teamId: string) {
  const set = await matchRow(db, setId), can = choosable(set, teamId), r = await maybe(db, 'select * from match_choices where set_id = $1 and cpu_team_id = $2', [setId, teamId]), carried = await lastChoices(db, set, teamId);
  const choices = { ...Object.fromEntries(Object.entries(carried).filter(([k]) => can.includes(k as keyof Choices))), ...(r?.choices ?? {}) } as Choices;
  return { version: (r?.version ?? 0) as number, choices: (r?.played ?? choices) as Choices, own: Object.keys(r?.choices ?? {}), can };
}

export async function saveChoices(db: Db, ownerId: string, setId: string, version: unknown, input: any, now: Date, team?: unknown) {
  const set = await matchRow(db, setId), mine = await teamsOf(db, ownerId), sides = [set.home_team_id, set.away_team_id].filter(t => mine.includes(t)), teamId = team === undefined ? sides[0] : sides.find(t => t === team);
  if (!teamId) throw new HttpError(403, 'not_your_match');
  if (team === undefined && sides.length > 1) throw new HttpError(400, 'which_team'); // in the playoffs both can be theirs
  await db.query('select 1 from sets where id = $1 for update', [setId]);
  if (!['scheduled', 'voting'].includes(set.status) || +now >= +set.scheduled_at - setting(set.config, 'gameDayVote.closesMinutesBefore') * MINUTE) throw new HttpError(409, 'match_locked');
  const was = await choicesOf(db, setId, teamId);
  if (version !== was.version) throw new HttpError(409, 'changed_since', `version ${was.version}`);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'bad_choice');
  for (const [k, v] of Object.entries<any>(input)) {
    if (!was.can.includes(k as keyof Choices)) throw new HttpError(400, 'bad_choice', k);
    if (v === null) continue; // takes a choice back
    const ok = k === 'itemFrequency' ? FREQUENCIES.includes(v) : k === 'smashBalls' ? typeof v === 'boolean'
      : k === 'ban' ? Array.isArray(v) && v.length <= 200 && new Set(v).size === v.length && await areStages(db, set.game_id, v) : k === 'protect' ? await areStages(db, set.game_id, [v])
      : k === 'rival' ? typeof v === 'string' && !mine.includes(v) && !!await maybe(db, 'select 1 from cpu_teams where id::text = $1 and season_id = $2', [v, set.season_id])
      : typeof v === 'object' && !Array.isArray(v) && await areSongs(db, v);
    if (!ok) throw new HttpError(400, 'bad_choice', k);
  }
  const saved = (await maybe(db, 'select choices from match_choices where set_id = $1 and cpu_team_id = $2', [setId, teamId]))?.choices ?? {};
  const next = Object.fromEntries(Object.entries({ ...saved, ...input }).filter(([, v]) => v !== null));
  await db.query(`insert into match_choices (set_id, cpu_team_id, choices, version, saved_at) values ($1,$2,$3,1,$4)
    on conflict (set_id, cpu_team_id) do update set choices = excluded.choices, version = match_choices.version + 1, saved_at = excluded.saved_at, played = null`, [setId, teamId, next, now]);
  return choicesOf(db, setId, teamId);
}
export interface SongPick {
  week: number; fighters: Array<{ id: string; name: string }>; song: string | null; locked: boolean;
  matches: Array<{ id: string; team: string; version: number; songs: Record<string, string>; at: Date; against: string; locksAt: Date; locked: boolean }>;
}
/** For the owner's own stage page: their fighters whose home it is, each with the next match its team hosts and the song picked there. Saved like any
 *  other choice of the week. A fighter who isn't placed yet can be drawn onto any of the owner's teams, so its song goes to each one's next home match. */
export async function songPicks(db: Db, ownerId: string, stageId: string, now: Date) {
  const { league_id } = await one(db, 'select league_id from fantasy_teams where id = $1', [ownerId]), season = await seasonOf(db, league_id), mine = await teamsOf(db, ownerId), picks: SongPick[] = [];
  if (!(await songsOf(db, [stageId])).size) return { picks, idle: [] };
  const left = await many(db, `select f.id, coalesce(f.nickname, c.name) name from roster_entries r join fighters f on f.id = r.fighter_id join characters c on c.id = f.character_id
    where r.fantasy_team_id = $1 and r.released_at is null and f.home_stage_id = $2 order by name`, [ownerId, stageId]) as SongPick['fighters'];
  const sets = await many(db, `select s.id, s.status, s.kind, s.scheduled_at, s.home_team_id, s.away_team_id, w.week_number week, h.name home, a.name away from sets s join season_weeks w on w.id = s.week_id
    join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id where s.season_id = $1 and s.kind <> 'exhibition' and s.status not in ('complete','void','postponed')
      and (s.home_team_id = any($2) or s.kind = 'playoff' and s.away_team_id = any($2)) order by s.scheduled_at, s.id`, [season.id, mine]);
  for (const week of new Set(sets.map(s => s.week as number))) {
    if (!left.length) break;
    const { plan } = await planOf(db, ownerId, week), hosts = new Map<string, any>();
    for (const s of sets.filter(s => s.week === week)) for (const t of [s.home_team_id, ...(s.kind === 'playoff' ? [s.away_team_id] : [])]) if (mine.includes(t) && !hosts.has(t)) hosts.set(t, s);
    const groups = new Map<string, typeof left>();
    for (const f of left) {
      const team = mine.find(t => plan.teams[t]?.fighters.includes(f.id));
      if (team ? hosts.has(team) && !plan.teams[team]!.homesOut.includes(f.id) : hosts.size && !plan.leftOut.includes(f.id)) groups.set(team ?? '', [...(groups.get(team ?? '') ?? []), f]);
    }
    for (const [team, fighters] of groups) {
      const matches: SongPick['matches'] = [];
      for (const [t, s] of team ? [[team, hosts.get(team)] as const] : hosts) {
        const c = await choicesOf(db, s.id, t), locksAt = new Date(+s.scheduled_at - setting(season.config, 'gameDayVote.closesMinutesBefore') * MINUTE);
        matches.push({ id: s.id as string, team: t, version: c.version, songs: c.choices.songs ?? {}, at: s.scheduled_at as Date, against: (t === s.home_team_id ? s.away : s.home) as string, locksAt, locked: !['scheduled', 'voting'].includes(s.status) || now >= locksAt });
      }
      picks.push({ week, fighters, song: matches.every(m => m.songs[stageId] === matches[0]!.songs[stageId]) ? matches[0]!.songs[stageId] ?? null : null, locked: matches.some(m => m.locked), matches });
      for (const f of fighters) left.splice(left.indexOf(f), 1);
    }
  }
  return { picks, idle: left.map(f => f.name as string) };
}
/** What a Claude owner wants to say on the show around a match, written ahead. Hidden like the choices, and refused as late. `lines` replaces what was there. */
export async function saveSay(db: Db, ownerId: string, setId: string, lines: Record<string, string>, now: Date, team?: unknown) {
  const set = await matchRow(db, setId), mine = await teamsOf(db, ownerId), sides = [set.home_team_id, set.away_team_id].filter(t => mine.includes(t)), teamId = team === undefined ? sides[0] : sides.find(t => t === team);
  if (!teamId) throw new HttpError(403, 'not_your_match');
  await db.query('select 1 from sets where id = $1 for update', [setId]);
  if (!['scheduled', 'voting'].includes(set.status) || +now >= +set.scheduled_at - setting(set.config, 'gameDayVote.closesMinutesBefore') * MINUTE) throw new HttpError(409, 'match_locked');
  await db.query('insert into match_choices (set_id, cpu_team_id, say) values ($1,$2,$3) on conflict (set_id, cpu_team_id) do update set say = excluded.say', [setId, teamId, lines]);
}
/** For its owner, and for the show once the match has locked. */
export const sayOf = async (db: Db, setId: string, teamId: string): Promise<Record<string, string>> => (await maybe(db, 'select say from match_choices where set_id = $1 and cpu_team_id = $2', [setId, teamId]))?.say ?? {};

const areStages = async (db: Db, gameId: string, list: unknown[]) => list.every(x => typeof x === 'string') && (await many(db, 'select id from stages where game_id = $1 and id::text = any($2)', [gameId, list])).length === list.length;
async function areSongs(db: Db, songs: Record<string, unknown>) {
  const uuids = Object.keys(songs).filter(s => /^[0-9a-f-]{36}$/i.test(s));
  if (uuids.length !== Object.keys(songs).length) return false;
  const known = await songsOf(db, uuids);
  return Object.entries(songs).every(([stage, song]) => known.get(stage)?.some(s => s.id === song));
}

// The lock -------------------------------------------------------------------------

/** Puts the week's lineup of one team where every page looks. Only when that team's match locks, so nobody sees it sooner. */
async function reveal(db: Db, seasonId: string, teamId: string, week: number, p: TeamPlan) {
  const end = async (table: string, where: string, args: unknown[]) => {
    await db.query(`delete from ${table} where to_week is null and from_week >= $1 and ${where}`, [week, ...args]);
    await db.query(`update ${table} set to_week = $1::int - 1 where to_week is null and ${where}`, [week, ...args]);
  };
  // Who was on this team and isn't any more, and who comes from another of the owner's teams or another owner.
  await end('cpu_team_memberships', '(cpu_team_id = $2 and not fighter_id = any($3) or cpu_team_id <> $2 and fighter_id = any($3))', [teamId, p.fighters]);
  for (const [i, f] of p.fighters.entries()) {
    const kept = await db.query('update cpu_team_memberships set position = $3 where cpu_team_id = $1 and fighter_id = $2 and to_week is null', [teamId, f, i + 1]);
    if (!kept.rowCount) await db.query(`insert into cpu_team_memberships (cpu_team_id, fighter_id, from_week, joined_via, position) values ($1,$2,$3,'initial',$4)`, [teamId, f, week, i + 1]);
  }
  const homes = await many(db, 'select id, home_stage_id stage from fighters where id = any($1) and home_stage_id is not null', [p.fighters.filter(f => !p.homesOut.includes(f))]);
  await end('home_stage_pool_entries', 'cpu_team_id = $2 and not coalesce(source_fighter_id::text || stage_id::text, \'\') = any($3)', [teamId, homes.map(h => h.id + h.stage)]);
  for (const h of homes) await db.query(`insert into home_stage_pool_entries (cpu_team_id, stage_id, source_fighter_id, from_week) select $1,$2,$3,$4
    where not exists (select 1 from home_stage_pool_entries where cpu_team_id = $1 and stage_id = $2 and to_week is null)`, [teamId, h.stage, h.id, week]);
  const things = [...p.items, ...p.pokemon, ...p.assists];
  await end('item_ownerships', 'season_id = $2 and (cpu_team_id = $3 and not item_id = any($4) or cpu_team_id <> $3 and item_id = any($4))', [seasonId, teamId, things]);
  for (const id of things) await db.query(`insert into item_ownerships (season_id, item_id, cpu_team_id, from_week) select $1,$2,$3,$4 where not exists (select 1 from item_ownerships where season_id = $1 and item_id = $2 and to_week is null)`, [seasonId, id, teamId, week]);
}

export interface MatchPlan { banned: string[]; protected: string[]; frequency: string; smashBall: boolean; songs: Record<'home' | 'away', Record<string, string>>; owned: string[]; spirits: Record<string, Held> }

/** Locks the week if this is its first match, shows both teams' lineups, and settles the match's choices. For lockSettings. */
export async function lockMatch(db: Db, setId: string, now: Date, rand: () => number = rng(randomInt(2 ** 31))): Promise<MatchPlan> {
  const set = await matchRow(db, setId), league = await one(db, 'select id from leagues where season_id = $1 and manager', [set.season_id]);
  await lockWeek(db, league.id, set.week_number, now, rand);
  const held: Record<string, Held> = {}, pools: Record<string, string[]> = {}, pick = <T>(list: T[]): T | undefined => list[Math.floor(rand() * list.length)];
  for (const team of [set.home_team_id, set.away_team_id]) {
    const { played } = await one(db, `select p.played from week_plans p join fantasy_teams t on t.id = p.fantasy_team_id join cpu_teams c on c.seat = t.seat where t.league_id = $1 and c.id = $2 and p.week = $3`, [league.id, team, set.week_number]);
    await reveal(db, set.season_id, team, set.week_number, played.teams[team]);
    Object.assign(held, await heldIn(db, played.traits ?? [], played.teams[team].fighters, played.caught));
    pools[team] = (await many(db, 'select stage_id from home_stage_pool_entries where cpu_team_id = $1 and to_week is null order by stage_id', [team])).map(s => s.stage_id);
  }
  const out: MatchPlan = { banned: [], protected: [], frequency: 'medium', smashBall: true, songs: { home: {}, away: {} }, spirits: held, owned: (await many(db, 'select item_id from holdings where league_id = $1 and released_at is null', [league.id])).map(r => r.item_id) };
  for (const [side, team, other] of [['home', set.home_team_id, set.away_team_id], ['away', set.away_team_id, set.home_team_id]] as const) {
    const { choices, own, can } = await choicesOf(db, setId, team), played: Choices = { ...choices }, pool = pools[team]!, theirs = pools[other]!;
    if (can.includes('protect')) {
      // A protected stage that isn't in this week's pool counts as unset, like everything unset: drawn.
      if (!played.protect || !pool.includes(played.protect)) played.protect = pick(pool);
      if (played.protect) out.protected.push(played.protect);
    }
    if (can.includes('ban')) {
      // The first of the ranked stages that is there. An own list that names none of them bans nothing.
      // Nor does any ban that would leave fewer than two stages.
      const hit = theirs.length <= MIN_STAGES ? undefined : (played.ban ?? []).find(s => theirs.includes(s)) ?? (own.includes('ban') ? undefined : pick(theirs));
      if (hit) { out.banned.push(hit); if (!played.ban?.length) played.ban = [hit]; }
    }
    if (can.includes('itemFrequency')) out.frequency = played.itemFrequency ??= pick(FREQUENCIES)!;
    if (can.includes('smashBalls')) out.smashBall = played.smashBalls ??= rand() < 0.5;
    out.songs[side] = played.songs ?? {};
    if (played.rival && !await maybe(db, 'select 1 from (select rival_team_id from rivalries where cpu_team_id = $1 order by declared_week desc limit 1) r where rival_team_id = $2', [team, played.rival])) {
      await db.query('insert into rivalries (season_id, cpu_team_id, rival_team_id, declared_week) values ($1,$2,$3,$4)', [set.season_id, team, played.rival, set.week_number]);
    }
    await db.query(`insert into match_choices (set_id, cpu_team_id, played) values ($1,$2,$3) on conflict (set_id, cpu_team_id) do update set played = excluded.played`, [setId, team, played]);
  }
  return out;
}
