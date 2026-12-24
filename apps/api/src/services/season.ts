// Season setup: create season and weeks, roll levels, form teams, assign pools and items, import the schedule.

import type { ChemistryParams } from '../domain/cpuLeague.js';
import type pg from 'pg';
import { HttpError, many, one, type Db } from '../db.js';
import { rng } from '../domain/odds.js';
import { measured } from '../domain/traitPoints.js';
import { deal, holdable, kindsOn, outOfPool, readRules, type SummonRules } from './summons.js';

export interface SeasonConfig {
  levelRange: [number, number];
  format: 'doubles';
  stocks: number;
  timerMinutes: number;
  teamAttack: boolean;
  bestOfRegular: number;
  bestOfPlayoff: number;
  itemFrequencyDefault: 'low' | 'medium' | 'high';
  baseHandicap: number;
  homeHandicap: number;
  chemistry: ChemistryParams;
  gameDayVote: { opensMinutesBefore: number; closesMinutesBefore: number };
  wildcardsPerConference: number;
  scoringRulesetId?: string;
  slotTimesEt: string[];
  matchDays?: number[]; // 0 is Monday
  matchesPerWeek?: number; // for each team
  alwaysItems?: string[]; // item slugs in every match, never owned by a team (Brawl's Smash Ball)
  summons?: SummonRules; // teams' own Pokémon and Assist Trophies (summons.ts). Without it, Poké Balls and Assist Trophies are team items
  [key: string]: unknown; // everything in settings.ts
}

export const DEFAULT_CONFIG: SeasonConfig = {
  levelRange: [5, 9], format: 'doubles', stocks: 4, timerMinutes: 8, teamAttack: true,
  bestOfRegular: 3, bestOfPlayoff: 5, itemFrequencyDefault: 'medium',
  baseHandicap: 5, // Melee's neutral step. Each step up deals about 15% more knockback and takes about 13% less
  homeHandicap: 0.1875, // extra steps for the team hosting the game. Estimated at 57% of games, and the target is 58%. See docs/balance-testing.md
  chemistry: { halfAtSets: 4, fullAtSets: 8, penaltySets: 4 },
  gameDayVote: { opensMinutesBefore: 15, closesMinutesBefore: 2 },
  wildcardsPerConference: 1, slotTimesEt: ['19:00', '19:30', '20:00'], matchDays: [2, 3, 4, 5, 6], matchesPerWeek: 2,
};

export async function createSeason(db: Db, input: {
  gameId: string; number: number; name: string; startsOn: string; regularWeeks?: number; playoffRounds?: number;
  config?: Partial<SeasonConfig>; scoringRulesetId?: string;
}) {
  const config: SeasonConfig = { ...DEFAULT_CONFIG, ...input.config, scoringRulesetId: input.scoringRulesetId };
  delete config.oldTraits; // a new season made like an old one has today's traits (migration 048)
  delete config.traitPoints; // and today's points, which it keeps
  if (input.gameId === 'ultimate' && config.manager) config.traitPoints = measured();
  const regularWeeks = input.regularWeeks ?? 12;
  const playoffRounds = input.playoffRounds ?? 3;
  const season = await one(db, `insert into seasons (game_id, number, name, phase, regular_weeks, playoff_rounds, starts_on, config)
    values ($1,$2,$3,'setup',$4,$5,$6,$7) returning *`,
    [input.gameId, input.number, input.name, regularWeeks, playoffRounds, input.startsOn, config]);
  await insertWeeks(db, season.id, input.startsOn, regularWeeks, playoffRounds);
  return season;
}

/** When a season begins: with its first week, or when the first match's votes open if that is sooner, as for a match at midnight. */
export async function seasonBegins(db: Db, season: any): Promise<Date> {
  return (await one(db, `select least(min(w.starts_at), (select min(s.scheduled_at) from sets s where s.season_id = $1 and s.kind <> 'exhibition' and s.status <> 'void') - make_interval(mins => $2)) at
    from season_weeks w where w.season_id = $1 and w.week_number = 1`, [season.id, season.config.gameDayVote.opensMinutesBefore])).at;
}

/** Weeks run Monday 00:00 to Sunday 23:59:59 America/New_York. `startsOn` is any date in the first week. The seasons admins make store the day of their first match. Weeks that exist are left alone. */
export async function insertWeeks(db: Db, seasonId: string, startsOn: string, regularWeeks: number, playoffRounds: number) {
  await db.query(`insert into season_weeks (season_id, week_number, phase, starts_at, ends_at)
    select $1, w, case when w <= $2 then 'regular' else 'playoffs' end,
      ((date_trunc('week', $3::date)::date + (w - 1) * 7)::timestamp) at time zone 'America/New_York',
      ((date_trunc('week', $3::date)::date + (w - 1) * 7 + 7)::timestamp) at time zone 'America/New_York' - interval '1 second'
    from generate_series(1, $4::int) w on conflict (season_id, week_number) do nothing`, [seasonId, regularWeeks, startsOn, regularWeeks + playoffRounds]);
}

export interface TeamSpec { name: string; shortName: string; color: string }
export interface ScheduleFile {
  divisions: Record<string, number[]>;
  sets: Array<{ week: number; day: number; slot: number; home: number; away: number; date: string; time_et: string }>;
}

/**
 * Full Melee-style setup from the solver's schedule file: conferences/divisions from the division keys
 * (first letter = conference), random fighter levels and pairs, home stages (as many for every team as go round, none shared),
 * two items per team with unassigned items on waivers, each team's own Pokémon and Assist Trophies if the season has them, then every
 * regular-season set.
 */
export async function setupSeason(db: Db, seasonId: string, schedule: ScheduleFile, teams: TeamSpec[], opts: {
  seed: number; conferenceNames?: Record<string, string>; divisionNames?: Record<string, string>;
  size?: number; characterIds?: string[]; // a season an admin shaped: how many fighters a team has, and who is in
}) {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const cfg: SeasonConfig = season.config;
  const rand = rng(opts.seed);
  const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

  const chars = (await many(db, 'select id, slug from characters where game_id = $1 and cpu_allowed order by slug', [season.game_id])).filter(c => !opts.characterIds || opts.characterIds.includes(c.id));
  const teamCount = Object.values(schedule.divisions).flat().length;
  // Teams are pairs (Melee: 26 fighters), or bigger and take turns (Smash Remix: 39 fighters in trios).
  const size = chars.length / teamCount;
  if (opts.size ? size !== opts.size : size !== 2 && size !== 3) throw new HttpError(400, 'roster_mismatch', `${chars.length} characters for ${teamCount} teams of ${opts.size ?? 'two or three'}`);
  if (teams.length !== teamCount) throw new HttpError(400, 'team_specs', `need ${teamCount} team specs`);

  const summons = cfg.summons && readRules(season.game_id, teamCount, cfg.summons, {}, true);
  const catalogItems = await many(db, `select id from items where game_id = $1 and kind = 'item' and slug <> all($2) order by slug`, [season.game_id, [...(cfg.alwaysItems ?? []), ...outOfPool({ summons })]]);
  // Two each. A season with many teams gives everyone fewer, so it stays fair.
  const itemsPerTeam = opts.size ? Math.min(2, Math.max(size === 1 ? 0 : 1, Math.floor(catalogItems.length / teamCount))) : 2; // fighters on their own can go without
  if (catalogItems.length < teamCount * itemsPerTeam) {
    throw new HttpError(400, 'too_few_items', `need ${teamCount * itemsPerTeam} distinct items`);
  }

  const [lo, hi] = cfg.levelRange;
  const fighters = [];
  for (const c of shuffle(chars)) {
    const level = lo + Math.floor(rand() * (hi - lo + 1));
    fighters.push({ ...await one(db, 'insert into fighters (season_id, character_id, level) values ($1,$2,$3) returning *', [seasonId, c.id, level]), slug: c.slug });
  }

  const confIds = new Map<string, string>();
  const divIds = new Map<string, string>();
  for (const key of Object.keys(schedule.divisions)) {
    const ck = key[0];
    if (!confIds.has(ck)) {
      const c = await one(db, 'insert into conferences (season_id, name) values ($1,$2) returning id', [seasonId, opts.conferenceNames?.[ck] ?? `Conference ${ck}`]);
      confIds.set(ck, c.id);
    }
    const d = await one(db, 'insert into divisions (conference_id, name) values ($1,$2) returning id', [confIds.get(ck), opts.divisionNames?.[key] ?? `Division ${key}`]);
    divIds.set(key, d.id);
  }
  const divOfIdx = new Map<number, string>();
  for (const [k, idxs] of Object.entries(schedule.divisions)) for (const i of idxs) divOfIdx.set(i, k);

  const stages = shuffle(await many(db, 'select id from stages where game_id = $1', [season.game_id]));
  const items = shuffle(catalogItems);
  // Themed teams get stages that suit them afterwards (teamThemes.ts).
  const perTeam = size === 1 ? 1 : Math.min(size, 3, Math.floor(stages.length / teamCount)); // fighters on their own share stages when there are too few
  if (!perTeam) throw new HttpError(400, 'too_few_stages', `need ${teamCount} stages`);

  const teamIds: string[] = [];
  for (let i = 0; i < teamCount; i++) {
    const spec = teams[i];
    const t = await one(db, `insert into cpu_teams (season_id, division_id, name, short_name, colors) values ($1,$2,$3,$4,$5) returning id`,
      [seasonId, divIds.get(divOfIdx.get(i)!), spec.name, spec.shortName, { primary: spec.color }]);
    teamIds.push(t.id);
    const pair = fighters.slice(size * i, size * (i + 1));
    for (const f of pair) {
      await db.query(`insert into cpu_team_memberships (cpu_team_id, fighter_id, from_week, joined_via) values ($1,$2,1,'initial')`, [t.id, f.id]);
    }
    for (let k = 0; k < perTeam; k++) {
      await db.query(`insert into home_stage_pool_entries (cpu_team_id, stage_id, source_fighter_id, from_week) values ($1,$2,$3,1)`, [t.id, stages[(perTeam * i + k) % stages.length].id, pair[k].id]);
    }
  }
  for (let k = 0; k < teamCount * itemsPerTeam; k++) {
    await db.query(`insert into item_ownerships (season_id, item_id, cpu_team_id, from_week) values ($1,$2,$3,1)`,
      [seasonId, items[k].id, teamIds[k % teamCount]]);
  }
  if (summons) {
    for (const kind of kindsOn({ summons })) {
      const all = shuffle((await holdable(db, season.game_id, { summons }, [kind])).map(i => i.id as string));
      for (const d of deal(all, teamIds, summons[kind]!.each!)) await db.query('insert into item_ownerships (season_id, item_id, cpu_team_id, from_week) values ($1,$2,$3,1)', [seasonId, d.item, d.team]);
    }
    await db.query('update seasons set config = config || $2::jsonb where id = $1', [seasonId, { summons }]);
  }

  const weeks = new Map((await many(db, 'select id, week_number from season_weeks where season_id = $1', [seasonId])).map(w => [w.week_number, w.id]));
  for (const s of schedule.sets) {
    await db.query(`insert into sets (season_id, week_id, kind, home_team_id, away_team_id, best_of, scheduled_at, status)
      values ($1,$2,'regular',$3,$4,$5, ($6::date + $7::time) at time zone 'America/New_York', 'scheduled')`,
      [seasonId, weeks.get(s.week), teamIds[s.home], teamIds[s.away], cfg.bestOfRegular, s.date, s.time_et]);
  }
  await db.query(`update seasons set phase = 'drafting' where id = $1`, [seasonId]);
  return { fighters: fighters.length, teams: teamIds.length, sets: schedule.sets.length };
}

/** How many fighters a season has. */
export const fightersIn = async (db: Db, seasonId: string): Promise<number> => (await one(db, 'select count(*)::int n from fighters where season_id = $1', [seasonId])).n;

export async function currentWeek(db: Db, seasonId: string, now: Date) {
  const w = await many(db, `select week_number, phase, starts_at, ends_at from season_weeks where season_id = $1 order by week_number`, [seasonId]);
  return w.find(x => now >= x.starts_at && now <= x.ends_at) ?? (now < w[0].starts_at ? w[0] : w[w.length - 1]);
}

export type { pg };
