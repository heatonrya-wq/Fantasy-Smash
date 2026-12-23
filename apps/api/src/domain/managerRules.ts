// What a manager season can be, and its schedule (docs/manager-mode.md). The website uses this file too, so it imports nothing that runs.

import type { Issue, Times } from './seasonRules.js';

export const MANAGER_LIMITS = { owners: [2, 12] as [number, number], squads: [1, 4] as [number, number] };
/** How many owners a season has, and how many teams each of them runs. Saved in the season's settings with its places in the playoffs. */
export interface Grid { owners: number; squads: number }
export interface ManagerSettings extends Grid { places: number }

const inside = (n: unknown, [lo, hi]: readonly [number, number]) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;

/** Places in the playoffs, unless an admin chooses. An owner has one at most. */
export const placesFor = (owners: number) => (owners < 4 ? 2 : owners < 8 ? 4 : owners < 12 ? 6 : 8);
/** The week after which fighters can't change hands: two weeks before the playoffs. */
export const deadlineWeek = (regularWeeks: number) => Math.max(1, regularWeeks - 2);
/** The most matches a week each team can have. It meets a different team each time, never one of its own owner's. */
export const managerMostPerWeek = ({ owners, squads }: Grid) => Math.min(12, 2 * Math.floor((owners - 1) * squads / 2));

/** The division of a team, by number. Everybody has one team in each. With one team each, the owners split in two. */
export const divisionOf = ({ owners, squads }: Grid, team: number) => (squads > 1 ? Math.floor(team / owners) : owners < 4 || team < Math.ceil(owners / 2) ? 0 : 1);
/** The conference of each division: four divisions make two pairs, three make three. */
export const conferenceOf = ({ squads }: Grid, division: number) => (squads === 4 ? Math.floor(division / 2) : division);

export interface ManagerShape extends Grid { size: number; characters: number; places?: number; atOnce: number; singlesReady: boolean }
/** Whether a new manager season can have this shape. */
export function managerIssues(s: ManagerShape): Issue[] {
  const [few, many] = MANAGER_LIMITS.owners, [one, most] = MANAGER_LIMITS.squads, need = s.owners * s.squads * s.size;
  if (!inside(s.owners, MANAGER_LIMITS.owners)) return [{ code: 'bad_owner_count', text: `${few} to ${many} owners` }];
  if (!inside(s.squads, MANAGER_LIMITS.squads)) return [{ code: 'bad_squad_count', text: `${one} to ${most} teams for each owner` }];
  if (!Number.isInteger(s.size) || s.size < 1) return [{ code: 'bad_team_size', text: 'A team has at least 1 fighter' }];
  if (s.size === 1 && !s.singlesReady) return [{ code: 'singles_not_ready', text: 'This game’s matches can’t be one against one yet' }];
  if (s.size > 1 && s.size > s.atOnce) return [{ code: 'bad_team_size', text: `This game’s matches have ${s.atOnce} fighters a side at most` }];
  const out: Issue[] = [];
  if (s.owners * s.squads < 4) out.push({ code: 'season_too_small', text: `${s.owners} owners need at least 2 teams each` });
  if (need > s.characters) out.push({ code: 'too_few_characters', text: `Needs ${need} fighters, but only ${s.characters} are in` });
  if (s.places !== undefined && !inside(s.places, [2, s.owners])) out.push({ code: 'bad_places', text: `2 to ${s.owners} places in the playoffs, one for each owner at most` });
  return out;
}

/** Whether a manager season's matches fit its week. The calendar itself is checked by timesIssues. */
export function managerCalendarIssues(grid: Grid, c: Times): Issue[] {
  const most = managerMostPerWeek(grid), need = grid.owners * grid.squads * c.matchesPerWeek / 2, room = c.matchDays.length * c.slotTimesEt.length;
  if (c.matchesPerWeek > most) return [{ code: 'bad_matches_per_week', text: `${grid.owners} owners with ${grid.squads === 1 ? '1 team' : `${grid.squads} teams`}: ${most} matches a week for each team at most` }];
  return need > room ? [{ code: 'schedule_does_not_fit', text: `${need} matches a week, but room for ${room}` }] : [];
}

/**
 * Who meets whom, week by week, as [home, away]. Team number = division * owners + owner. In a round every team hosts once and visits once:
 * owner o in division d hosts owner o + k in division d + s. k is never 0, so nobody meets themselves. Of all rounds, each week takes the ones
 * whose teams have met least. Rivals in a division come first, and a match between them counts half, so they meet most. `met` and `last` carry on from weeks already made.
 */
export function managerPairs(grid: Grid, weeks: number, perWeek: number, rand: () => number, met = new Map<string, number>(), last = new Set<string>()): Array<Array<[number, number]>> {
  const { owners: O, squads: T } = grid, key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`), rounds: Array<Array<[number, number]>> = [];
  for (let s = 0; s < T; s++) for (let k = 1; k < O; k++) {
    // Halfway round, two owners would host each other in the same round, so one half of the owners shifts by another division.
    const other = 2 * k === O && T > 1 ? (T - s + 1) % T : s;
    rounds.push(Array.from({ length: O * T }, (_, t) => { const d = Math.floor(t / O), o = t % O; return [t, ((d + (2 * k === O && o >= O / 2 ? other : s)) % T) * O + (o + k) % O]; }));
  }
  const out: Array<Array<[number, number]>> = [], count = new Map(met);
  for (let w = 0; w < weeks; w++) {
    let best: Array<[number, number]> = [], lowest = Infinity;
    // Which round goes first decides what is left for the others, so a few orders are tried.
    for (let attempt = 0; attempt < (perWeek > 2 ? 12 : 1) && lowest >= 1e6; attempt++) {
      const week: Array<[number, number]> = [], inWeek = new Set<string>();
      let total = 0;
      for (let r = 0; r < perWeek / 2; r++) {
        let pick = rounds[0]!, least = Infinity;
        for (const round of rounds) {
          const seen = new Set(inWeek);
          let score = rand() * (attempt ? 1e4 : 0.5);
          for (const [a, b] of round) {
            const x = key(a, b);
            if (seen.has(x)) score += 1e6;
            seen.add(x);
            if (last.has(x)) score += 1e3;
            score += divisionOf(grid, a) === divisionOf(grid, b) ? (count.get(x) ?? 0) / 2 : (count.get(x) ?? 0) + 0.25;
          }
          if (score < least) { least = score; pick = round; }
        }
        total += least;
        for (const [a, b] of pick) { inWeek.add(key(a, b)); week.push([a, b]); }
      }
      if (total < lowest) { lowest = total; best = week; }
    }
    last = new Set(best.map(([a, b]) => key(a, b)));
    for (const [a, b] of best) count.set(key(a, b), (count.get(key(a, b)) ?? 0) + 1);
    out.push(best);
  }
  return out;
}

/**
 * The playoff seeds from the teams' table, best first. Each owner sends only their best team, so nobody meets themselves. Those that won
 * their division come first, then the best of the rest.
 */
export function managerSeeds<T extends { id: string; divisionRank?: number }>(rows: T[], ownerOf: (id: string) => unknown, places: number): string[] {
  const best = rows.filter((r, i) => rows.findIndex(x => ownerOf(x.id) === ownerOf(r.id)) === i);
  return [...best.filter(r => r.divisionRank === 1), ...best.filter(r => r.divisionRank !== 1)].slice(0, places).map(r => r.id);
}
