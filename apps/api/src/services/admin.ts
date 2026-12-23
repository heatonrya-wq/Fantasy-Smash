// Admin edits to the CPU league: fighters, teams, game rules and the schedule.
// An edit reaches every match whose settings haven't locked. Locked matches keep the copy made at the lock.
// Each change is recorded with who made it and the old and new values, and undo applies the old value through the same checks.

import { seasonAtOnce } from '../domain/teamSize.js';
import { isSingles } from '../domain/singles.js';
import { isManager, refuseManager, refuseSameOwner } from './managerSeason.js';
import { nameEntries } from './singles.js';
import { isPictureUrl } from './pictures.js';
import { isDeepStrictEqual } from 'node:util';
import { HttpError, many, maybe, one, RuleError, type Db } from '../db.js';
import { bracketShape, overallSeedOrder, playoffSeeds } from '../domain/cpuLeague.js';
import { computeStandings, lockSettings } from './matches.js';
import { refundPredictions } from './predictions.js';
import { insertWeeks, type SeasonConfig } from './season.js';
import { allSettings, matchLength, matchRules, cutFor, refuseIssues, setting } from './settings.js';
import { cutIssues, handicapIssues, matchTimeIssues, settingsIssues, turnIssues, type Issue, type Turns } from '../domain/seasonRules.js';
import { holdable, kindsOn, SUMMON_KINDS } from './summons.js';
import { holidaysAhead, slotTaken } from './specials.js';

/** Who is making the change. Scripts using the admin token have no user. */
export interface Editor { id: string | null; now: Date }
export type Change = { id: number | null };

/**
 * Bills one match of a week. `primetimeAt` also moves it to a slot of its own, through the same checks as any other move, so its votes
 * open again for the new time. Null puts a match still waiting there back where it was. Left out, the slot stays as it is.
 */
export async function setHeadliner(db: Db, by: Editor, season: string, week: number,
  input: { setId: string | null; title: string; holiday: boolean; primetimeAt?: string | null }) {
  if (!Number.isSafeInteger(week) || week < 1 || week > 32767 || typeof input.title !== 'string' ||
      input.title.trim().length > 80 || typeof input.holiday !== 'boolean' ||
      (input.setId !== null && typeof input.setId !== 'string')) throw new HttpError(400, 'bad_headliner');
  const row = await openSeason(db, season);
  const w = await one(db, 'select * from season_weeks where season_id=$1 and week_number=$2', [season,week]);
  if (input.setId !== null && !await maybe(db, `select id from sets where week_id=$1 and id::text=$2
      and kind <> 'exhibition' and status not in ('void','postponed') and home_team_id is not null and away_team_id is not null`, [w.id,input.setId]))
    throw new HttpError(400, 'bad_headliner');
  const old = w.headline_set && w.primetime_at ? await maybe(db, 'select id, status, scheduled_at from sets where id = $1 and scheduled_at = $2', [w.headline_set, w.primetime_at]) : null;
  const same = !!old && old.id === input.setId, asked = input.primetimeAt === undefined ? (same ? w.primetime_at : null) : input.primetimeAt;
  const at = asked === null ? null : new Date(asked);
  if (at && Number.isNaN(+at)) throw new HttpError(400, 'bad_time');
  if (at && input.setId === null) throw new HttpError(400, 'primetime_needs_match');
  if (at && (at < w.starts_at || at > w.ends_at)) throw new HttpError(400, 'special_same_week');
  // The match leaving primetime goes back to its usual time, unless it has been played or that time has gone.
  if (old && !(same && at) && w.primetime_from && ['scheduled', 'voting', 'locked'].includes(old.status)
      && +w.primetime_from > +(row.test_now ?? by.now) + row.config.gameDayVote.closesMinutesBefore * 60_000) await editSet(db, by, old.id, { scheduledAt: w.primetime_from });
  let from: Date | null = null;
  if (at) {
    const set = await one(db, 'select scheduled_at from sets where id = $1', [input.setId]);
    from = same ? w.primetime_from : set.scheduled_at;
    if (!same || +at !== +set.scheduled_at) {
      if (await slotTaken(db, row, input.setId!, at)) throw new HttpError(409, 'slot_not_clear');
      if (+at !== +set.scheduled_at) await editSet(db, by, input.setId!, { scheduledAt: at.toISOString() });
    }
  }
  const before = { week, setId: w.headline_set, title: w.headline_title, holiday: w.holiday_special, primetimeAt: old ? w.primetime_at.toISOString() : null };
  const after = { week, setId: input.setId, title: input.title.trim(), holiday: input.holiday, primetimeAt: at?.toISOString() ?? null };
  await db.query('update season_weeks set headline_set=$2, headline_title=$3, holiday_special=$4, primetime_at=$5, primetime_from=$6 where id=$1',
    [w.id,after.setId,after.title,after.holiday,at,from]);
  return record(db, by, season, 'week.headliner', 'week', w.id, before, after);
}

/** What a match can run, from tools/runner/match_codes.py. */
export const RULE_LIMITS = {
  stocks: [1, 99], timerMinutes: [1, 99], baseHandicap: [1, 9], homeHandicap: [0, 8], chemistrySets: [0, 50],
  bestOf: [1, 3, 5, 7], itemFrequency: ['off', 'very_low', 'low', 'medium', 'high', 'very_high'],
} as const;

/** One edit at a time per season. lockSettings waits for this too, so a match never locks on half an edit. */
export async function openSeason(db: Db, seasonId: string) {
  return one(db, 'select * from seasons where id = $1 for no key update', [seasonId]);
}

export async function record(db: Db, by: Editor, seasonId: string | null, action: string, entity: string, entityId: string | null, before: object, after: object): Promise<Change> {
  if (isDeepStrictEqual(before, after)) return { id: null };
  return one(db, `insert into audit_log (actor_id, season_id, action, entity, entity_id, before, after, at) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [by.id, seasonId, action, entity, entityId, before, after, by.now]);
}

/** Rosters, stages and items are stored by week. Edits start from the earliest week that can still have matches to play. */
export async function editWeek(db: Db, seasonId: string): Promise<number> {
  const w = await maybe(db, 'select min(week_number)::int n from season_weeks where season_id = $1 and finalized_at is null', [seasonId]);
  if (!w?.n) throw new HttpError(409, 'season_over');
  return w.n;
}

export const whole = (v: unknown, [lo, hi]: readonly [number, number]) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
/** Handicaps can be part of a step, stored exactly in sixteenths. */
export const sixteenths = (v: unknown, range: readonly [number, number]) => typeof v === 'number' && Number.isInteger(v * 16) && v >= range[0] && v <= range[1];
export const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string') && new Set(v).size === v.length;

// Fighters --------------------------------------------------------------------

async function fighterOf(db: Db, id: string) {
  const { season_id } = await one(db, 'select season_id from fighters where id = $1', [id]);
  const season = await openSeason(db, season_id);
  return { season, fighter: await one(db, 'select * from fighters where id = $1', [id]) };
}

export async function setLevel(db: Db, by: Editor, id: string, level: unknown) {
  const { season, fighter } = await fighterOf(db, id);
  await editWeek(db, season.id);
  const game = await one(db, 'select level_min, level_max from games where id = $1', [season.game_id]);
  if (!whole(level, [game.level_min, game.level_max])) throw new HttpError(400, 'bad_level', `levels run from ${game.level_min} to ${game.level_max}`);
  await db.query('update fighters set level = $2 where id = $1', [id, level]);
  return record(db, by, season.id, 'fighter.level', 'fighters', id, { level: fighter.level }, { level });
}

/** Every character belongs to one fighter, so a fighter trades characters with whoever has the new one. */
export async function setCharacter(db: Db, by: Editor, id: string, characterId: unknown) {
  const { season, fighter } = await fighterOf(db, id);
  await editWeek(db, season.id);
  if (typeof characterId !== 'string') throw new HttpError(400, 'bad_character');
  if (characterId === fighter.character_id) return { id: null };
  const c = await maybe(db, 'select * from characters where id = $1', [characterId]);
  if (!c || c.game_id !== season.game_id || !c.cpu_allowed) throw new HttpError(400, 'bad_character');
  const other = await maybe(db, 'select id from fighters where season_id = $1 and character_id = $2', [season.id, characterId]);
  const both = other ? [id, other.id] : [id];
  // Past results name a fighter by their character, so changing it would rewrite them.
  if (await maybe(db, `select 1 from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1 and s.status in ('live','complete','void')
    and (l.home_fighters ?| $2 or l.away_fighters ?| $2) limit 1`, [season.id, both])) throw new HttpError(409, 'character_has_played');
  await db.query(`update fighters set character_id = case when id = $1 then $2::uuid else $3::uuid end where id = any($4)`, [id, characterId, fighter.character_id, both]);
  await nameEntries(db, season.id);
  return record(db, by, season.id, 'fighter.character', 'fighters', id, { characterId: fighter.character_id }, { characterId });
}

export const membership = (db: Db, fighterId: string) => one(db, 'select * from cpu_team_memberships where fighter_id = $1 and to_week is null', [fighterId]);

export async function putOnTeam(db: Db, fighterId: string, teamId: string, week: number, via: string) {
  await db.query('delete from cpu_team_memberships where fighter_id = $1 and from_week >= $2', [fighterId, week]);
  await db.query('update cpu_team_memberships set to_week = $2 where fighter_id = $1 and to_week is null', [fighterId, week - 1]);
  // Going back to last week's team, such as when undoing a swap, carries on where that pair left off.
  const back = await db.query('update cpu_team_memberships set to_week = null where fighter_id = $1 and cpu_team_id = $2 and to_week = $3', [fighterId, teamId, week - 1]);
  if (!back.rowCount) await db.query('insert into cpu_team_memberships (cpu_team_id, fighter_id, from_week, joined_via) values ($1,$2,$3,$4)', [teamId, fighterId, week, via]);
}

/** Two fighters trade teams, so every team always has exactly two. `restore` puts back how each had joined. */
export async function swapTeams(db: Db, by: Editor, id: string, withId: unknown, restore?: [string, string]) {
  const { season } = await fighterOf(db, id);
  refuseManager(season);
  const week = await editWeek(db, season.id);
  const other = typeof withId === 'string' ? await maybe(db, 'select id from fighters where id = $1 and season_id = $2', [withId, season.id]) : null;
  if (!other) throw new HttpError(400, 'bad_fighter');
  const a = await membership(db, id), b = await membership(db, other.id);
  if (a.cpu_team_id === b.cpu_team_id) throw new HttpError(400, 'same_team');
  // Before either team has played there is no chemistry to lose, so the new pairs start fresh.
  const started = await maybe(db, `select 1 from match_games g join sets s on s.id = g.set_id where s.season_id = $1 and s.kind <> 'exhibition'
    and (s.home_team_id = any($2) or s.away_team_id = any($2)) limit 1`, [season.id, [a.cpu_team_id, b.cpu_team_id]]);
  // Without teams, two fighters trade places in the schedule. Once either has played, their results stay with them.
  if (started && isSingles(season.config)) throw new HttpError(409, 'no_teams');
  const via = started ? 'admin' : 'initial';
  await putOnTeam(db, id, b.cpu_team_id, week, restore?.[0] ?? via);
  await putOnTeam(db, other.id, a.cpu_team_id, week, restore?.[1] ?? via);
  // Each takes the other's place in the team's order.
  await db.query('update cpu_team_memberships set position = case fighter_id when $1 then $3::smallint else $4::smallint end where fighter_id in ($1, $2) and to_week is null', [id, other.id, b.position, a.position]);
  await nameEntries(db, season.id);
  return record(db, by, season.id, 'fighter.swap', 'fighters', id,
    { with: other.id, teamId: a.cpu_team_id, withTeamId: b.cpu_team_id, via: [a.joined_via, b.joined_via] }, { with: other.id, teamId: b.cpu_team_id, withTeamId: a.cpu_team_id });
}

// Teams -----------------------------------------------------------------------

const teamFields = (t: any) => ({ name: t.name, shortName: t.short_name, color: t.colors?.primary ?? null, logoUrl: t.logo_url, divisionId: t.division_id });

export async function teamOf(db: Db, id: string) {
  const { season_id } = await one(db, 'select season_id from cpu_teams where id = $1', [id]);
  const season = await openSeason(db, season_id);
  return { season, team: await one(db, 'select * from cpu_teams where id = $1', [id]) };
}

export const only = <T extends object>(from: T, keys: string[]) => Object.fromEntries(keys.map(k => [k, (from as any)[k]]));

/** `together` is for saving several teams at once: their names are compared after all of them are saved. */
export async function editTeam(db: Db, by: Editor, id: string, change: any, together = false) {
  const { season, team } = await teamOf(db, id);
  const old = teamFields(team), next: any = { ...old };
  for (const k of Object.keys(old)) if (change[k] !== undefined) next[k] = typeof change[k] === 'string' ? change[k].trim() : change[k];
  if (next.logoUrl === '') next.logoUrl = null;
  if (typeof next.name !== 'string' || !next.name || next.name.length > 40) throw new HttpError(400, 'bad_team_name');
  if (typeof next.shortName !== 'string' || !/^[A-Za-z0-9]{2,4}$/.test(next.shortName)) throw new HttpError(400, 'bad_short_name');
  next.shortName = next.shortName.toUpperCase();
  if (isSingles(season.config) && !together && (next.name !== old.name || next.shortName !== old.shortName)) throw new HttpError(409, 'named_after_fighter');
  if (next.color !== null && !/^#[0-9a-f]{6}$/i.test(next.color)) throw new HttpError(400, 'bad_color');
  if (next.logoUrl !== null && !isPictureUrl(next.logoUrl)) throw new HttpError(400, 'bad_logo');
  if (!together && await maybe(db, 'select 1 from cpu_teams where season_id = $1 and id <> $2 and (lower(name) = lower($3) or lower(short_name) = lower($4))', [season.id, id, next.name, next.shortName])) {
    throw new HttpError(409, 'team_name_taken');
  }
  const moving = next.divisionId !== old.divisionId;
  if (moving) {
    if (isManager(season)) throw new HttpError(409, 'divisions_fixed');
    if (['playoffs', 'complete'].includes(season.phase)) throw new HttpError(409, 'divisions_final');
    if (typeof next.divisionId !== 'string' || !await maybe(db, 'select 1 from divisions d join conferences c on c.id = d.conference_id where d.id = $1 and c.season_id = $2', [next.divisionId, season.id])) {
      throw new HttpError(400, 'bad_division');
    }
  }
  const before = moving && !together ? await divisionIssues(db, season.id) : [];
  await db.query('update cpu_teams set name = $2, short_name = $3, colors = $4, logo_url = $5, division_id = $6 where id = $1',
    [id, next.name, next.shortName, { ...team.colors, ...(next.color ? { primary: next.color } : {}) }, next.logoUrl, next.divisionId]);
  if (moving) {
    if (!together) { // several teams at once may trade places, so they are checked when all have moved
      refuseIssues(await divisionIssues(db, season.id), before);
      await fitPlayoffs(db, season.id);
    }
  }
  const changed = Object.keys(old).filter(k => (old as any)[k] !== next[k]);
  return record(db, by, season.id, 'team.edit', 'cpu_teams', id, only(old, changed), only(next, changed));
}

/** Ends what a team had from `week` on. A row that only started then never applied, so it goes. */
export async function endRow(db: Db, table: 'home_stage_pool_entries' | 'item_ownerships', id: string, week: number) {
  const gone = await db.query(`delete from ${table} where id = $1 and from_week >= $2`, [id, week]);
  if (!gone.rowCount) await db.query(`update ${table} set to_week = $2 where id = $1`, [id, week - 1]);
}

export async function setStages(db: Db, by: Editor, id: string, stageIds: unknown) {
  const { season } = await teamOf(db, id);
  refuseManager(season);
  const week = await editWeek(db, season.id);
  // A team always has somewhere to host. Beyond that, any number of stages works.
  if (!ids(stageIds) || !stageIds.length) throw new HttpError(400, 'bad_stages');
  const ok = await many(db, 'select id from stages where id = any($1) and game_id = $2 and internal_id is not null', [stageIds, season.game_id]);
  if (ok.length !== stageIds.length) throw new HttpError(400, 'bad_stages');
  const now = await many(db, 'select * from home_stage_pool_entries where cpu_team_id = $1 and to_week is null order by stage_id', [id]);
  const out = now.filter(r => !stageIds.includes(r.stage_id));
  for (const r of out) await endRow(db, 'home_stage_pool_entries', r.id, week);
  for (const [i, stage] of stageIds.filter(s => !now.some(r => r.stage_id === s)).entries()) {
    await db.query('insert into home_stage_pool_entries (cpu_team_id, stage_id, source_fighter_id, from_week) values ($1,$2,$3,$4)', [id, stage, out[i]?.source_fighter_id ?? null, week]);
  }
  return record(db, by, season.id, 'team.stages', 'cpu_teams', id, { stageIds: now.map(r => r.stage_id) }, { stageIds: [...stageIds].sort() });
}

/** Each item belongs to one team. Taking another team's item gives them the one it replaces. */
export type ItemMove = { item: string; from: string | null; to: string | null };

/** Hands each item to its new team. null means no team has it. Refuses if an item has moved since `from` was read. */
export async function moveItems(db: Db, seasonId: string, moves: ItemMove[], week: number) {
  const owners = new Map((await many(db, 'select id, item_id, cpu_team_id from item_ownerships where season_id = $1 and to_week is null', [seasonId])).map(r => [r.item_id, r]));
  if (moves.some(m => (owners.get(m.item)?.cpu_team_id ?? null) !== m.from)) throw new HttpError(409, 'changed_since');
  for (const m of moves) {
    if (m.from) await endRow(db, 'item_ownerships', owners.get(m.item)!.id, week);
    if (m.to) await db.query('insert into item_ownerships (season_id, item_id, cpu_team_id, from_week) values ($1,$2,$3,$4)', [seasonId, m.item, m.to, week]);
  }
}

/** Every team keeps at least one of each kind that is on, so its Poké Balls and Assist Trophies always open to something of its own. */
export async function checkHolders(db: Db, seasonId: string) {
  const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]);
  for (const kind of kindsOn(config)) {
    const without = await maybe(db, `select t.name from cpu_teams t where t.season_id = $1 and not exists (select 1 from item_ownerships o join items i on i.id = o.item_id
      where o.cpu_team_id = t.id and o.to_week is null and i.kind = $2) order by t.name limit 1`, [seasonId, kind]);
    if (without) throw new HttpError(409, 'team_needs_summon', without.name);
  }
}

/**
 * Sets a team's items, as many as wanted. A team that loses one gets one that was given up, while there are any. `undoing` puts back exactly what a change moved.
 * `what` is 'summons' for its Pokémon and Assist Trophies, where a Pokémon only ever replaces a Pokémon.
 */
export async function setItems(db: Db, by: Editor, id: string, itemIds: unknown, undoing?: ItemMove[], what: 'items' | 'summons' = 'items') {
  const { season } = await teamOf(db, id);
  refuseManager(season);
  const week = await editWeek(db, season.id);
  if (!ids(itemIds)) throw new HttpError(400, 'bad_items');
  const kinds = what === 'items' ? ['item'] : SUMMON_KINDS, kind = new Map((await holdable(db, season.game_id, season.config, kinds)).map(i => [i.id as string, i.kind as string]));
  if (!itemIds.every(i => kind.has(i))) throw new HttpError(400, 'bad_items');
  const owners = await many(db, 'select o.item_id, o.cpu_team_id from item_ownerships o join items i on i.id = o.item_id where o.season_id = $1 and o.to_week is null and i.kind = any($2) order by o.item_id', [season.id, kinds]);
  const now: string[] = owners.filter(r => r.cpu_team_id === id).map(r => r.item_id);
  const taken: ItemMove[] = itemIds.filter(x => !now.includes(x)).map(item => ({ item, from: owners.find(r => r.item_id === item)?.cpu_team_id ?? null, to: id }));
  const losers = kinds.map(k => ({ k, teams: taken.flatMap(m => (kind.get(m.item) === k && m.from) || []) }));
  const moves = undoing?.map(m => ({ item: m.item, from: m.to, to: m.from })) ?? [...taken, ...now.filter(x => !itemIds.includes(x)).map(item => ({ item, from: id, to: losers.find(l => l.k === kind.get(item))?.teams.shift() ?? null }))];
  await moveItems(db, season.id, moves, week);
  if (what === 'summons') await checkHolders(db, season.id);
  return record(db, by, season.id, `team.${what}`, 'cpu_teams', id, { itemIds: now, ...(moves.length ? { moves } : {}) }, { itemIds: [...itemIds].sort() });
}

export type Conference = { id?: string | null; name: string; divisions: Array<{ id?: string | null; name: string; teamIds: string[] }> };

export async function divisionsOf(db: Db, seasonId: string): Promise<Conference[]> {
  const rows = await many(db, `select c.id, c.name, d.id division_id, d.name division, (select coalesce(json_agg(t.id order by t.name), '[]') from cpu_teams t where t.division_id = d.id) "teamIds"
    from conferences c join divisions d on d.conference_id = c.id where c.season_id = $1 order by c.name, d.name`, [seasonId]);
  return [...new Set(rows.map(r => r.id))].map(id => ({ id, name: rows.find(r => r.id === id)!.name, divisions: rows.filter(r => r.id === id).map(r => ({ id: r.division_id, name: r.division, teamIds: r.teamIds })) }));
}

/** The playoffs need a winner from every division and enough other teams for the wildcards. */
export async function divisionIssues(db: Db, seasonId: string): Promise<Issue[]> {
  const { config, mode } = await one(db, 'select config, mode from seasons where id = $1', [seasonId]);
  if (isManager({ mode })) return []; // places go to owners, not divisions
  return cutIssues(cutFor(config), (await divisionsOf(db, seasonId)).map(c => ({ name: c.name, divisions: c.divisions.map(d => ({ name: d.name, teams: d.teamIds.length })) })));
}

// Game rules --------------------------------------------------------------------

const RULES = ['stocks', 'timerMinutes', 'teamAttack', 'itemFrequencyDefault', 'baseHandicap', 'homeHandicap', 'bestOfRegular', 'bestOfPlayoff', 'chemistry'] as const;
export const rulesOf = (cfg: SeasonConfig) => only({ ...cfg, homeHandicap: cfg.homeHandicap ?? 0, chemistry: only(cfg.chemistry, ['halfAtSets', 'fullAtSets', 'penaltySets']) }, [...RULES]) as Pick<SeasonConfig, typeof RULES[number]>;

export async function setRules(db: Db, by: Editor, seasonId: string, change: any) {
  const season = await openSeason(db, seasonId);
  await editWeek(db, seasonId);
  const old = rulesOf(season.config), next: any = { ...old };
  for (const k of RULES) if (change[k] !== undefined) next[k] = k === 'chemistry' ? { ...old.chemistry, ...change[k] } : change[k];
  for (const k of ['stocks', 'timerMinutes'] as const) if (!whole(next[k], RULE_LIMITS[k])) throw new HttpError(400, 'bad_rule', k);
  for (const k of ['baseHandicap', 'homeHandicap'] as const) if (!sixteenths(next[k], RULE_LIMITS[k])) throw new HttpError(400, 'bad_rule', k);
  for (const k of ['bestOfRegular', 'bestOfPlayoff'] as const) if (!RULE_LIMITS.bestOf.includes(next[k])) throw new HttpError(400, 'bad_rule', k);
  const handicaps = (r: typeof next) => [...handicapIssues(r.baseHandicap, r.homeHandicap), ...settingsIssues(allSettings(season.config), Infinity, r)]; // the playoffs can add their own
  refuseIssues(handicaps(next), handicaps(old));
  if (next.bestOfRegular !== old.bestOfRegular) await checkTurns(db, seasonId, { ...season.config, bestOfRegular: next.bestOfRegular }, season.config);
  if (typeof next.teamAttack !== 'boolean') throw new HttpError(400, 'bad_rule', 'teamAttack');
  if (!RULE_LIMITS.itemFrequency.includes(next.itemFrequencyDefault)) throw new HttpError(400, 'bad_rule', 'itemFrequencyDefault');
  next.chemistry = only(next.chemistry, ['halfAtSets', 'fullAtSets', 'penaltySets']);
  if (Object.values(next.chemistry).some(n => !whole(n, RULE_LIMITS.chemistrySets)) || next.chemistry.halfAtSets > next.chemistry.fullAtSets) throw new HttpError(400, 'bad_chemistry');
  await db.query('update seasons set config = config || $2::jsonb where id = $1', [seasonId, { ...next, chemistry: { ...season.config.chemistry, ...next.chemistry } }]);
  // Each match stores its own length, so matches that haven't locked are updated too.
  await db.query(`update sets set best_of = coalesce((overrides->>'bestOf')::int, case kind when 'playoff' then $2::int else $3::int end) where season_id = $1 and kind <> 'exhibition' and status in ('scheduled','voting')`,
    [seasonId, next.bestOfPlayoff, next.bestOfRegular]);
  const changed = RULES.filter(k => !isDeepStrictEqual((old as any)[k], next[k]));
  return record(db, by, seasonId, 'season.rules', 'seasons', seasonId, only(old, changed as any), only(next, changed as any));
}

/** In teams that take turns, everyone has to get one within a regular match. */
export async function checkTurns(db: Db, seasonId: string, config: any, old: any) {
  const { size } = await one(db, `select coalesce(max(n), 2)::int size from (select count(*) n from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id
    where t.season_id = $1 and m.to_week is null group by t.id) x`, [seasonId]);
  const { game_id } = await one(db, 'select game_id from seasons where id = $1', [seasonId]);
  refuseIssues(turnIssues(size, turnsOf(config, game_id)), turnIssues(size, turnsOf(old, game_id)));
}
/** How a season's teams share their regular matches. */
export const turnsOf = (config: any, gameId: string): Turns => ({ atOnce: seasonAtOnce(config, gameId), bestOf: config.bestOfRegular, who: setting(config, 'lineup.who'), playAll: setting(config, 'lineup.playAll') });

/** Gives the season as many playoff weeks as its bracket needs. The bracket is drawn when the regular season ends, so nothing changes after that. */
export async function fitPlayoffs(db: Db, seasonId: string) {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const rows = isManager(season) ? [] : await computeStandings(db, seasonId, 0), teams = isManager(season) ? season.config.manager.places as number : overallSeedOrder(rows, playoffSeeds(rows, cutFor(season.config))).length;
  if (teams < 2) throw new HttpError(409, 'division_too_small');
  const { rounds, byes } = bracketShape(teams);
  if (rounds !== season.playoff_rounds) {
    if (['playoffs', 'complete'].includes(season.phase)) throw new HttpError(409, 'divisions_final');
    await db.query('delete from season_weeks where season_id = $1 and week_number > $2', [seasonId, season.regular_weeks + rounds]);
    const { first } = await one(db, `select to_char(starts_at at time zone 'America/New_York' + interval '2 days', 'YYYY-MM-DD') as first from season_weeks where season_id = $1 and week_number = 1`, [seasonId]);
    await insertWeeks(db, seasonId, first, season.regular_weeks, rounds);
    await db.query('update seasons set playoff_rounds = $2 where id = $1', [seasonId, rounds]);
  }
  return { teams, rounds, byes };
}

// Schedule ----------------------------------------------------------------------

export async function setOf(db: Db, id: string) {
  const { season_id } = await one(db, 'select season_id from sets where id = $1', [id]);
  const season = await openSeason(db, season_id);
  const set = await one(db, `select s.*, w.week_number, w.finalized_at from sets s left join season_weeks w on w.id = s.week_id where s.id = $1 for no key update of s`, [id]);
  if (set.kind === 'exhibition') throw new HttpError(400, 'not_a_league_match');
  return { season, set };
}

const setFields = (s: any) => ({ homeTeamId: s.home_team_id, awayTeamId: s.away_team_id, scheduledAt: new Date(s.scheduled_at).toISOString(), overrides: s.overrides ?? {} });

/** The week a match at this time belongs to. The time must leave room for the settings to lock first. */
async function weekAt(db: Db, season: any, value: unknown, now: Date, stay?: { week: string; code: 'playoff_week_fixed' | 'same_week_only' }) {
  const rows = await many(db, 'select * from season_weeks where season_id = $1 order by week_number', [season.id]);
  const [bad] = matchTimeIssues(value, { now: season.test_now ?? now, lockMinutes: season.config.gameDayVote.closesMinutesBefore, weeks: rows.map(w => ({ number: w.week_number, phase: w.phase, startsAt: w.starts_at, endsAt: w.ends_at, final: !!w.finalized_at })),
    ...(stay ? { stay: { week: rows.find(w => w.id === stay.week)!.week_number, code: stay.code } } : {}) });
  if (bad) throw new RuleError(['bad_time', 'time_too_soon', 'outside_season'].includes(bad.code) ? 400 : 409, bad.code, bad.text);
  const at = new Date(value as string | Date);
  return { at, week: rows.find(w => w.starts_at <= at && w.ends_at >= at)! };
}

async function checkTeams(db: Db, season: any, setId: string | null, home: unknown, away: unknown, at: Date) {
  if (typeof home !== 'string' || typeof away !== 'string' || home === away) throw new HttpError(400, 'bad_teams');
  if ((await many(db, 'select id from cpu_teams where season_id = $1 and id = any($2)', [season.id, [home, away]])).length !== 2) throw new HttpError(400, 'bad_teams');
  await refuseSameOwner(db, season, home, away);
  if (await maybe(db, `select 1 from sets where season_id = $1 and scheduled_at = $2 and status <> 'void' and ($3::uuid is null or id <> $3) and (home_team_id = any($4) or away_team_id = any($4))`,
    [season.id, at, setId, [home, away]])) throw new HttpError(409, 'team_busy');
}

const cancelVotes = (db: Db, setId: string) => db.query(`update vote_windows set status = 'cancelled' where set_id = $1`, [setId]);

/** Holds the runner off a locked match. Refuses once the runner has taken it. */
export async function holdUnstarted(db: Db, set: any) {
  const job = await maybe(db, `select * from runner_jobs where set_id = $1 and status in ('queued','claimed','running') for update`, [set.id]);
  if (!['scheduled', 'voting', 'locked'].includes(set.status) || (job && job.status !== 'queued')) throw new HttpError(409, 'match_started');
  return job;
}

/** Takes a match that hasn't started back to its plain scheduled state, so it votes and locks again. */
export async function unlock(db: Db, set: any) {
  const job = await holdUnstarted(db, set);
  if (job) await db.query(`update runner_jobs set status = 'cancelled' where id = $1`, [job.id]);
  await db.query('delete from set_locked_settings where set_id = $1', [set.id]);
  await cancelVotes(db, set.id);
  await db.query(`update sets set status = 'scheduled' where id = $1`, [set.id]);
}

/** Fighters with their own level or handicap for one match, by id. */
async function cleanFighters(db: Db, season: any, input: unknown) {
  if (typeof input !== 'object' || !input || Array.isArray(input) || Object.keys(input).length > 12) throw new HttpError(400, 'bad_rule', 'fighters');
  const { level_min, level_max } = await one(db, 'select level_min, level_max from games where id = $1', [season.game_id]);
  const known = new Set((await many(db, 'select id from fighters where season_id = $1 and id::text = any($2)', [season.id, Object.keys(input)])).map(f => f.id)), out: Record<string, { level?: number; handicap?: number }> = {};
  for (const [id, v] of Object.entries(input as Record<string, any>)) {
    if (!known.has(id)) throw new HttpError(400, 'bad_rule', 'fighters');
    const level = v?.level ?? null, handicap = v?.handicap ?? null;
    if (level !== null && !whole(level, [level_min, level_max])) throw new HttpError(400, 'bad_level', `levels run from ${level_min} to ${level_max}`);
    if (handicap !== null && !sixteenths(handicap, RULE_LIMITS.baseHandicap)) throw new HttpError(400, 'bad_rule', 'handicap');
    if (level !== null || handicap !== null) out[id] = { ...(level !== null && { level }), ...(handicap !== null && { handicap }) };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The rules one match can have of its own. Anything left out follows the season. */
async function cleanOverrides(db: Db, season: any, kind: string, input: unknown) {
  if (typeof input !== 'object' || !input || Array.isArray(input)) throw new HttpError(400, 'bad_rule');
  const o: any = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null && v !== undefined));
  const bad = (key: string) => { throw new HttpError(400, 'bad_rule', key); };
  for (const [k, v] of Object.entries(o)) {
    if (k === 'stocks' || k === 'timerMinutes') { if (!whole(v, RULE_LIMITS[k])) bad(k); }
    else if (k === 'teamAttack' || k === 'chemistry') { if (typeof v !== 'boolean') bad(k); }
    else if (k === 'baseHandicap' || k === 'homeHandicap') { if (!sixteenths(v, RULE_LIMITS[k])) bad(k); }
    else if (k === 'fighters') o.fighters = await cleanFighters(db, season, v);
    else if (k === 'itemFrequencyDefault') { if (!RULE_LIMITS.itemFrequency.includes(v as any)) bad(k); }
    else if (k === 'bestOf') { if (!RULE_LIMITS.bestOf.includes(v as any)) bad(k); }
    else if (k === 'itemIds') {
      const items = ids(v) ? await many(db, `select id from items where id::text = any($1) and game_id = $2 and internal_id is not null and kind = 'item'`, [v, season.game_id]) : [];
      if (!ids(v) || items.length !== v.length) throw new HttpError(400, 'bad_items');
      o.itemIds = [...v].sort();
    } else if (k === 'summons') {
      // { pokemon: { home: [ids], away: [ids] }, assist: ... }. A kind that isn't there follows what the teams have.
      const given = Object.entries(typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : { '': v }).filter(([, x]) => x);
      for (const [kind, sides] of given) {
        const could = new Set(kindsOn(season.config).includes(kind as any) ? (await holdable(db, season.game_id, season.config, [kind])).map(i => i.id) : []);
        if (![sides.home, sides.away].every(x => ids(x) && x.length && x.every(i => could.has(i))) || !ids([...sides.home, ...sides.away])) throw new HttpError(400, 'bad_match_summons');
      }
      if (given.length) o.summons = Object.fromEntries(given.map(([kind, x]) => [kind, { home: [...x.home].sort(), away: [...x.away].sort() }])); else delete o.summons;
    } else if (k === 'stages') {
      const length = matchLength(season.config, { kind, overrides: o }), stages = Object.entries(v as object).filter(([, id]) => id), used = [...new Set(stages.map(([, id]) => id))];
      if (stages.some(([g]) => !whole(Number(g), [1, length]))) throw new HttpError(400, 'bad_game_number');
      if ((await many(db, 'select id from stages where id::text = any($1) and game_id = $2 and internal_id is not null', [used, season.game_id])).length !== used.length) throw new HttpError(400, 'bad_stages');
      if (stages.length) o.stages = Object.fromEntries(stages); else delete o.stages;
    } else bad(k);
    if (o[k] === undefined) delete o[k];
  }
  return o;
}

export async function editSet(db: Db, by: Editor, id: string, change: any) {
  const { season, set } = await setOf(db, id);
  if (set.status === 'void') throw new HttpError(409, 'match_cancelled');
  const old = setFields(set), next: any = { ...old };
  for (const k of Object.keys(old)) if (change[k] !== undefined) next[k] = change[k];
  const { at, week } = await weekAt(db, season, next.scheduledAt, by.now, set.kind === 'playoff' ? { week: set.week_id, code: 'playoff_week_fixed' } : undefined);
  next.scheduledAt = at.toISOString();
  next.overrides = await cleanOverrides(db, season, set.kind, next.overrides);
  if (isDeepStrictEqual(old, next)) return { id: null };
  if (set.kind === 'regular' && next.overrides.bestOf && next.overrides.bestOf !== old.overrides.bestOf) await checkTurns(db, season.id, { ...season.config, bestOfRegular: next.overrides.bestOf }, season.config);
  const handicaps = (overrides: any) => { const r = matchRules(season.config, { kind: set.kind, overrides }); return handicapIssues(r.baseHandicap, r.homeHandicap); };
  refuseIssues(handicaps(next.overrides), handicaps(old.overrides));
  await unlock(db, set);
  const teamsChanged = next.homeTeamId !== old.homeTeamId || next.awayTeamId !== old.awayTeamId;
  if (set.kind === 'playoff' && teamsChanged) await changePlayoffTeams(db, by, season, set, next);
  await checkTeams(db, season, id, next.homeTeamId, next.awayTeamId, at);
  if (teamsChanged) await refundPredictions(db, id);
  await db.query('update sets set home_team_id = $2, away_team_id = $3, scheduled_at = $4, week_id = $5, best_of = $6, overrides = $7 where id = $1',
    [id, next.homeTeamId, next.awayTeamId, at, week.id, matchLength(season.config, { kind: set.kind, overrides: next.overrides }), next.overrides]);
  const changed = Object.keys(old).filter(k => !isDeepStrictEqual((old as any)[k], next[k]));
  return record(db, by, season.id, 'set.edit', 'sets', id, only(old, changed), only(next, changed));
}

/** Playoff matches only use teams in the bracket. A team already in another match this round trades places with the one it replaces. */
async function changePlayoffTeams(db: Db, by: Editor, season: any, set: any, next: any) {
  const bracket = new Set((await many(db, 'select cpu_team_id from playoff_bracket_slots where season_id = $1 and round = 0', [season.id])).map(r => r.cpu_team_id));
  if (![next.homeTeamId, next.awayTeamId].every(t => bracket.has(t))) throw new HttpError(400, 'not_in_bracket');
  const others = await many(db, `select * from sets where season_id = $1 and kind = 'playoff' and playoff_round = $2 and id <> $3 and status <> 'void' for no key update`, [season.id, set.playoff_round, set.id]);
  const left = [set.home_team_id, set.away_team_id].filter(t => t !== next.homeTeamId && t !== next.awayTeamId);
  for (const team of [next.homeTeamId, next.awayTeamId].filter(t => t !== set.home_team_id && t !== set.away_team_id)) {
    const other = others.find(s => s.home_team_id === team || s.away_team_id === team), replaced = left.shift();
    if (!other) continue;
    const side = other.home_team_id === team ? 'home_team_id' : 'away_team_id', before = setFields(other);
    await unlock(db, other);
    await refundPredictions(db, other.id);
    await db.query(`update sets set ${side} = $2 where id = $1`, [other.id, replaced]);
    other[side] = replaced;
    await db.query('update playoff_bracket_slots set cpu_team_id = $2 where set_id = $1', [other.id, other.home_team_id]);
    const after = setFields(other), key = side === 'home_team_id' ? 'homeTeamId' : 'awayTeamId';
    await record(db, by, season.id, 'set.edit', 'sets', other.id, only(before, [key]), only(after, [key]));
  }
  await db.query('update playoff_bracket_slots set cpu_team_id = $2 where set_id = $1', [set.id, next.homeTeamId]);
}

export async function addSet(db: Db, by: Editor, seasonId: string, input: any) {
  const season = await openSeason(db, seasonId);
  const { at, week } = await weekAt(db, season, input.scheduledAt, by.now);
  await checkTeams(db, season, null, input.homeTeamId, input.awayTeamId, at);
  const set = await one(db, `insert into sets (season_id, week_id, kind, home_team_id, away_team_id, best_of, scheduled_at, status) values ($1,$2,'regular',$3,$4,$5,$6,'scheduled') returning *`,
    [seasonId, week.id, input.homeTeamId, input.awayTeamId, matchLength(season.config, { kind: 'regular' }), at]);
  return { ...await record(db, by, seasonId, 'set.add', 'sets', set.id, {}, setFields(set)), setId: set.id };
}

/** Stops a match counting. What was played stays on record, but earns no points. */
async function voidSet(db: Db, set: any) {
  if (set.finalized_at) throw new HttpError(409, 'week_final');
  await db.query(`update runner_jobs set status = 'cancelled' where set_id = $1 and status in ('queued','claimed','running')`, [set.id]);
  await cancelVotes(db, set.id);
  await db.query('delete from fighter_set_points where set_id = $1', [set.id]);
  await db.query(`update sets set status = 'void' where id = $1`, [set.id]);
}

export async function cancelSet(db: Db, by: Editor, id: string) {
  const { season, set } = await setOf(db, id);
  if (set.status === 'void') return { id: null };
  if (set.kind === 'playoff') throw new HttpError(409, 'playoff_needs_winner');
  if (set.status === 'locked') await unlock(db, set);
  if (!['live', 'complete'].includes(set.status)) await refundPredictions(db, id); // the match may be restored, and people can then pick again
  await voidSet(db, set);
  return record(db, by, season.id, 'set.cancel', 'sets', id, { status: set.status === 'voting' || set.status === 'locked' ? 'scheduled' : set.status }, { status: 'void' });
}

/** Cancels a match that has started and plays it again as a new one, so the first attempt stays on record. */
export async function replaySet(db: Db, by: Editor, id: string, input: any) {
  const { season, set } = await setOf(db, id);
  if (!['live', 'complete'].includes(set.status)) throw new HttpError(409, 'not_played_yet');
  const { at } = await weekAt(db, season, input.scheduledAt, by.now, { week: set.week_id, code: 'same_week_only' });
  await voidSet(db, set);
  await checkTeams(db, season, id, set.home_team_id, set.away_team_id, at);
  const again = await one(db, `insert into sets (season_id, week_id, kind, playoff_round, home_team_id, away_team_id, best_of, scheduled_at, status, overrides) values ($1,$2,$3,$4,$5,$6,$7,$8,'scheduled',$9) returning id`,
    [season.id, set.week_id, set.kind, set.playoff_round, set.home_team_id, set.away_team_id, matchLength(season.config, set), at, set.overrides]);
  await db.query('update playoff_bracket_slots set set_id = $2 where set_id = $1', [id, again.id]);
  // A special stays special when it is played again.
  await db.query('update season_weeks set headline_set = $2, primetime_at = case when primetime_at = $3 then $4::timestamptz end where headline_set = $1', [id, again.id, set.scheduled_at, at]);
  return { ...await record(db, by, season.id, 'set.replay', 'sets', id, { status: set.status }, { status: 'void', setId: again.id }), setId: again.id };
}

/** Locks a match again with the latest settings. Its votes still count. */
export async function relockSet(db: Db, by: Editor, id: string) {
  const { season, set } = await setOf(db, id);
  if (set.status !== 'locked') throw new HttpError(409, set.status === 'live' ? 'match_started' : 'not_locked');
  await holdUnstarted(db, set);
  const before = await one(db, 'select locked_at from set_locked_settings where set_id = $1', [id]);
  await db.query('delete from set_locked_settings where set_id = $1', [id]);
  await db.query(`update sets set status = 'scheduled', best_of = $2 where id = $1`, [id, matchLength(season.config, set)]);
  const row = await lockSettings(db, id, season.test_now ?? by.now);
  return record(db, by, season.id, 'set.relock', 'sets', id, { lockedAt: before.locked_at.toISOString() }, { lockedAt: row.locked_at.toISOString() });
}

// History and undo --------------------------------------------------------------

const UNDOABLE = ['fighter.level', 'fighter.character', 'fighter.swap', 'team.edit', 'team.stages', 'team.items', 'team.summons', 'season.rules', 'set.edit', 'set.add', 'set.cancel'];

/** How to undo the changes made in other files, by action. Each one refuses with `still` if the value has changed again since. */
export const undoers: Record<string, (db: Db, by: Editor, change: any, still: (current: object) => void) => Promise<Change>> = {};
const undoable = (action: string) => UNDOABLE.includes(action) || action in undoers;

export async function changes(db: Db, seasonId: string, limit = 100) {
  const rows = await many(db, `select a.id, a.action, a.entity_id, a.before, a.after, a.at, a.undone_by, u.handle from audit_log a left join users u on u.id = a.actor_id
    where a.season_id = $1 order by a.id desc limit $2`, [seasonId, limit]);
  return rows.map(r => ({ id: r.id, action: r.action, entityId: r.entity_id, before: r.before, after: r.after, at: r.at, by: r.handle, undone: r.undone_by !== null,
    canUndo: r.undone_by === null && undoable(r.action) && !(r.action === 'set.cancel' && r.before.status !== 'scheduled') }));
}

export async function undo(db: Db, by: Editor, changeId: unknown) {
  if (!/^\d{1,15}$/.test(String(changeId))) throw new HttpError(404, 'not_found');
  const found = await one(db, 'select season_id from audit_log where id = $1', [changeId]);
  if (!found.season_id) throw new HttpError(409, 'cannot_undo');
  await openSeason(db, found.season_id);
  const c = await one(db, 'select * from audit_log where id = $1', [changeId]);
  if (c.undone_by) throw new HttpError(409, 'already_undone');
  if (!undoable(c.action)) throw new HttpError(409, 'cannot_undo');
  const id = c.entity_id as string;
  // Undoing over someone's later change would lose it, so the value must still be the one this change set.
  const still = (current: object) => { if (!isDeepStrictEqual(only(current, Object.keys(c.after)), c.after)) throw new HttpError(409, 'changed_since'); };
  const rows = async (sql: string) => (await many(db, sql, [id])).map(r => r.id);
  let done: Change;
  switch (c.action) {
    case 'fighter.level':
      still(await one(db, 'select level from fighters where id = $1', [id]));
      done = await setLevel(db, by, id, c.before.level); break;
    case 'fighter.character':
      still(await one(db, 'select character_id "characterId" from fighters where id = $1', [id]));
      done = await setCharacter(db, by, id, c.before.characterId); break;
    case 'fighter.swap':
      still({ with: c.after.with, teamId: (await membership(db, id)).cpu_team_id, withTeamId: (await membership(db, c.after.with)).cpu_team_id });
      done = await swapTeams(db, by, id, c.after.with, c.before.via); break;
    case 'team.edit':
      still(teamFields(await one(db, 'select * from cpu_teams where id = $1', [id])));
      done = await editTeam(db, by, id, c.before); break;
    case 'team.stages':
      still({ stageIds: await rows('select stage_id id from home_stage_pool_entries where cpu_team_id = $1 and to_week is null order by stage_id') });
      done = await setStages(db, by, id, c.before.stageIds); break;
    case 'team.items':
    case 'team.summons':
      still({ itemIds: await rows(`select o.item_id id from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = $1 and o.to_week is null and (i.kind = 'item') = ${c.action === 'team.items'} order by o.item_id`) });
      done = await setItems(db, by, id, c.before.itemIds, c.before.moves, c.action === 'team.items' ? 'items' : 'summons'); break;
    case 'season.rules':
      still(rulesOf((await one(db, 'select config from seasons where id = $1', [id])).config));
      done = await setRules(db, by, id, c.before); break;
    case 'set.edit':
      still(setFields(await one(db, 'select * from sets where id = $1', [id])));
      done = await editSet(db, by, id, c.before); break;
    case 'set.add':
      await holdUnstarted(db, await one(db, 'select * from sets where id = $1', [id]));
      done = await cancelSet(db, by, id); break;
    default: {
      if (undoers[c.action]) { done = await undoers[c.action]!(db, by, c, still); break; }
      // set.cancel
      const { season, set } = await setOf(db, id);
      if (set.status !== 'void' || c.before.status !== 'scheduled') throw new HttpError(409, set.status === 'void' ? 'cannot_undo' : 'changed_since');
      const { at } = await weekAt(db, season, set.scheduled_at, by.now, set.kind === 'playoff' ? { week: set.week_id, code: 'playoff_week_fixed' } : undefined);
      await checkTeams(db, season, id, set.home_team_id, set.away_team_id, at);
      await db.query(`update sets set status = 'scheduled', best_of = $2 where id = $1`, [id, matchLength(season.config, set)]);
      done = await record(db, by, season.id, 'set.restore', 'sets', id, { status: 'void' }, { status: 'scheduled' });
    }
  }
  await db.query('update audit_log set undone_by = $2 where id = $1', [changeId, done.id]);
  return done;
}

// What the admin pages show -------------------------------------------------------

export async function editorView(db: Db, seasonId: string, now: Date) {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const game = await one(db, 'select level_min, level_max from games where id = $1', [season.game_id]);
  const catalog = async (table: string, where = '') => many(db, `select id, name, slug from ${table} where game_id = $1 ${where} order by name`, [season.game_id]);
  const teams = await many(db, `select t.id, t.name, t.short_name "shortName", t.colors->>'primary' color, t.logo_url "logoUrl", t.division_id "divisionId",
      (select coalesce(json_agg(stage_id), '[]') from home_stage_pool_entries p where p.cpu_team_id = t.id and p.to_week is null) "stageIds",
      (select coalesce(json_agg(item_id), '[]') from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = t.id and o.to_week is null and i.kind = 'item') "itemIds",
      (select coalesce(json_agg(item_id order by i.kind desc, i.name), '[]') from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = t.id and o.to_week is null and i.kind <> 'item') "summonIds"
    from cpu_teams t where t.season_id = $1 order by t.name`, [seasonId]);
  const weeks = await many(db, `select week_number number, phase, starts_at "startsAt", ends_at "endsAt", finalized_at is not null final from season_weeks where season_id = $1 order by week_number`, [seasonId]);
  return {
    season: { id: season.id, name: season.name, number: season.number, phase: season.phase, paused: !!season.paused_at, testNow: season.test_now },
    rules: rulesOf(season.config), limits: { ...RULE_LIMITS, level: [game.level_min, game.level_max], homeStages: 1 },
    lockMinutes: season.config.gameDayVote.closesMinutesBefore,
    characters: await catalog('characters', 'and cpu_allowed'), stages: await catalog('stages', 'and internal_id is not null'), items: (await holdable(db, season.game_id, season.config, ['item'])).sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name, slug }) => ({ id, name, slug })),
    divisions: await many(db, `select d.id, d.name, c.name conference from divisions d join conferences c on c.id = d.conference_id where c.season_id = $1 order by c.name, d.name`, [seasonId]),
    weeks, holidays: await holidaysAhead(db, season, weeks as any, now),
    teams,
    fighters: await many(db, `select f.id, f.level, f.character_id "characterId", coalesce(f.nickname, c.name) name, c.name "character", f.nickname, f.picture_url "pictureUrl", c.slug, c.game_id game, m.cpu_team_id "teamId", row_number() over (partition by m.cpu_team_id order by m.position nulls last, m.from_week, m.fighter_id)::int turn, exists(select 1 from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1
        and s.status in ('live','complete','void') and (l.home_fighters ? f.id::text or l.away_fighters ? f.id::text)) played
      from fighters f join characters c on c.id = f.character_id join cpu_team_memberships m on m.fighter_id = f.id and m.to_week is null where f.season_id = $1 order by c.name`, [seasonId]),
  };
}
