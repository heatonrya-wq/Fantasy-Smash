// Makes a manager season (docs/manager-mode.md): seats for the owners, their teams and divisions, every fighter's home stage, and the
// schedule. Fighters are on no team yet: the draft gives them to owners, and a week's plan puts them on teams.

import { HttpError, many, maybe, one, type Db } from '../db.js';
import { conferenceOf, deadlineWeek, divisionOf, managerPairs, type Grid } from '../domain/managerRules.js';
import { standings } from '../domain/cpuLeague.js';
import { datedGame, placeWeek } from '../domain/schedule.js';
import { HOME_STAGES, THEMES } from '../seed/themes.js';
import { cleanName, inviteCode } from './fantasy.js';
import { clinches, computeStandings, seasonResults } from './matches.js';

export const isManager = (season: { mode?: string }) => season.mode === 'manager';
export const gridOf = (season: any): Grid | null => (isManager(season) ? season.config.manager : null);

/** A season's teams in the order its schedule counts them. */
export const teamOrder = async (db: Db, seasonId: string): Promise<string[]> =>
  (await many(db, 'select id from cpu_teams where season_id = $1 order by squad nulls first, seat, name', [seasonId])).map(t => t.id);

interface Plan { startsOn: string; regularWeeks: number; matchDays: number[]; slotTimesEt: string[]; matchesPerWeek: number }
export function managerSchedule(grid: Grid, c: Plan, rand: () => number) {
  const played = new Set<string>();
  return managerPairs(grid, c.regularWeeks, c.matchesPerWeek, rand).flatMap((pairs, w) => {
    const placed = placeWeek(pairs, w + 1, c.matchDays, c.slotTimesEt, played, rand);
    if (!placed) throw new HttpError(400, 'schedule_does_not_fit', `${pairs.length} matches a week`);
    return placed.map(g => datedGame(c.startsOn, g, c.slotTimesEt));
  });
}

/** Every fighter's home: the stage picked to suit them (seed/themes.ts), or else one nobody has. Stages are shared only when there are too few. */
export function homeStages(gameId: string, fighters: Array<{ id: string; slug: string }>, stages: Array<{ id: string; slug: string }>, rand: () => number): Map<string, string> {
  const shuffled = stages.map(s => ({ s, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.s), used = new Map(stages.map(s => [s.id, 0])), homes = new Map<string, string>();
  const give = (fighter: string, stage: string) => { homes.set(fighter, stage); used.set(stage, used.get(stage)! + 1); };
  for (const t of THEMES[gameId]?.[0] ?? []) {
    for (const [i, slug] of (HOME_STAGES[gameId]?.[t.shortName] ?? '').split(' ').entries()) {
      const f = fighters.find(x => x.slug === t.fighters[i]), s = stages.find(x => x.slug === slug);
      if (f && s && !used.get(s.id)) give(f.id, s.id);
    }
  }
  for (const f of fighters) if (!homes.has(f.id)) give(f.id, shuffled.reduce((a, b) => (used.get(b.id)! < used.get(a.id)! ? b : a)).id);
  return homes;
}

/** Fills a new manager season. `commissioner` runs its league and doesn't need a seat. */
export async function setupManager(db: Db, season: any, input: {
  plan: Plan; characters: Array<{ id: string; slug: string }>; size: number; teams: Array<{ name: string; shortName: string; color?: string | null }>;
  divisionNames: string[]; conferenceNames: string[]; commissioner: string; visibility: string; rand: () => number;
}) {
  const grid = season.config.manager as Grid, { rand } = input, [lo, hi] = season.config.levelRange, stages = await many(db, 'select id, slug from stages where game_id = $1 and internal_id is not null order by slug', [season.game_id]) as any[];
  if (!stages.length) throw new HttpError(400, 'too_few_stages');
  const homes = homeStages(season.game_id, input.characters, stages, rand);
  for (const c of input.characters) await db.query('insert into fighters (season_id, character_id, level, home_stage_id) values ($1,$2,$3,$4)', [season.id, c.id, lo + Math.floor(rand() * (hi - lo + 1)), homes.get(c.id)]);
  const count = grid.owners * grid.squads, divisions: string[] = [], conferences: string[] = [], teams: string[] = [];
  for (let t = 0; t < count; t++) {
    const d = divisionOf(grid, t), c = conferenceOf(grid, d);
    conferences[c] ??= (await one(db, 'insert into conferences (season_id, name) values ($1,$2) returning id', [season.id, input.conferenceNames[c]])).id;
    divisions[d] ??= (await one(db, 'insert into divisions (conference_id, name) values ($1,$2) returning id', [conferences[c], input.divisionNames[d]])).id;
    const spec = input.teams[t]!;
    teams.push((await one(db, 'insert into cpu_teams (season_id, division_id, name, short_name, colors, seat, squad) values ($1,$2,$3,$4,$5,$6,$7) returning id',
      [season.id, divisions[d], spec.name, spec.shortName, { primary: spec.color ?? '#6479a3' }, t % grid.owners + 1, Math.floor(t / grid.owners) + 1])).id);
  }
  for (const g of managerSchedule(grid, input.plan, rand)) {
    await db.query(`insert into sets (season_id, week_id, kind, home_team_id, away_team_id, best_of, scheduled_at, status)
      values ($1,(select id from season_weeks where season_id = $1 and week_number = $2),'regular',$3,$4,$5,($6::date + $7::time) at time zone 'America/New_York','scheduled')`,
      [season.id, g.week, teams[g.home], teams[g.away], season.config.bestOfRegular, g.date, g.time_et]);
  }
  const roster = grid.squads * input.size;
  await db.query(`insert into leagues (season_id, name, visibility, invite_code, max_teams, roster_size, starters, draft_type, trade_deadline_week, trade_veto, playoff_teams, regular_weeks, commissioner_id, status, custom_rules, manager)
    values ($1,$2,$3,$4,$5,$6,$6,'snake',$7,false,0,$8,$9,'forming',true,true)`,
    [season.id, cleanName(season.name, 'bad_name'), input.visibility, inviteCode(), grid.owners, roster, deadlineWeek(season.regular_weeks), season.regular_weeks, input.commissioner]);
}

/** Two teams of one owner never meet in the regular season. In the playoffs they can. */
export async function refuseSameOwner(db: Db, season: any, setId: string | null, home: string, away: string) {
  if (isManager(season) && !await maybe(db, `select 1 from sets where id = $1 and kind = 'playoff'`, [setId]) && await maybe(db, 'select 1 from cpu_teams a join cpu_teams b on b.seat = a.seat where a.id = $1 and b.id = $2', [home, away])) throw new HttpError(409, 'same_owner');
}
/** What a team is made of is its owner's to decide. */
export const refuseManager = (season: any) => { if (isManager(season)) throw new HttpError(409, 'owners_decide'); };

/** Owners with no team that can still win the title: each lost in the playoffs, missed them, or can't reach them any more. They don't trade or claim. */
export async function ownersOut(db: Db, seasonId: string): Promise<Set<string>> {
  const season = await one(db, 'select regular_weeks, phase from seasons where id = $1', [seasonId]), out = new Set<string>();
  if (!['regular', 'playoffs', 'complete'].includes(season.phase)) return out;
  const inside = await many(db, `select b.cpu_team_id id, exists (select 1 from sets s where s.season_id = $1 and s.kind = 'playoff' and s.status = 'complete' and b.cpu_team_id in (s.home_team_id, s.away_team_id) and s.winner_team_id <> b.cpu_team_id) lost
    from playoff_bracket_slots b where b.season_id = $1 and b.round = 0`, [seasonId]);
  const early = inside.length ? null : (await clinches(db, seasonId, await computeStandings(db, seasonId, season.regular_weeks), season.regular_weeks)).clinch, still = new Set(inside.filter(t => !t.lost).map(t => t.id));
  for (const o of await many(db, `select t.id, array(select c.id from cpu_teams c where c.season_id = l.season_id and c.seat = t.seat) teams from fantasy_teams t join leagues l on l.id = t.league_id where l.season_id = $1 and l.manager`, [seasonId])) {
    if (o.teams.every((t: string) => (early ? early.get(t) === 'eliminated' : !still.has(t)))) out.add(o.id);
  }
  return out;
}

export interface OwnerRow { id: string; name: string; computer: boolean; seat: number; wins: number; losses: number; points: number; gamesWon: number; gamesLost: number; teams: string[] }
/** The owners of a season with the record of all their teams, best first: every match win counts, then fantasy points (R), then games. */
export async function ownerRecords(db: Db, seasonId: string, throughWeek: number): Promise<OwnerRow[]> {
  const { teams, results } = await seasonResults(db, seasonId, throughWeek), table = standings(teams as any, results as any);
  const owners = await many(db, `select t.id, t.name, t.computer, t.seat, array(select c.id from cpu_teams c where c.season_id = l.season_id and c.seat = t.seat order by c.squad) teams
    from fantasy_teams t join leagues l on l.id = t.league_id where l.season_id = $1 and l.manager order by t.seat`, [seasonId]);
  const sum = (o: any, k: 'wins' | 'losses' | 'gamesWon' | 'gamesLost' | 'points') => Math.round(table.filter(r => o.teams.includes(r.id)).reduce((n, r) => n + (r[k] ?? 0), 0) * 100) / 100;
  const rows = owners.map(o => ({ ...o, wins: sum(o, 'wins'), losses: sum(o, 'losses'), points: sum(o, 'points'), gamesWon: sum(o, 'gamesWon'), gamesLost: sum(o, 'gamesLost') })) as OwnerRow[];
  return rows.sort((a, b) => b.wins - a.wins || b.points - a.points || (b.gamesWon - b.gamesLost) - (a.gamesWon - a.gamesLost) || a.seat - b.seat);
}
