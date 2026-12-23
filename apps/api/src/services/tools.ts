// Admin tools for a whole season: settings, the calendar, divisions, every team at once, presets, new seasons, pausing,
// people and the announcement. Single fighters, teams and matches are in admin.ts.

import { ADMIN_PARTS } from '../domain/adminParts.js';
import { entryLimits, isSingles, SINGLES_GAMES } from '../domain/singles.js';
import { conferenceOf, deadlineWeek, divisionOf, managerCalendarIssues, managerIssues, managerMostPerWeek, type Grid } from '../domain/managerRules.js';
import { bracketShape } from '../domain/cpuLeague.js';
import { fightersAtOnce, TOGETHER } from '../domain/teamSize.js';
import { calendarIssues, firstMatchDate, fitRoster, fitTimes, mondayOf, mostPerWeek, playInMatch, SEASON_LIMITS, shapeIssues, startIssues, timesIssues, type Issue } from '../domain/seasonRules.js';
import { gridOf, isManager, managerSchedule, refuseManager, setupManager, teamOrder } from './managerSeason.js';
import { nameEntries } from './singles.js';
import { isPictureUrl } from './pictures.js';
import { randomInt } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { HttpError, many, maybe, one, RuleError, type Db } from '../db.js';
import { fantasyPlayoffWeeks, leagueDefaults, roundRobin } from '../domain/leagueRules.js';
import { rng } from '../domain/odds.js';
import { datedGame, makeSchedule, placeWeek, slotMinutes } from '../domain/schedule.js';
import { V1_SET_WIN_BONUS, V1_WEIGHTS } from '../domain/scoring.js';
import { GAMES } from '../seed/catalog.js';
import { gameConfig, TEAMS, ULTIMATE_CONFERENCES, ULTIMATE_DIVISIONS, ULTIMATE_TEAMS } from '../seed/teams.js';
import * as edit from './admin.js';
import { divisionIssues, divisionsOf, editWeek, ids, openSeason, record, undoers, whole, type Change, type Conference, type Editor } from './admin.js';
import { rulesetFor, TEAM_SIZES, teamChemistry } from './matches.js';
import { refundPredictions } from './predictions.js';
import { setScoring } from './results.js';
import { createSeason, currentWeek, DEFAULT_CONFIG, fightersIn, insertWeeks, setupSeason, type SeasonConfig } from './season.js';
import { allSettings, checkSettings, cutFor, managerSetting, refuseIssues, SETTINGS, sizesFor, TABLE_SETTINGS, withSettings } from './settings.js';
import { hasLocked, setSummons, summonsView } from './summonAdmin.js';
import { canHold, holdable, kindsOn, readRules, type SummonRules } from './summons.js';
import { themeTeams } from './teamThemes.js';

const text = (v: unknown, max: number, code: string) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > max) throw new HttpError(400, code);
  return s;
};
const map = (v: unknown, code: string): Array<[string, any]> => {
  if (typeof v !== 'object' || !v || Array.isArray(v)) throw new HttpError(400, code);
  return Object.entries(v);
};

// Settings ----------------------------------------------------------------------

export async function setSettings(db: Db, by: Editor, seasonId: string, input: unknown): Promise<Change> {
  const season = await openSeason(db, seasonId), change = Object.fromEntries(map(input, 'bad_setting'));
  await editWeek(db, seasonId);
  checkSettings(season.config, change, await fightersIn(db, seasonId));
  const old = allSettings(season.config), changed = Object.keys(change).filter(k => old[k] !== change[k]);
  if (!changed.length) return { id: null };
  const next = edit.only(change, changed), config = withSettings(season.config, next);
  if (changed.some(k => k.startsWith('lineup.'))) await edit.checkTurns(db, seasonId, config, season.config);
  const before = await divisionIssues(db, seasonId);
  await db.query('update seasons set config = $2 where id = $1', [seasonId, config]);
  if (changed.some(k => TABLE_SETTINGS.includes(k))) {
    if (['playoffs', 'complete'].includes(season.phase)) throw new HttpError(409, 'divisions_final');
    refuseIssues(await divisionIssues(db, seasonId), before);
    await edit.fitPlayoffs(db, seasonId);
  }
  if (changed.includes('gameDayVote.closesMinutesBefore')) {
    await db.query(`update vote_windows w set closes_at = s.scheduled_at - make_interval(mins => $2) from sets s where s.id = w.set_id and s.season_id = $1 and w.status = 'open'`, [seasonId, config.gameDayVote.closesMinutesBefore]);
  }
  if (changed.includes('fantasy.tradeDeadlineWeek')) await db.query('update leagues set trade_deadline_week = $2 where season_id = $1', [seasonId, next['fantasy.tradeDeadlineWeek']]);
  if (changed.some(k => k.startsWith('fantasy.sizes.'))) await refreshLeagues(db, seasonId);
  return record(db, by, seasonId, 'season.settings', 'seasons', seasonId, edit.only(old, changed), next);
}
undoers['season.settings'] = async (db, by, c, still) => {
  still(allSettings((await one(db, 'select config from seasons where id = $1', [c.entity_id])).config));
  return setSettings(db, by, c.entity_id, c.before);
};

/** Leagues still waiting for their draft follow the season's sizes, unless an admin gave them their own. */
async function refreshLeagues(db: Db, seasonId: string) {
  const { config, regular_weeks } = await one(db, 'select config, regular_weeks from seasons where id = $1', [seasonId]);
  for (const l of await many(db, `select * from leagues where season_id = $1 and status = 'forming' and not custom_rules`, [seasonId])) {
    const d = leagueDefaults(l.max_teams, regular_weeks, sizesFor(config, l.max_teams));
    await db.query('update leagues set roster_size = $2, starters = $3, playoff_teams = $4, regular_weeks = $5 where id = $1', [l.id, d.rosterSize, d.starters, d.playoffTeams, d.regularWeeks]);
  }
}

export async function setPaused(db: Db, by: Editor, seasonId: string, paused: unknown): Promise<Change> {
  const season = await openSeason(db, seasonId);
  if (typeof paused !== 'boolean') throw new HttpError(400, 'bad_setting');
  if (paused === !!season.paused_at) return { id: null };
  const now = season.test_now ?? by.now;
  await db.query('update seasons set paused_at = $2 where id = $1', [seasonId, paused ? now : null]);
  // A running draft gets back the time that was left on its clock.
  if (!paused) await db.query(`update drafts d set pick_deadline = d.pick_deadline + ($2::timestamptz - $3::timestamptz) from leagues l where l.id = d.league_id and l.season_id = $1 and d.status = 'live'`, [seasonId, now, season.paused_at]);
  return record(db, by, seasonId, 'season.pause', 'seasons', seasonId, { paused: !paused }, { paused });
}

// Divisions ---------------------------------------------------------------------

/** Replaces the whole layout: names, how many there are, and which teams are in each. `restoring` brings back deleted ones under their old IDs. */
export async function setDivisions(db: Db, by: Editor, seasonId: string, input: unknown, restoring = false): Promise<Change> {
  const season = await openSeason(db, seasonId);
  if (['playoffs', 'complete'].includes(season.phase)) throw new HttpError(409, 'divisions_final');
  if (!Array.isArray(input) || !input.length || !input.every(c => Array.isArray(c?.divisions) && c.divisions.length && c.divisions.every((d: any) => ids(d?.teamIds)))) throw new HttpError(400, 'bad_divisions');
  const next: Conference[] = input.map(c => ({ id: c.id ?? null, name: text(c.name, 40, 'bad_division_name'), divisions: c.divisions.map((d: any) => ({ id: d.id ?? null, name: text(d.name, 40, 'bad_division_name'), teamIds: d.teamIds })) }));
  // Standings are grouped by name, so no two can share one.
  for (const names of [next.map(c => c.name), next.flatMap(c => c.divisions.map(d => d.name))]) if (new Set(names.map(n => n.toLowerCase())).size !== names.length) throw new HttpError(400, 'division_name_taken');
  const teams = (await many(db, 'select id from cpu_teams where season_id = $1', [seasonId])).map(t => t.id), placed = next.flatMap(c => c.divisions.flatMap(d => d.teamIds));
  if (isManager(season) && !isDeepStrictEqual(next.flatMap(c => c.divisions.map(d => [d.id, ...[...d.teamIds].sort()].join())).sort(), (await divisionsOf(db, seasonId)).flatMap(c => c.divisions.map(d => [d.id, ...[...d.teamIds].sort()].join())).sort())) throw new HttpError(409, 'divisions_fixed');
  if (placed.length !== teams.length || new Set(placed).size !== teams.length || !placed.every(t => teams.includes(t))) throw new HttpError(400, 'teams_not_placed');
  const before = await divisionIssues(db, seasonId), old = await divisionsOf(db, seasonId), known = new Set(old.flatMap(c => [c.id, ...c.divisions.map(d => d.id)]));
  const save = async (table: 'conferences' | 'divisions', parent: string, parentId: string, row: { id?: string | null; name: string }): Promise<string> => {
    if (row.id && known.has(row.id)) { await db.query(`update ${table} set name = $2, ${parent} = $3 where id = $1`, [row.id, row.name, parentId]); return row.id; }
    if (row.id && !restoring) throw new HttpError(400, 'bad_divisions');
    return (await one(db, `insert into ${table} (id, ${parent}, name) values (coalesce($1::uuid, gen_random_uuid()), $2, $3) returning id`, [row.id ?? null, parentId, row.name])).id;
  };
  const kept: string[] = [];
  for (const c of next) {
    const conference = await save('conferences', 'season_id', seasonId, c);
    kept.push(conference);
    for (const d of c.divisions) {
      const division = await save('divisions', 'conference_id', conference, d);
      kept.push(division);
      await db.query('update cpu_teams set division_id = $2 where id = any($1)', [d.teamIds, division]);
    }
  }
  await db.query('delete from divisions where conference_id in (select id from conferences where season_id = $1) and not id = any($2)', [seasonId, kept]);
  await db.query('delete from conferences where season_id = $1 and not id = any($2)', [seasonId, kept]);
  refuseIssues(await divisionIssues(db, seasonId), before);
  await edit.fitPlayoffs(db, seasonId);
  return record(db, by, seasonId, 'season.divisions', 'seasons', seasonId, { conferences: old }, { conferences: await divisionsOf(db, seasonId) });
}
undoers['season.divisions'] = async (db, by, c, still) => {
  still({ conferences: await divisionsOf(db, c.entity_id) });
  return setDivisions(db, by, c.entity_id, c.before.conferences, true);
};

// Fighters and teams --------------------------------------------------------------

const look = (f: any) => ({ nickname: f.nickname, pictureUrl: f.picture_url });

export async function setFighterLook(db: Db, by: Editor, id: string, change: any): Promise<Change> {
  const f = await one(db, 'select * from fighters where id = $1', [id]);
  await openSeason(db, f.season_id);
  const old: any = look(f), next: any = { ...old };
  for (const k of Object.keys(old)) if (change[k] !== undefined) next[k] = typeof change[k] === 'string' ? change[k].trim() || null : change[k];
  if (next.nickname !== null && (typeof next.nickname !== 'string' || next.nickname.length > 40)) throw new HttpError(400, 'bad_nickname');
  if (next.pictureUrl !== null && !isPictureUrl(next.pictureUrl)) throw new HttpError(400, 'bad_picture');
  if (next.nickname && await maybe(db, `select 1 from fighters f join characters c on c.id = f.character_id where f.season_id = $1 and f.id <> $2 and lower($3) in (lower(c.name), lower(f.nickname))`, [f.season_id, id, next.nickname])) throw new HttpError(409, 'nickname_taken');
  await db.query('update fighters set nickname = $2, picture_url = $3 where id = $1', [id, next.nickname, next.pictureUrl]);
  await nameEntries(db, f.season_id);
  const changed = Object.keys(old).filter(k => old[k] !== next[k]);
  return record(db, by, f.season_id, 'fighter.look', 'fighters', id, edit.only(old, changed), edit.only(next, changed));
}
undoers['fighter.look'] = async (db, by, c, still) => {
  still(look(await one(db, 'select * from fighters where id = $1', [c.entity_id])));
  return setFighterLook(db, by, c.entity_id, c.before);
};

/** Sets how many matches a pair counts as having played together, which decides their chemistry. They go on counting from there. */
export async function setChemistry(db: Db, by: Editor, teamId: string, matches: unknown): Promise<Change> {
  const { season } = await edit.teamOf(db, teamId);
  refuseManager(season);
  const week = await editWeek(db, season.id);
  if (!whole(matches, [0, 100])) throw new HttpError(400, 'bad_chemistry_matches');
  const count = async () => (await teamChemistry(db, teamId, week, season.config))[0]!.setsTogether;
  const offset = (n: number) => db.query('update cpu_team_memberships set chemistry_offset = $2 where cpu_team_id = $1 and to_week is null', [teamId, n]);
  const current = await count();
  if (current === matches) return { id: null };
  await offset(0);
  await offset((matches as number) - await count());
  return record(db, by, season.id, 'team.chemistry', 'cpu_teams', teamId, { matches: current }, { matches });
}
undoers['team.chemistry'] = async (db, by, c, still) => {
  const { season } = await edit.teamOf(db, c.entity_id);
  still({ matches: (await teamChemistry(db, c.entity_id, await editWeek(db, season.id), season.config))[0]!.setsTogether });
  return setChemistry(db, by, c.entity_id, c.before.matches);
};

/** Which partner each home stage belongs to, by stage. null is neither. */
/** Whose home each stage is. One that belonged to a fighter who has left is nobody's. */
const partnersOf = async (db: Db, teamId: string): Promise<Record<string, string | null>> => Object.fromEntries((await many(db, `select p.stage_id, m.fighter_id source_fighter_id from home_stage_pool_entries p
  left join cpu_team_memberships m on m.fighter_id = p.source_fighter_id and m.cpu_team_id = p.cpu_team_id and m.to_week is null where p.cpu_team_id = $1 and p.to_week is null order by p.stage_id`, [teamId])).map(r => [r.stage_id, r.source_fighter_id]));

export async function setPartners(db: Db, by: Editor, teamId: string, input: unknown): Promise<Change> {
  const { season } = await edit.teamOf(db, teamId);
  const now = await partnersOf(db, teamId), change = Object.fromEntries(map(input, 'bad_partner').filter(([k, v]) => now[k] !== v));
  const pair = (await many(db, 'select fighter_id from cpu_team_memberships where cpu_team_id = $1 and to_week is null', [teamId])).map(m => m.fighter_id);
  for (const [stage, fighter] of Object.entries(change)) {
    if (!(stage in now) || (fighter !== null && !pair.includes(fighter))) throw new HttpError(400, 'bad_partner');
    await db.query('update home_stage_pool_entries set source_fighter_id = $3 where cpu_team_id = $1 and stage_id = $2 and to_week is null', [teamId, stage, fighter]);
  }
  return record(db, by, season.id, 'team.partners', 'cpu_teams', teamId, edit.only(now, Object.keys(change)), change);
}
undoers['team.partners'] = async (db, by, c, still) => { still(await partnersOf(db, c.entity_id)); return setPartners(db, by, c.entity_id, c.before); };

/** New levels for everyone. "balance" gives every team the same total, and "reroll" is fully random. */
export async function shuffleLevels(db: Db, by: Editor, seasonId: string, input: any, rand: () => number = rng(randomInt(2 ** 31))): Promise<Change> {
  const season = await openSeason(db, seasonId), game = await one(db, 'select level_min, level_max from games where id = $1', [season.game_id]);
  const lo = input.from ?? season.config.levelRange[0], hi = input.to ?? season.config.levelRange[1];
  if (!whole(lo, [game.level_min, game.level_max]) || !whole(hi, [game.level_min, game.level_max]) || lo > hi) throw new HttpError(400, 'bad_level');
  if (!['reroll', 'balance'].includes(input.how)) throw new HttpError(400, 'bad_setting');
  const pairs = await many(db, `select t.id, json_agg(m.fighter_id order by m.fighter_id) team from cpu_teams t join cpu_team_memberships m on m.cpu_team_id = t.id and m.to_week is null where t.season_id = $1 group by t.id order by t.id`, [seasonId]);
  const roll = () => lo + Math.floor(rand() * (hi - lo + 1)), levels: Record<string, number> = {};
  for (const { team } of pairs) {
    for (let i = 0; i < team.length; i += 2) {
      const a = roll(), alone = i + 1 === team.length;
      // Two at a time add up to the same everywhere. In a team of three or five, the last one is in the middle.
      levels[team[i]] = alone && input.how === 'balance' ? Math.floor((lo + hi) / 2) : a;
      if (!alone) levels[team[i + 1]] = input.how === 'balance' ? lo + hi - a : roll();
    }
  }
  return setLevels(db, by, seasonId, levels);
}

const levelsOf = async (db: Db, seasonId: string): Promise<Record<string, number>> => Object.fromEntries((await many(db, 'select id, level from fighters where season_id = $1 order by id', [seasonId])).map(f => [f.id, f.level]));

export async function setLevels(db: Db, by: Editor, seasonId: string, input: unknown): Promise<Change> {
  const season = await openSeason(db, seasonId), old = await levelsOf(db, seasonId);
  await editWeek(db, seasonId);
  const game = await one(db, 'select level_min, level_max from games where id = $1', [season.game_id]);
  const next = Object.fromEntries(map(input, 'bad_level').filter(([id, level]) => {
    if (!(id in old) || !whole(level, [game.level_min, game.level_max])) throw new HttpError(400, 'bad_level');
    return old[id] !== level;
  }));
  for (const [id, level] of Object.entries(next)) await db.query('update fighters set level = $2 where id = $1', [id, level]);
  return record(db, by, seasonId, 'season.levels', 'seasons', seasonId, edit.only(old, Object.keys(next)), next);
}
undoers['season.levels'] = async (db, by, c, still) => { still(await levelsOf(db, c.entity_id)); return setLevels(db, by, c.entity_id, c.before); };

const ownersOf = async (db: Db, season: any): Promise<Record<string, string | null>> => Object.fromEntries((await many(db, `select i.id, i.kind, i.slug, o.cpu_team_id from items i left join item_ownerships o on o.item_id = i.id and o.season_id = $1 and o.to_week is null
  where i.game_id = $2 and i.internal_id is not null order by i.id`, [season.id, season.game_id])).filter(r => canHold(season.config, r as any)).map(r => [r.id, r.cpu_team_id]));

/** Which team has each item, Pokémon and Assist Trophy, by its ID. null is nobody. */
export async function setOwners(db: Db, by: Editor, seasonId: string, input: unknown): Promise<Change> {
  const season = await openSeason(db, seasonId);
  refuseManager(season);
  const old = await ownersOf(db, season), week = await editWeek(db, seasonId);
  const teams = new Set((await many(db, 'select id from cpu_teams where season_id = $1', [seasonId])).map(t => t.id));
  const next = Object.fromEntries(map(input, 'bad_items').filter(([item, team]) => {
    if (!(item in old) || (team !== null && !teams.has(team))) throw new HttpError(400, 'bad_items');
    return old[item] !== team;
  }));
  await edit.moveItems(db, seasonId, Object.entries(next).map(([item, to]) => ({ item, from: old[item]!, to })), week);
  await edit.checkHolders(db, seasonId);
  return record(db, by, seasonId, 'season.items', 'seasons', seasonId, edit.only(old, Object.keys(next)), next);
}
undoers['season.items'] = async (db, by, c, still) => {
  still(await ownersOf(db, await one(db, 'select * from seasons where id = $1', [c.entity_id])));
  return setOwners(db, by, c.entity_id, c.before);
};

const orderOf = async (db: Db, teamId: string): Promise<string[]> => (await many(db, 'select fighter_id from cpu_team_memberships where cpu_team_id = $1 and to_week is null order by position nulls last, from_week, fighter_id', [teamId])).map(m => m.fighter_id);

/** A team's order decides who plays which game when more than two take turns. Matches that have locked keep theirs. */
async function setOrder(db: Db, by: Editor, teamId: string, fighterIds: string[]): Promise<Change> {
  const { season } = await edit.teamOf(db, teamId), old = await orderOf(db, teamId);
  if (isDeepStrictEqual(old, fighterIds)) return { id: null };
  if (!isDeepStrictEqual([...old].sort(), [...fighterIds].sort())) throw new HttpError(400, 'bad_fighter');
  for (const [i, f] of fighterIds.entries()) await db.query('update cpu_team_memberships set position = $3 where cpu_team_id = $1 and fighter_id = $2 and to_week is null', [teamId, f, i + 1]);
  return record(db, by, season.id, 'team.order', 'cpu_teams', teamId, { fighterIds: old }, { fighterIds });
}
undoers['team.order'] = async (db, by, c, still) => { still({ fighterIds: await orderOf(db, c.entity_id) }); return setOrder(db, by, c.entity_id, c.before.fighterIds); };

/** The fighters of each team, in the team's order. Every team has the same number. Every fighter moves by swapping, so nobody is left without a team. */
async function setPairs(db: Db, by: Editor, seasonId: string, input: unknown) {
  const pairs = map(input, 'bad_fighter'), wanted = pairs.flatMap(([, p]) => p);
  const { size } = await one(db, `select coalesce(max(n), 2)::int size from (select count(*) n from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id
    where t.season_id = $1 and m.to_week is null group by t.id) x`, [seasonId]);
  if (pairs.some(([, p]) => !ids(p) || p.length !== size) || new Set(wanted).size !== wanted.length) throw new HttpError(400, 'fighter_used_twice');
  const on = async (team: string): Promise<string[]> => (await many(db, 'select m.fighter_id from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where m.cpu_team_id = $1 and t.season_id = $2 and m.to_week is null', [team, seasonId])).map(m => m.fighter_id);
  for (const [team, pair] of pairs) {
    for (const f of pair) {
      const now = await on(team);
      if (now.length !== size) throw new HttpError(400, 'bad_teams');
      if (!now.includes(f)) await edit.swapTeams(db, by, f, now.find(x => !pair.includes(x)));
    }
  }
  // A later swap took a fighter that a team in the list wanted to keep.
  for (const [team, pair] of pairs) if (!isDeepStrictEqual((await on(team)).sort(), [...pair].sort())) throw new HttpError(400, 'fighter_used_twice');
  if (size > 2) for (const [team, pair] of pairs) await setOrder(db, by, team, pair as string[]);
}

/** Saves changes to many teams at once, all or none. */
export async function editTeams(db: Db, by: Editor, seasonId: string, input: any) {
  const season = await openSeason(db, seasonId);
  if (input.pairs || input.stages || input.owners || input.chemistry) refuseManager(season);
  for (const part of ['teams', 'chemistry', 'stages']) {
    for (const [id] of map(input[part] ?? {}, 'bad_teams')) if ((await one(db, 'select season_id from cpu_teams where id = $1', [id])).season_id !== seasonId) throw new HttpError(400, 'bad_teams');
  }
  const edits = map(input.teams ?? {}, 'bad_teams'), was = JSON.stringify(await divisionsOf(db, seasonId)), before = await divisionIssues(db, seasonId);
  for (const [id, change] of edits) await edit.editTeam(db, by, id, change, true);
  if (edits.some(([, change]) => change?.divisionId !== undefined) && JSON.stringify(await divisionsOf(db, seasonId)) !== was) { refuseIssues(await divisionIssues(db, seasonId), before); await edit.fitPlayoffs(db, seasonId); }
  if (await maybe(db, 'select 1 from cpu_teams a join cpu_teams b on b.season_id = a.season_id and b.id > a.id and (lower(a.name) = lower(b.name) or lower(a.short_name) = lower(b.short_name)) where a.season_id = $1', [seasonId])) throw new HttpError(409, 'team_name_taken');
  if (input.pairs) await setPairs(db, by, seasonId, input.pairs);
  if (input.levels) await setLevels(db, by, seasonId, input.levels);
  for (const [id, n] of map(input.chemistry ?? {}, 'bad_chemistry_matches')) await setChemistry(db, by, id, n);
  for (const [id, stages] of map(input.stages ?? {}, 'bad_stages')) await edit.setStages(db, by, id, stages);
  if (input.owners) await setOwners(db, by, seasonId, input.owners);
  return { ok: true };
}

// The calendar ----------------------------------------------------------------------

const shift = (date: string, days: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

/** The date a season stores as its start: the day of its first match, never before the date asked for. */
function seasonStart(asked: unknown, teams: number, c: Calendar) {
  const first = firstMatchDate(asked, c, teams * c.matchesPerWeek / 2);
  if (!first) throw new HttpError(400, 'bad_date');
  return first;
}
/** The Monday a season's first week begins, in New York. */
const opens = async (db: Db, startsOn: string): Promise<Date> => (await one(db, `select (date_trunc('week', $1::date)::timestamp at time zone 'America/New_York') at`, [startsOn])).at;

interface Calendar { startsOn: string; regularWeeks: number; matchDays: number[]; slotTimesEt: string[]; matchesPerWeek: number }
export const calendarOf = (s: any): Calendar => ({
  startsOn: typeof s.starts_on === 'string' ? s.starts_on.slice(0, 10) : new Date(s.starts_on).toISOString().slice(0, 10), regularWeeks: s.regular_weeks,
  matchDays: s.config.matchDays ?? DEFAULT_CONFIG.matchDays, slotTimesEt: s.config.slotTimesEt, matchesPerWeek: s.config.matchesPerWeek ?? DEFAULT_CONFIG.matchesPerWeek,
});

function checkCalendar(c: Calendar, old?: Calendar): Calendar {
  refuseIssues(timesIssues(c), old && timesIssues(old));
  return { ...c, matchDays: [...c.matchDays].sort((a, b) => a - b), slotTimesEt: [...c.slotTimesEt].sort() };
}

function scheduleFor(teams: number, c: Calendar, grid: Grid | null = null) {
  if (grid) return managerSchedule(grid, c, rng(randomInt(2 ** 31)));
  const games = makeSchedule(teams, c.regularWeeks, c.matchesPerWeek, c.matchDays, c.slotTimesEt, rng(randomInt(2 ** 31)), gapsFor(teams));
  if (!games) throw new HttpError(400, 'schedule_does_not_fit', `${teams * c.matchesPerWeek / 2} matches a week`);
  return games.map(g => datedGame(c.startsOn, g, c.slotTimesEt));
}

/** Ultimate's 32 teams use ring offsets 1 to 12, as approved (docs/season-options.md). Other sizes take any offset. */
const gapsFor = (teams: number) => (teams === 32 ? Array.from({ length: 12 }, (_, i) => i + 1) : undefined);

/** Takes matches that haven't been played off the schedule for good. Predictions on them are paid back. */
async function dropSets(db: Db, sets: string[]) {
  for (const id of sets) await refundPredictions(db, id);
  await db.query('delete from vote_eligibility where window_id in (select id from vote_windows where set_id = any($1))', [sets]);
  await db.query('delete from vote_options where question_id in (select q.id from vote_questions q join vote_windows w on w.id = q.window_id where w.set_id = any($1))', [sets]);
  await db.query('delete from vote_questions where window_id in (select id from vote_windows where set_id = any($1))', [sets]);
  for (const table of ['vote_windows', 'runner_jobs', 'set_locked_settings']) await db.query(`delete from ${table} where set_id = any($1)`, [sets]);
  await db.query('delete from sets where id = any($1)', [sets]);
}

/** Leagues that have drafted keep their matchups. A longer season adds some, and a shorter one moves their playoffs up. */
async function refitLeagues(db: Db, seasonId: string, weeks: number, playing: number) {
  for (const l of await many(db, `select * from leagues where season_id = $1 and status not in ('forming','cancelled')`, [seasonId])) {
    const last = weeks - fantasyPlayoffWeeks(l.playoff_teams);
    if (['playoffs', 'complete'].includes(l.status)) throw new HttpError(409, 'fantasy_playoffs_started', l.name);
    if (last < Math.max(1, playing)) throw new HttpError(409, 'too_short_for_leagues', l.name);
    await db.query('update leagues set regular_weeks = $2 where id = $1', [l.id, last]);
    if (l.status !== 'active') continue; // its draft makes the matchups when it ends
    await db.query('delete from fantasy_matchups where league_id = $1 and week_number > $2', [l.id, last]);
    const teams = (await many(db, 'select id from fantasy_teams where league_id = $1 order by draft_slot', [l.id])).map(t => t.id);
    for (const [w, pairs] of roundRobin(teams, last).entries()) {
      if (w + 1 <= l.regular_weeks) continue;
      for (const [h, a] of pairs) await db.query(`insert into fantasy_matchups (league_id, week_number, kind, home_team_id, away_team_id) values ($1,$2,'regular',$3,$4)`, [l.id, w + 1, h, a]);
    }
  }
}

/** The first week a calendar change can touch once the season is on: one that hasn't begun, with no match voting or locked. */
export async function openWeek(db: Db, season: any, now: Date): Promise<number> {
  return (await one(db, `select coalesce(max(w.week_number) filter (where w.starts_at <= $2 or exists (select 1 from sets s where s.week_id = w.id and s.status not in ('scheduled','void'))), 0)::int + 1 week from season_weeks w where w.season_id = $1`,
    [season.id, season.test_now ?? now])).week;
}

/**
 * Changes the weeks that haven't begun. New days and times move their matches, which keep their teams, votes and predictions.
 * More or fewer weeks add or drop matches at the end. A different number of matches a week makes new ones.
 */
async function replan(db: Db, by: Editor, season: any, old: Calendar, next: Calendar) {
  const from = await openWeek(db, season, by.now), playing = from - 1;
  if (next.startsOn !== old.startsOn || ['playoffs', 'complete'].includes(season.phase)) throw new HttpError(409, 'season_has_started');
  if (playing > old.regularWeeks) throw new HttpError(409, 'season_has_started');
  if (next.regularWeeks < playing) throw new HttpError(409, 'weeks_already_played', `week ${playing}`);
  const teams = await teamOrder(db, season.id), grid = gridOf(season), at = new Map(teams.map((t, i) => [t, i]));
  const setsFrom = (week: number, only: string) => many(db, `select s.id, s.home_team_id, s.away_team_id, s.status, w.week_number week from sets s join season_weeks w on w.id = s.week_id
    where s.season_id = $1 and s.kind = 'regular' and w.week_number >= $2 ${only} order by s.scheduled_at, s.id`, [season.id, week]);
  const fresh = next.matchesPerWeek !== old.matchesPerWeek, waiting = `and s.status = 'scheduled'`;
  await dropSets(db, (await setsFrom(next.regularWeeks + 1, '')).map(s => s.id));
  if (fresh) await dropSets(db, (await setsFrom(from, waiting)).map(s => s.id));
  if (next.regularWeeks !== old.regularWeeks) {
    await db.query('delete from season_weeks where season_id = $1 and week_number > $2', [season.id, next.regularWeeks + season.playoff_rounds]);
    await insertWeeks(db, season.id, old.startsOn, next.regularWeeks, season.playoff_rounds);
    await db.query(`update season_weeks set phase = case when week_number <= $2 then 'regular' else 'playoffs' end where season_id = $1`, [season.id, next.regularWeeks]);
    await refitLeagues(db, season.id, next.regularWeeks, Math.min(playing, old.regularWeeks));
  }
  const moment = `($2::date + $3::time) at time zone 'America/New_York'`, rand = rng(randomInt(2 ** 31));
  if (!fresh && (!isDeepStrictEqual(old.matchDays, next.matchDays) || !isDeepStrictEqual(old.slotTimesEt, next.slotTimesEt))) {
    // A match in primetime stays in the slot an admin gave it.
    const left = await setsFrom(from, `${waiting} and not exists (select 1 from season_weeks p where p.headline_set = s.id and p.primetime_at = s.scheduled_at)`), nights = new Set<string>();
    for (const week of new Set(left.map(s => s.week as number))) {
      const sets = left.filter(s => s.week === week), placed = placeWeek(sets.map(s => [at.get(s.home_team_id)!, at.get(s.away_team_id)!]), week, next.matchDays, next.slotTimesEt, nights, rand);
      if (!placed) throw new HttpError(400, 'schedule_does_not_fit', `${sets.length} matches in week ${week}`);
      for (const g of placed) { const d = datedGame(next.startsOn, g, next.slotTimesEt); await db.query(`update sets set scheduled_at = ${moment} where id = $1`, [sets[g.from]!.id, d.date, d.time_et]); }
    }
  }
  const first = fresh ? from : Math.max(from, old.regularWeeks + 1), count = next.regularWeeks - first + 1;
  if (count > 0) {
    // Of many schedules, the one where the fewest teams meet more often than the others.
    const met = new Map<string, number>(), key = (a: string, b: string) => [a, b].sort().join();
    for (const s of await setsFrom(1, `and s.status <> 'void'`)) { const k = key(s.home_team_id, s.away_team_id); met.set(k, (met.get(k) ?? 0) + 1); }
    let games: ReturnType<typeof scheduleFor> = [], fewest = Infinity;
    for (let i = 0; i < 30; i++) {
      const tried = scheduleFor(teams.length, { ...next, regularWeeks: count }, grid), n = new Map(met);
      for (const g of tried) { const k = key(teams[g.home]!, teams[g.away]!); n.set(k, (n.get(k) ?? 0) + 1); }
      const repeats = [...n.values()].reduce((sum, x) => sum + x * x, 0);
      if (repeats < fewest) { fewest = repeats; games = tried; }
    }
    for (const g of games) {
      const week = g.week + first - 1, d = datedGame(next.startsOn, { week, day: g.day, slot: g.slot }, next.slotTimesEt);
      await db.query(`insert into sets (season_id, scheduled_at, week_id, kind, home_team_id, away_team_id, best_of, status)
        values ($1, ${moment}, (select id from season_weeks where season_id = $1 and week_number = $4), 'regular', $5, $6, $7, 'scheduled')`, [season.id, d.date, d.time_et, week, teams[g.home], teams[g.away], season.config.bestOfRegular]);
    }
  }
}

/**
 * Changes when a season is played. Once it has begun, only the weeks ahead change (see replan). Before that, moving only the start date keeps the schedule and moves it along.
 * Anything else makes a new schedule.
 */
export async function setCalendar(db: Db, by: Editor, seasonId: string, input: any): Promise<Change> {
  const season = await openSeason(db, seasonId), old = calendarOf(season);
  const next = checkCalendar({ ...old, ...edit.only(input, Object.keys(old).filter(k => input[k] !== undefined)) }, old), asked = next.startsOn;
  if (isDeepStrictEqual(old, next)) return { id: null };
  if (!mondayOf(asked)) throw new HttpError(400, 'bad_date');
  const { n } = await one(db, 'select count(*)::int n from cpu_teams where season_id = $1', [seasonId]);
  const begun = !['setup', 'drafting'].includes(season.phase) || !!await maybe(db, `select 1 from sets where season_id = $1 and status not in ('scheduled','void')`, [seasonId]);
  // Once it has begun its start can't change, and another day of the same week is no change.
  if (!begun) next.startsOn = seasonStart(asked, n, next); else if (mondayOf(asked) === mondayOf(old.startsOn)) next.startsOn = old.startsOn;
  const changed = Object.keys(old).filter(k => !isDeepStrictEqual((old as any)[k], (next as any)[k]));
  if (!changed.length) return { id: null };
  if (changed.some(k => k !== 'startsOn')) refuseIssues(fitIssues(season, n, next), fitIssues(season, n, old));
  const save = () => db.query('update seasons set starts_on = $2, regular_weeks = $3, config = config || $4::jsonb where id = $1',
    [seasonId, next.startsOn, next.regularWeeks, { matchDays: next.matchDays, slotTimesEt: next.slotTimesEt, matchesPerWeek: next.matchesPerWeek }]);
  if (begun) {
    await replan(db, by, season, old, next);
    await save();
    return record(db, by, seasonId, 'season.calendar', 'seasons', seasonId, edit.only(old, changed), edit.only(next, changed));
  }
  const start = await opens(db, next.startsOn);
  refuseIssues(startIssues(next.startsOn, season.test_now ?? by.now, asked));
  if (await maybe(db, `select 1 from leagues where season_id = $1 and status = 'forming' and draft_at >= $2`, [seasonId, start])) throw new HttpError(409, 'draft_after_start');
  await save();
  if (isDeepStrictEqual(changed, ['startsOn'])) {
    const days = Math.round((+new Date(mondayOf(next.startsOn)!) - +new Date(mondayOf(old.startsOn)!)) / 86_400_000);
    // In New York time, so 7 PM stays 7 PM when the clocks change.
    const move = (column: string) => `${column} = ((${column} at time zone 'America/New_York') + make_interval(days => $2)) at time zone 'America/New_York'`;
    await db.query(`update season_weeks set ${move('starts_at')}, ${move('ends_at')}, ${move('primetime_at')}, ${move('primetime_from')} where season_id = $1`, [seasonId, days]);
    await db.query(`update sets set ${move('scheduled_at')} where season_id = $1`, [seasonId, days]);
  } else {
    if (await maybe(db, 'select 1 from predictions p join sets s on s.id = p.set_id where s.season_id = $1', [seasonId])) throw new HttpError(409, 'season_has_picks');
    const teams = await teamOrder(db, seasonId), games = scheduleFor(teams.length, next, gridOf(season));
    await dropSets(db, (await many(db, 'select id from sets where season_id = $1', [seasonId])).map(s => s.id));
    await db.query('delete from season_weeks where season_id = $1', [seasonId]);
    await insertWeeks(db, seasonId, next.startsOn, next.regularWeeks, season.playoff_rounds);
    for (const g of games) {
      await db.query(`insert into sets (season_id, week_id, kind, home_team_id, away_team_id, best_of, scheduled_at, status)
        values ($1,(select id from season_weeks where season_id = $1 and week_number = $2),'regular',$3,$4,$5,($6::date + $7::time) at time zone 'America/New_York','scheduled')`,
        [seasonId, g.week, teams[g.home], teams[g.away], season.config.bestOfRegular, g.date, g.time_et]);
    }
    await refreshLeagues(db, seasonId);
    if (next.regularWeeks !== old.regularWeeks) await refitLeagues(db, seasonId, next.regularWeeks, 0);
    await db.query(`update leagues set regular_weeks = $2 - (case playoff_teams when 0 then 0 when 2 then 1 else 2 end) where season_id = $1 and status = 'forming' and custom_rules`, [seasonId, next.regularWeeks]);
  }
  return record(db, by, seasonId, 'season.calendar', 'seasons', seasonId, edit.only(old, changed), edit.only(next, changed));
}

export async function renameSeason(db: Db, by: Editor, seasonId: string, name: unknown): Promise<Change> {
  const season = await openSeason(db, seasonId), next = text(name, 40, 'bad_season_name');
  await db.query('update seasons set name = $2 where id = $1', [seasonId, next]);
  return record(db, by, seasonId, 'season.name', 'seasons', seasonId, { name: season.name }, { name: next });
}
undoers['season.name'] = async (db, by, c, still) => { still(await one(db, 'select name from seasons where id = $1', [c.entity_id])); return renameSeason(db, by, c.entity_id, c.before.name); };

// Presets and new seasons --------------------------------------------------------------

interface SavedTeam {
  name: string; shortName: string; color: string | null; logoUrl: string | null; conference: string; division: string;
  fighters: Array<{ slug: string; level: number; nickname: string | null; pictureUrl: string | null }>; stages: Array<{ slug: string; partner: string | null }>; items: string[];
  summons?: string[]; // Pokémon and Assist Trophies, in seasons where teams have their own
}
interface Saved { settings: SeasonConfig; teams: SavedTeam[] }

/** Everything an admin can set up, by name instead of ID, so it can be used in another season. */
async function snapshot(db: Db, seasonId: string): Promise<Saved> {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const teams = await many(db, `select t.name, t.short_name "shortName", t.colors->>'primary' color, t.logo_url "logoUrl", d.name division, c.name conference,
      (select json_agg(json_build_object('slug', ch.slug, 'level', f.level, 'nickname', f.nickname, 'pictureUrl', f.picture_url) order by m.position nulls last, m.from_week, m.fighter_id) from cpu_team_memberships m join fighters f on f.id = m.fighter_id join characters ch on ch.id = f.character_id where m.cpu_team_id = t.id and m.to_week is null) fighters,
      (select coalesce(json_agg(json_build_object('slug', s.slug, 'partner', ch.slug) order by s.slug), '[]') from home_stage_pool_entries p join stages s on s.id = p.stage_id left join fighters f on f.id = p.source_fighter_id left join characters ch on ch.id = f.character_id where p.cpu_team_id = t.id and p.to_week is null) stages,
      (select coalesce(json_agg(i.slug order by i.slug), '[]') from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = t.id and o.to_week is null and i.kind = 'item') items,
      (select coalesce(json_agg(i.slug order by i.slug), '[]') from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = t.id and o.to_week is null and i.kind <> 'item') summons
    from cpu_teams t join divisions d on d.id = t.division_id join conferences c on c.id = d.conference_id where t.season_id = $1 order by c.name, d.name, t.name`, [seasonId]);
  return { settings: { ...season.config, regularWeeks: season.regular_weeks }, teams };
}

/** Who gets what from a saved season. Its Poké Balls and the like are nobody's here if teams have their own Pokémon, so those teams get another item. */
async function savedOwners(db: Db, season: any, saved: SavedTeam[], id: (s: SavedTeam) => string, find: (m: Map<string, string>, slug: string) => string) {
  const items = new Map((await many(db, `select slug, id, kind from items where game_id = $1 and kind = 'item' and internal_id is not null`, [season.game_id])).map(i => [i.slug as string, i.id as string]));
  const owners: Record<string, string | null> = {}, ownable = await holdable(db, season.game_id, season.config, ['item']), open = new Set(ownable.map(i => i.slug));
  for (const i of ownable) owners[i.id] = null;
  for (const s of saved) for (const slug of s.items) { const item = find(items, slug); if (open.has(slug)) owners[item] = id(s); }
  const spare = ownable.filter(i => !owners[i.id] && !(season.config.alwaysItems ?? []).includes(i.slug));
  for (const s of saved) for (const slug of s.items) if (!open.has(slug) && spare.length) owners[spare.splice(randomInt(spare.length), 1)[0]!.id] = id(s);
  // Pokémon and Assist Trophies stay as dealt unless the saved ones all work here.
  for (const kind of kindsOn(season.config)) {
    const all = await holdable(db, season.game_id, season.config, [kind]), had = saved.map(s => (s.summons ?? []).filter(x => all.some(i => i.slug === x)));
    if (had.some(h => !h.length) || saved.some(s => (s.summons ?? []).some(x => x.startsWith(`${kind}-`) && !all.some(i => i.slug === x)))) continue;
    for (const i of all) owners[i.id] = null;
    for (const [n, s] of saved.entries()) for (const x of had[n]!) owners[all.find(i => i.slug === x)!.id] = id(s);
  }
  return owners;
}

/** Sets a season's teams up as saved, through the same checks and history as editing them by hand. */
async function applyTeams(db: Db, by: Editor, seasonId: string, saved: SavedTeam[]) {
  const season = await openSeason(db, seasonId), now = await many(db, 'select id, name from cpu_teams where season_id = $1 order by name', [seasonId]);
  if (saved.length !== now.length) throw new HttpError(409, 'preset_does_not_fit');
  // A team keeps its place if it's in both. The others take the names that are left.
  const left = now.filter(t => !saved.some(s => s.name === t.name));
  const teamId = new Map(saved.map(s => [s, (now.find(t => t.name === s.name) ?? left.shift()!).id as string])), id = (s: SavedTeam) => teamId.get(s)!;
  const bySlug = async (sql: string, of: string) => new Map<string, string>((await many(db, sql, [of])).map(r => [r.slug, r.id]));
  const fighters = await bySlug('select c.slug, f.id from fighters f join characters c on c.id = f.character_id where f.season_id = $1', seasonId);
  const stages = await bySlug('select slug, id from stages where game_id = $1', season.game_id);
  const find = (m: Map<string, string>, slug: string) => m.get(slug) ?? (() => { throw new HttpError(409, 'preset_does_not_fit', slug); })();
  const conferences: Conference[] = [...new Set(saved.map(s => s.conference))].map(c => ({ name: c, divisions: [...new Set(saved.filter(s => s.conference === c).map(s => s.division))].map(d => ({ name: d, teamIds: saved.filter(s => s.conference === c && s.division === d).map(id) })) }));
  const shape = (cs: Conference[]) => JSON.stringify(cs.map(c => [c.name, c.divisions.map(d => [d.name, [...d.teamIds].sort()].flat()).sort()].flat(2)).sort());
  if (shape(conferences) !== shape(await divisionsOf(db, seasonId))) await setDivisions(db, by, seasonId, conferences);
  await editTeams(db, by, seasonId, {
    teams: Object.fromEntries(saved.map(s => [id(s), { name: s.name, shortName: s.shortName, logoUrl: s.logoUrl, ...(s.color ? { color: s.color } : {}) }])),
    pairs: Object.fromEntries(saved.map(s => [id(s), s.fighters.map(f => find(fighters, f.slug))])),
    levels: Object.fromEntries(saved.flatMap(s => s.fighters.map(f => [find(fighters, f.slug), f.level]))),
    stages: Object.fromEntries(saved.map(s => [id(s), s.stages.map(x => find(stages, x.slug))])),
    owners: await savedOwners(db, season, saved, id, find),
  });
  for (const s of saved) {
    await setPartners(db, by, id(s), Object.fromEntries(s.stages.map(x => [find(stages, x.slug), x.partner && s.fighters.some(f => f.slug === x.partner) ? find(fighters, x.partner) : null])));
  }
  // Every fighter who changes nickname loses the old one first, so two can trade them.
  const looks = saved.flatMap(s => s.fighters).map(f => ({ id: find(fighters, f.slug), nickname: f.nickname ?? null, pictureUrl: f.pictureUrl ?? null }));
  const current = new Map((await many(db, 'select id, nickname from fighters where season_id = $1', [seasonId])).map(f => [f.id, f.nickname]));
  for (const f of looks) if (current.get(f.id) && current.get(f.id) !== f.nickname) await setFighterLook(db, by, f.id, { nickname: null });
  for (const { id: f, ...l } of looks) await setFighterLook(db, by, f, l);
  await nameEntries(db, seasonId);
}

const presets = (db: Db, gameId: string) => many(db, 'select id, name, created_at "createdAt" from presets where game_id = $1 order by name', [gameId]);

export async function savePreset(db: Db, by: Editor, seasonId: string, name: unknown) {
  const { game_id, mode } = await one(db, 'select game_id, mode from seasons where id = $1', [seasonId]);
  if (mode === 'manager') throw new HttpError(409, 'manager_teams'); // a preset is a season's teams, and here they are the owners'
  const s = await snapshot(db, seasonId);
  return one(db, `insert into presets (game_id, name, settings, teams, created_by) values ($1,$2,$3,$4,$5)
    on conflict (game_id, name) do update set settings = excluded.settings, teams = excluded.teams, created_by = excluded.created_by, created_at = now() returning id, name`, [game_id, text(name, 40, 'bad_preset_name'), s.settings, JSON.stringify(s.teams), by.id]);
}
export const deletePreset = (db: Db, id: string) => one(db, 'delete from presets where id = $1 returning id', [id]);

/** Loads a preset's settings, teams or both. The calendar stays, because changing it would replace the schedule. */
export async function loadPreset(db: Db, by: Editor, seasonId: string, presetId: unknown, parts: any) {
  const season = await openSeason(db, seasonId), p = await one(db, 'select * from presets where id = $1 and game_id = $2', [presetId, season.game_id]);
  if (parts.teams) refuseManager(season);
  if (!parts.settings && !parts.teams) throw new HttpError(400, 'nothing_to_change');
  // Which Pokémon and Assist Trophies there are can't change once a match has locked, so those rules then stay as they are.
  if (parts.settings && p.settings.summons && !await hasLocked(db, seasonId)) await setSummons(db, by, seasonId, p.settings.summons, true);
  if (parts.teams) await applyTeams(db, by, seasonId, p.teams);
  if (parts.settings) {
    await edit.setRules(db, by, seasonId, edit.rulesOf(p.settings));
    await setSettings(db, by, seasonId, allSettings(p.settings));
    const rs = await rulesetFor(db, p.settings, season.game_id);
    await setScoring(db, by, seasonId, { weights: rs.weights, setWinBonus: rs.set_win_bonus });
  }
  return { ok: true };
}

/** The usual number of teams and fighters a team. Melee's teams are pairs, and so are the original Smash 64's 12 fighters. Every other game's are trios. */
const usualSize = (gameId: string) => (['melee', 'ssb64'].includes(gameId) ? 2 : 3);

type Place = Pick<SavedTeam, 'name' | 'shortName' | 'color' | 'conference' | 'division'>;
/** Names, colors and divisions for any number of teams: two conferences from six teams on, with about four teams to a division. */
export function layoutFor(teams: number, names = teams === TEAMS.length ? TEAMS : ULTIMATE_TEAMS): Place[] {
  const conferences = teams < 6 ? ['A'] : ['A', 'B'], first = conferences.length === 1 ? teams : Math.ceil(teams / 2);
  return conferences.flatMap((letter, c) => {
    const size = c ? teams - first : first, start = c ? first : 0, divisions = Math.min(4, Math.max(1, Math.round((conferences.length === 1 ? teams : Math.floor(teams / 2)) / 4))); // as many in both
    return Array.from({ length: size }, (_, i): Place => {
      const n = start + i, big = size % divisions, each = Math.floor(size / divisions); // the first divisions take the teams left over
      const d = i < big * (each + 1) ? Math.floor(i / (each + 1)) : big + Math.floor((i - big * (each + 1)) / each);
      const own = names[n] ?? { name: `Team ${n + 1}`, shortName: `T${n + 1}`, color: ['#6479a3', '#a36464', '#64a37a', '#a38f64'][n % 4]! };
      return { ...own, conference: ULTIMATE_CONFERENCES[letter as 'A' | 'B'], division: ULTIMATE_DIVISIONS[`${letter}${d + 1}` as keyof typeof ULTIMATE_DIVISIONS] };
    });
  });
}

/** Whether a season's matches fit its week. */
const fitIssues = (season: any, teams: number, c: Calendar): Issue[] => { const grid = gridOf(season), own = timesIssues(c); return !grid ? calendarIssues(teams, c) : own.length ? own : managerCalendarIssues(grid, c); };

/** Settings that fit a season of another size: rosters the fighters go round for, and no more playoff places than there are teams. */
function fitSettings(config: SeasonConfig, layout: Place[], fighters: number): SeasonConfig {
  const conferences = [...new Set(layout.map(t => t.conference))].map(c => layout.filter(t => t.conference === c));
  const cut = cutFor(config), least = conferences.length === 1 ? 2 : 1; // the playoffs need two teams
  const divisions = Math.min(...conferences.map(c => new Set(c.map(t => t.division)).size)), change: Record<string, unknown> = {
    wildcardsPerConference: Math.max(least - divisions, Math.min(cut.wildcards, ...conferences.map(c => c.length - new Set(c.map(t => t.division)).size))),
    'playoffs.perConference': Math.max(least, Math.min(cut.perConference, ...conferences.map(c => c.length))), 'playoffs.teams': Math.min(cut.teams, layout.length),
  };
  for (let n = 2; n <= 12; n++) {
    const now = sizesFor(config, n), rosterSize = fitRoster(now.rosterSize, n, fighters);
    if (rosterSize === now.rosterSize) continue;
    change[`fantasy.sizes.${n}.rosterSize`] = rosterSize;
    change[`fantasy.sizes.${n}.starters`] = Math.min(rosterSize, Math.max(1, Math.round(rosterSize * now.starters / now.rosterSize)));
  }
  return { ...withSettings(config, change), fighterCount: fighters };
}

/** What a new season can be made of: every game's characters, stages and items, and how each season and preset is set up now. */
/** How many items the teams of a new season can own. The ones in every match, and what brings out teams' own Pokémon, are nobody's. */
const teamItems = async (db: Db, gameId: string, config: any) => {
  const summons = config.summons ?? (gameConfig(gameId) as { summons?: SummonRules }).summons;
  return (await holdable(db, gameId, { summons }, ['item'])).filter(i => !(config.alwaysItems ?? []).includes(i.slug)).length;
};

/** Real seasons that aren't over. One PC plays them all, so two that share a match time run late. */
const playingSeasons = async (db: Db): Promise<any[]> => (await many(db, `select id, name, to_char(starts_on, 'YYYY-MM-DD') "startsOn", regular_weeks "regularWeeks", config->'matchDays' "matchDays", config->'slotTimesEt' "slotTimesEt" from seasons
  where test_now is null and phase <> 'complete' order by starts_on`)).map(r => ({ ...r, matchDays: r.matchDays ?? DEFAULT_CONFIG.matchDays }));

export async function seasonShapes(db: Db) {
  const games = await many(db, `select g.id, (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name) order by c.name), '[]') from characters c where c.game_id = g.id and c.cpu_allowed) characters,
      (select count(*)::int from stages s where s.game_id = g.id) stages from games g where g.id = any($1)`, [GAMES.map(g => g.id)]);
  const seasons = await many(db, `select s.id, s.game_id "gameId", s.config, s.regular_weeks "regularWeeks", (select count(*)::int from cpu_teams t where t.season_id = s.id) teams, (select coalesce(json_agg(f.character_id), '[]') from fighters f where f.season_id = s.id) "characterIds" from seasons s where s.mode = 'fantasy'`);
  const saved = await many(db, `select p.id, p.game_id "gameId", p.settings config, (p.settings->>'regularWeeks')::int "regularWeeks", jsonb_array_length(p.teams) teams,
      (select coalesce(json_agg(c.id), '[]') from characters c where c.game_id = p.game_id and c.slug in (select f->>'slug' from jsonb_array_elements(p.teams) t, jsonb_array_elements(t->'fighters') f)) "characterIds" from presets p`);
  const items = new Map<string, number>();
  for (const g of games) items.set(g.id, await teamItems(db, g.id, gameConfig(g.id)));
  const shape = (r: any) => ({ gameId: r.gameId, regularWeeks: r.regularWeeks ?? 12, teams: r.teams, size: r.teams ? r.characterIds.length / r.teams : 0, characterIds: r.characterIds as string[], ...rulesFor(r.config, r.gameId) });
  /** What a copy brings along that limits its shape. */
  function rulesFor(config: any, gameId: string) {
    const c = { ...DEFAULT_CONFIG, ...config }, atOnce = fightersAtOnce(gameId);
    return { matchDays: c.matchDays!, slotTimesEt: c.slotTimesEt, matchesPerWeek: c.matchesPerWeek!, atOnce, manager: config.manager ? { ...config.manager, size: config.managerSize } : null, turns: { atOnce, bestOf: c.bestOfRegular, who: allSettings(c)['lineup.who'], playAll: allSettings(c)['lineup.playAll'] },
      rosters: Array.from({ length: 11 }, (_, i) => sizesFor(c, i + 2).rosterSize) };
  }
  return {
    presets: await many(db, 'select id, name from presets order by name'),
    playing: await playingSeasons(db),
    limits: { teams: entryLimits(2), singles: entryLimits(1), size: [2, TEAM_SIZES[1]], fighters: SEASON_LIMITS.fighters },
    games: Object.fromEntries(games.map(g => [g.id, { characters: g.characters, singles: SINGLES_GAMES.has(g.id), stages: g.stages, items: items.get(g.id)! }])),
    sources: Object.fromEntries([...seasons.map(r => [`season:${r.id}`, shape(r)]), ...saved.map(r => [`preset:${r.id}`, shape(r)]),
      ...games.map(g => [`none:${g.id}`, shape({ gameId: g.id, config: gameConfig(g.id), teams: Math.floor(g.characters.length / usualSize(g.id)), characterIds: g.characters.map((c: any) => c.id) })])]),
  };
}

/**
 * Makes a season from another season or a preset, or from scratch. An admin can choose the number of teams, how many fighters
 * each has and which characters are in. If more are chosen than there is room for, some sit out at random. It stays hidden from everyone else until an admin opens it.
 * A test season is ready at once and has its own clock.
 */
export async function newSeason(db: Db, by: Editor, input: any) {
  const name = text(input.name, 40, 'bad_season_name'), test = input.test === true;
  const source: Saved | null = input.fromSeason ? await snapshot(db, input.fromSeason) : input.fromPreset ? await one(db, 'select settings, teams from presets where id = $1', [input.fromPreset]) as unknown as Saved : null;
  // A copy is of the same game as what it copies. From scratch it is Melee unless another game is chosen.
  const gameId: string = input.fromSeason ? (await one(db, 'select game_id from seasons where id = $1', [input.fromSeason])).game_id
    : input.fromPreset ? (await one(db, 'select game_id from presets where id = $1', [input.fromPreset])).game_id : input.gameId ?? 'melee';
  // The original Smash 64 has no league season, only test seasons to rehearse a show with.
  if (!GAMES.some(g => g.id === gameId)) throw new HttpError(400, 'bad_game', 'this game has no season of its own');
  if (gameId === 'ssb64' && !test) throw new RuleError(400, 'bad_game', 'Smash 64 only has test seasons');
  const fresh = { ...DEFAULT_CONFIG, ...gameConfig(gameId) };
  const { regularWeeks: weeks, ...config } = (source?.settings ?? { ...fresh, regularWeeks: 12 }) as SeasonConfig;
  // Every new season has the teams' own Pokémon and Assist Trophies, in games that are ready, unless what it copies turned them off.
  config.summons ??= (gameConfig(gameId) as { summons?: SummonRules }).summons;
  // A test starts next week, so there is still time to draft.
  const first = input.startsOn ?? (test ? shift(mondayOf(by.now.toISOString().slice(0, 10))!, 7) : undefined);
  if (!mondayOf(first)) refuseIssues(startIssues(first, by.now));
  const rules = config as any;
  if (TOGETHER.has(gameId) || rules.lineup) rules.lineup = { ...rules.lineup, together: TOGETHER.has(gameId) };
  const calendar = checkCalendar({ ...calendarOf({ starts_on: first, regular_weeks: weeks ?? 12, config }), ...(input.regularWeeks !== undefined ? { regularWeeks: input.regularWeeks } : {}) });
  // Test seasons count from 1001, so real ones stay in order.
  const { number } = await one(db, 'select coalesce(max(number), $2)::int + 1 number from seasons where game_id = $1 and (number > 1000) = $3', [gameId, test ? 1000 : 0, test]);
  const manager = input.mode ? input.mode === 'manager' : !!rules.manager;
  if (input.mode !== undefined && !['fantasy', 'manager'].includes(input.mode)) throw new HttpError(400, 'bad_mode');
  if (manager) return newManager(db, by, input, { gameId, name, number, test, config: rules, calendar });
  if (rules.manager) throw new HttpError(409, 'manager_teams', 'a manager season has no teams a fantasy season could copy');
  const shaped = [input.teams, input.teamSize, input.characterIds].some(v => v !== undefined && v !== null);
  const all = await many(db, 'select id, slug from characters where game_id = $1 and cpu_allowed order by slug', [gameId]), had = source && new Set(source.teams.flatMap(t => t.fighters.map(f => f.slug)));
  if (input.characterIds && (!ids(input.characterIds) || !input.characterIds.every((c: string) => all.some(x => x.id === c)))) throw new HttpError(400, 'bad_character');
  const pool = all.filter(c => (input.characterIds ? input.characterIds.includes(c.id) : !had || shaped || had.has(c.slug)));
  const size: number = input.teamSize ?? source?.teams[0]?.fighters.length ?? usualSize(gameId);
  if (!whole(size, TEAM_SIZES)) refuseIssues([{ code: 'bad_team_size', text: `Teams have ${SEASON_LIMITS.size[0]} to ${SEASON_LIMITS.size[1]} fighters` }]);
  const teams: number = input.teams ?? (input.teamSize || input.characterIds ? Math.floor(pool.length / size) : source?.teams.length ?? Math.floor(pool.length / size));
  if (shaped) {
    const { stages } = await one(db, 'select count(*)::int stages from stages where game_id = $1', [gameId]);
    refuseIssues(shapeIssues({ size, teams, characters: pool.length, stages, items: await teamItems(db, gameId, config), days: calendar.matchDays.length, matchesPerWeek: calendar.matchesPerWeek, turns: edit.turnsOf(config, gameId), singlesReady: SINGLES_GAMES.has(gameId) }));
  } else if (teams * size !== pool.length) throw new HttpError(409, 'preset_does_not_fit');
  if (input.summons !== undefined) config.summons = readRules(gameId, teams, config.summons && readRules(gameId, teams, config.summons, {}, true), input.summons);
  const mix = rng(randomInt(2 ** 31)), fighters = pool.map(c => ({ id: c.id as string, slug: c.slug as string, at: mix() })).sort((a, b) => a.at - b.at).slice(0, teams * size);
  // A copy keeps its teams only if they are the same size and their fighters are all in.
  const same = !!source && source.teams.length === teams && size === source.teams[0]!.fighters.length && fighters.every(f => had!.has(f.slug));
  const layout: Place[] = source?.teams.length === teams ? source.teams : layoutFor(teams), plan = shaped ? fitTimes(teams, calendar) : calendar, settings: any = shaped || !source ? fitSettings(config as SeasonConfig, layout, teams * size) : { ...config, fighterCount: teams * size };
  if (size === 1) settings.singles = true; else delete settings.singles;
  plan.startsOn = seasonStart(first, teams, plan);
  refuseIssues(startIssues(plan.startsOn, by.now, first));
  // Divisions are keyed by a letter for the conference and a number for the division, as in the schedule files.
  const conferenceNames: Record<string, string> = {}, divisionNames: Record<string, string> = {}, divisions: Record<string, number[]> = {};
  for (const [i, c] of [...new Set(layout.map(t => t.conference))].entries()) {
    const letter = String.fromCharCode(65 + i);
    conferenceNames[letter] = c;
    for (const [j, d] of [...new Set(layout.filter(t => t.conference === c).map(t => t.division))].entries()) {
      divisionNames[`${letter}${j + 1}`] = d;
      divisions[`${letter}${j + 1}`] = layout.flatMap((t, n) => (t.conference === c && t.division === d ? [n] : []));
    }
  }
  const season = await createSeason(db, { gameId, number, name, startsOn: plan.startsOn, regularWeeks: plan.regularWeeks, scoringRulesetId: config.scoringRulesetId,
    config: { ...settings, matchDays: plan.matchDays, slotTimesEt: plan.slotTimesEt, matchesPerWeek: plan.matchesPerWeek } });
  await setupSeason(db, season.id, { divisions, sets: scheduleFor(teams, plan) }, layout.map(t => ({ name: t.name, shortName: t.shortName, color: t.color ?? '#6479a3' })), { seed: randomInt(2 ** 31), conferenceNames, divisionNames, size, characterIds: fighters.map(f => f.id) });
  await edit.fitPlayoffs(db, season.id);
  if (same && input.keepTeams !== false) {
    await applyTeams(db, by, season.id, source!.teams);
  } else if (size === 1) await nameEntries(db, season.id, true);
  else await themeTeams(db, by, season.id);
  await db.query('delete from audit_log where season_id = $1', [season.id]); // setting it up isn't a change anyone made
  if (test) await db.query('update seasons set test_now = $2 where id = $1', [season.id, by.now]);
  else await db.query(`update seasons set phase = 'setup' where id = $1`, [season.id]);
  await record(db, by, season.id, 'season.create', 'seasons', season.id, {}, { name });
  return { id: season.id as string };
}

/** The rest of newSeason for a manager season: `owners` with `squads` teams each. Whoever isn't needed stays free. */
async function newManager(db: Db, by: Editor, input: any, s: { gameId: string; name: string; number: number; test: boolean; config: any; calendar: Calendar }) {
  // The match PC can't give fighters their spirits before branch spirits-ultimate is on main (docs/manager-mode.md, step M.8).
  if (!s.test && s.gameId === 'ultimate') throw new RuleError(409, 'manager_tests_only', 'Ultimate manager seasons are test seasons until traits work in league matches');
  const { gameId, config } = s, had = config.manager, size = input.teamSize ?? config.managerSize ?? usualSize(gameId);
  const all = await many(db, 'select id, slug from characters where game_id = $1 and cpu_allowed order by slug', [gameId]) as any[];
  if (input.characterIds && (!ids(input.characterIds) || !input.characterIds.every((c: string) => all.some(x => x.id === c)))) throw new HttpError(400, 'bad_character');
  const characters = all.filter(c => !input.characterIds || input.characterIds.includes(c.id)), owners = input.owners ?? had?.owners ?? 8, squads = input.squads ?? had?.squads ?? 4;
  const grid: Grid = { owners, squads }, teams = owners * squads;
  refuseIssues(managerIssues({ ...grid, size, characters: characters.length, atOnce: fightersAtOnce(gameId), singlesReady: SINGLES_GAMES.has(gameId) }));
  const asked = { ...s.calendar, ...(input.matchesPerWeek !== undefined ? { matchesPerWeek: input.matchesPerWeek } : {}) };
  refuseIssues(timesIssues(asked));
  if (input.matchesPerWeek !== undefined) refuseIssues(managerCalendarIssues(grid, asked).filter(i => i.code === 'bad_matches_per_week'));
  const plan = fitTimes(teams, asked, managerMostPerWeek(grid));
  refuseIssues(managerCalendarIssues(grid, plan));
  plan.startsOn = seasonStart(s.calendar.startsOn, teams, plan);
  refuseIssues(startIssues(plan.startsOn, by.now, s.calendar.startsOn));
  const commissioner = by.id ?? (await maybe(db, `select id from users where lower(handle) = lower($1) and status = 'active'`, [String(input.commissioner ?? '')]))?.id;
  if (!commissioner) throw new HttpError(400, 'unknown_user', 'name the commissioner');
  // Divisions are counted across conferences, and named by their place in their own.
  const divisions = Array.from({ length: divisionOf(grid, teams - 1) + 1 }, (_, d) => ({ c: conferenceOf(grid, d), d })), conferenceNames = Object.values(ULTIMATE_CONFERENCES);
  const divisionNames = divisions.map(({ c, d }) => ULTIMATE_DIVISIONS[`${'AB'[c]}${divisions.filter(x => x.c === c && x.d <= d).length}` as keyof typeof ULTIMATE_DIVISIONS]);
  const names = layoutFor(teams).map((t, n) => { const d = divisionOf(grid, n); return { ...t, division: divisionNames[d]!, conference: conferenceNames[conferenceOf(grid, d)]! }; });
  delete config.singles;
  if (size > 2) config.lineup = { ...config.lineup, together: true }; // nobody sits out
  const settings = withSettings({ ...fitSettings(config, names, characters.length), manager: grid, managerSize: size }, { 'fantasy.tradeDeadlineWeek': deadlineWeek(plan.regularWeeks) });
  const season = await createSeason(db, { gameId, number: s.number, name: s.name, startsOn: plan.startsOn, regularWeeks: plan.regularWeeks, scoringRulesetId: config.scoringRulesetId,
    config: { ...settings, matchDays: plan.matchDays, slotTimesEt: plan.slotTimesEt, matchesPerWeek: plan.matchesPerWeek } });
  await db.query(`update seasons set mode = 'manager', phase = $3, test_now = $2 where id = $1`, [season.id, s.test ? by.now : null, s.test ? 'drafting' : 'setup']);
  await setupManager(db, { ...season, mode: 'manager' }, { plan, characters, size, teams: names, commissioner, visibility: input.visibility ?? 'private', rand: rng(randomInt(2 ** 31)),
    divisionNames, conferenceNames });
  await edit.fitPlayoffs(db, season.id);
  await record(db, by, season.id, 'season.create', 'seasons', season.id, {}, { name: s.name });
  return { id: season.id as string };
}

/** Shows a new season to everyone, so leagues can form and draft. */
export async function openToAll(db: Db, by: Editor, seasonId: string): Promise<Change> {
  const season = await openSeason(db, seasonId);
  if (season.phase !== 'setup') return { id: null };
  if (!await maybe(db, 'select 1 from sets where season_id = $1', [seasonId])) throw new HttpError(409, 'season_not_ready');
  // Every match of a week that has passed would start at once, and no league could draft.
  refuseIssues(startIssues(calendarOf(season).startsOn, season.test_now ?? by.now));
  await db.query(`update seasons set phase = 'drafting' where id = $1`, [seasonId]);
  return record(db, by, seasonId, 'season.open', 'seasons', seasonId, { phase: 'setup' }, { phase: 'drafting' });
}

// People and the announcement -------------------------------------------------------------

const PEOPLE = 50;
/** One page of people, and whether there are more after it. */
export async function findUsers(db: Db, search: string, page = 1) {
  const from = Number.isInteger(page) && page > 1 && page < 10_000 ? (page - 1) * PEOPLE : 0;
  const found = await many(db, `select id, handle, display_name "displayName", status, is_admin "isAdmin", admin_parts "adminParts", is_owner "isOwner", muted, created_at "createdAt" from users where status <> 'deleted' and auth_subject not like 'test:%' and auth_subject not like 'cpu:%'
    and ($1 = '' or position(lower($1) in lower(handle)) > 0 or position(lower($1) in lower(display_name)) > 0) order by is_owner desc, is_admin desc, created_at desc, id limit ${PEOPLE + 1} offset $2`, [search.trim().slice(0, 40), from]);
  return { users: found.slice(0, PEOPLE), more: found.length > PEOPLE };
}

export async function editUser(db: Db, by: Editor, id: string, change: any): Promise<Change> {
  const u = await one(db, `select * from users where id = $1 for update`, [id]);
  const old: any = { handle: u.handle, displayName: u.display_name, status: u.status, isAdmin: u.is_admin, adminParts: u.admin_parts, isOwner: u.is_owner, muted: u.muted }, next: any = { ...old };
  for (const k of Object.keys(old)) if (change[k] !== undefined) next[k] = typeof change[k] === 'string' ? change[k].trim() : change[k];
  if (typeof next.handle !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(next.handle)) throw new HttpError(400, 'bad_handle');
  if (typeof next.displayName !== 'string' || !next.displayName || next.displayName.length > 40) throw new HttpError(400, 'bad_display_name');
  if (!['active', 'suspended'].includes(next.status) || typeof next.isAdmin !== 'boolean' || typeof next.isOwner !== 'boolean' || typeof next.muted !== 'boolean') throw new HttpError(400, 'bad_setting');
  if (next.isOwner && !old.isOwner) Object.assign(next, { isAdmin: true, adminParts: null }); // an owner can do everything
  if (!next.isAdmin) next.adminParts = null;
  if (next.adminParts !== null) {
    if (!ids(next.adminParts) || !next.adminParts.length || next.adminParts.some((x: string) => !(ADMIN_PARTS as readonly string[]).includes(x))) throw new HttpError(400, 'bad_setting');
    next.adminParts = next.adminParts.length === ADMIN_PARTS.length ? null : [...next.adminParts].sort();
  }
  // Scripts with the admin token have no account and can do everything.
  const me = by.id ? await one(db, 'select admin_parts, is_owner from users where id = $1', [by.id]) : { admin_parts: null, is_owner: true };
  if (old.isOwner && id !== by.id && by.id) throw new HttpError(409, 'owner_only');
  if (next.isOwner !== old.isOwner && (!me.is_owner || !next.isOwner || next.status !== 'active')) throw new HttpError(409, 'owner_only');
  if (me.admin_parts && id !== by.id && (old.isAdmin || next.isAdmin)) throw new HttpError(403, 'full_admin_only');
  if (id === by.id && (!next.isAdmin || next.status !== 'active' || !isDeepStrictEqual(old.adminParts, next.adminParts))) throw new HttpError(409, 'not_yourself');
  if (await maybe(db, 'select 1 from users where lower(handle) = lower($1) and id <> $2', [next.handle, id])) throw new HttpError(409, 'handle_taken');
  if (next.isOwner && !old.isOwner) await db.query('update users set is_owner = false where is_owner');
  await db.query('update users set handle = $2, display_name = $3, status = $4, is_admin = $5, muted = $6, admin_parts = $7, is_owner = $8 where id = $1', [id, next.handle, next.displayName, next.status, next.isAdmin, next.muted, next.adminParts, next.isOwner]);
  const changed = Object.keys(old).filter(k => !isDeepStrictEqual(old[k], next[k]));
  return record(db, by, null, 'user.edit', 'users', id, edit.only(old, changed), edit.only(next, changed));
}

export interface Announcement { text: string; from: string | null; until: string | null; link: string | null }
/** The announcement as an admin saved it, also before and after it shows. */
export const savedAnnouncement = async (db: Db): Promise<Announcement> => ({ text: '', from: null, until: null, link: null, ...(await maybe(db, `select value from site_settings where key = 'announcement'`))?.value });
/** The announcement to show now, or null. */
export async function announcement(db: Db, now: Date) {
  const a = await savedAnnouncement(db);
  return a.text && (!a.from || new Date(a.from) <= now) && (!a.until || new Date(a.until) > now) ? a : null;
}
export async function announce(db: Db, by: Editor, input: any): Promise<Change> {
  const from = input.from ? new Date(input.from) : null, until = input.until ? new Date(input.until) : null, link = typeof input.link === 'string' && input.link.trim() ? input.link.trim() : null, message = typeof input.text === 'string' ? input.text.trim() : '';
  if (message.length > 300) throw new HttpError(400, 'bad_announcement');
  if (until && !(+until > +by.now) || from && !Number.isFinite(+from) || from && until && from >= until) throw new HttpError(400, 'bad_time');
  // A page of this site, or a secure address elsewhere.
  if (link && (link.length > 500 || !/^(\/(?![\/\\])|https:\/\/)[^\s"'<>\\]*$/.test(link))) throw new HttpError(400, 'bad_link');
  const old = await savedAnnouncement(db), value = { text: message, from: from?.toISOString() ?? null, until: until?.toISOString() ?? null, link };
  await db.query(`insert into site_settings values ('announcement', $1) on conflict (key) do update set value = excluded.value`, [value]);
  return record(db, by, null, 'site.announcement', 'site_settings', null, old, value);
}

/** Changes to people and the site, which belong to no season. */
export const siteChanges = (db: Db) => many(db, `select a.id, a.action, a.before, a.after, a.at, u.handle "by", coalesce(t.handle, r.name) target from audit_log a left join users u on u.id = a.actor_id left join users t on t.id = a.entity_id and a.entity = 'users'
  left join runners r on r.id = a.entity_id and a.entity = 'runner'
  where a.season_id is null and a.action in ('user.edit','site.announcement','site.look','site.video','site.youtube','season.delete','pc.priority','pc.order','pc.rename','pc.remove','pc.pair') order by a.id desc limit 50`);

// What the admin pages show --------------------------------------------------------------------

export async function toolsView(db: Db, seasonId: string, now: Date) {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]), rs = await rulesetFor(db, season.config, season.game_id);
  const week = (await currentWeek(db, seasonId, season.test_now ?? now)).week_number, chemistry: Record<string, object> = {}, partners: Record<string, object> = {};
  const { open } = await one(db, 'select coalesce(min(week_number), $2)::int as open from season_weeks where season_id = $1 and finalized_at is null', [seasonId, week]);
  for (const t of await many(db, 'select id from cpu_teams where season_id = $1', [seasonId])) {
    const [a] = await teamChemistry(db, t.id, open, season.config);
    chemistry[t.id] = { matches: a?.setsTogether ?? 0, state: a?.state ?? 'neutral' };
    partners[t.id] = await partnersOf(db, t.id);
  }
  const values = allSettings(season.config);
  return {
    // Settings about teammates mean nothing when every fighter is alone.
    settings: Object.entries(SETTINGS).filter(([key]) => (isManager(season) ? key !== 'fantasy.pickSeconds' && !key.startsWith('fantasy.sizes.') && (season.game_id === 'ultimate' || !key.startsWith('spirits.')) : !key.startsWith('managerDraft.') && !key.startsWith('spirits.') && !key.startsWith('aiTalk.')) && (key !== 'lineup.together' || TOGETHER.has(season.game_id)) && (!isSingles(season.config) || !/^(chemistry|lineup)\.|^votes\.(blindSwap|trades)$|\.teamAttack$/.test(key))).flatMap(([key, s]) => { const shown = isManager(season) ? managerSetting(key, s) : s; return shown ? [{ key, ...shown, default: s.value, value: values[key] }] : []; }),
    playing: season.test_now ? [] : (await playingSeasons(db)).filter(s => s.id !== seasonId),
    calendar: calendarOf(season), openWeek: await openWeek(db, season, now), conferences: await divisionsOf(db, seasonId), levelRange: season.config.levelRange, chemistry, partners, summons: await summonsView(db, season),
    scoring: { weights: { ...V1_WEIGHTS, ...rs.weights }, setWinBonus: rs.set_win_bonus ?? V1_SET_WIN_BONUS }, presets: await presets(db, season.game_id),
  };
}
