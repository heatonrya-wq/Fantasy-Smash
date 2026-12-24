// What a manager season can be, and its schedule (docs/manager-mode.md). The website uses this file too, so it imports nothing that runs.

import type { Issue, Times } from './seasonRules.js';

export const MANAGER_LIMITS = { owners: [2, 12] as [number, number], squads: [1, 4] as [number, number] };
/** How many owners a season has, and how many teams each of them runs. Saved in the season's settings. */
export interface Grid { owners: number; squads: number }

const inside = (n: unknown, [lo, hi]: readonly [number, number]) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;

/** The week after which fighters can't change hands: two weeks before the playoffs. */
export const deadlineWeek = (regularWeeks: number) => Math.max(1, regularWeeks - 2);
/** The most matches a week each team can have. It meets a different team each time, never one of its own owner's. */
export const managerMostPerWeek = ({ owners, squads }: Grid) => Math.min(12, 2 * Math.floor((owners - 1) * squads / 2));

// Teams are numbered squad * owners + owner. From six owners on, half of them are in each of two conferences, with one team in each of its
// divisions: 8 owners with 4 teams make 2 conferences of 4 divisions of 4, like any season. With fewer owners such divisions would be too
// small, so everybody has a team in each division, and the conferences share the divisions out.
const halves = ({ owners }: Grid) => owners >= 6;
const firstHalf = (owners: number) => Math.ceil(owners / 2);
/** Divisions in each conference when the owners are split in halves. With one team each a half is cut into divisions of about four. */
const perHalf = ({ owners, squads }: Grid) => (squads > 1 ? squads : Math.max(1, Math.round(Math.floor(owners / 2) / 4)));

/** The division of a team, by number. No owner has two teams in one. */
export function divisionOf(grid: Grid, team: number) {
  const { owners, squads } = grid, owner = team % owners, squad = Math.floor(team / owners), first = firstHalf(owners);
  if (!halves(grid)) return squad;
  const half = owner < first ? 0 : 1, n = perHalf(grid);
  return half * n + (squads > 1 ? squad : Math.floor((owner - half * first) * n / (half ? owners - first : first)));
}
/** The conference of each division. Three divisions can't be shared out evenly, so they stay together. */
export function conferenceOf(grid: Grid, division: number) {
  if (halves(grid)) return Math.floor(division / perHalf(grid));
  return grid.squads % 2 || grid.owners * grid.squads < 6 ? 0 : Math.floor(division / (grid.squads / 2));
}

export interface ManagerShape extends Grid { size: number; characters: number; atOnce: number; singlesReady: boolean }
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
  return out;
}

/** Whether a manager season's matches fit its week. The calendar itself is checked by timesIssues. */
export function managerCalendarIssues(grid: Grid, c: Times): Issue[] {
  const most = managerMostPerWeek(grid), need = grid.owners * grid.squads * c.matchesPerWeek / 2, room = c.matchDays.length * c.slotTimesEt.length;
  if (c.matchesPerWeek > most) return [{ code: 'bad_matches_per_week', text: `${grid.owners} owners with ${grid.squads === 1 ? '1 team' : `${grid.squads} teams`}: ${most} matches a week for each team at most` }];
  return need > room ? [{ code: 'schedule_does_not_fit', text: `${need} matches a week, but room for ${room}` }] : [];
}

/**
 * Who meets whom, week by week, as [home, away]. Team number = squad * owners + owner. In a round every team hosts once and visits once, and
 * nobody meets themselves. Some rounds stay inside the conferences, some are between them and some mix both. Each week takes the rounds whose
 * teams have met least: rivals in a division count for a third, and teams of the own conference come before the others, who get a quarter of the matches at least. `met` and `last` carry
 * on from weeks already made.
 */
export function managerPairs(grid: Grid, weeks: number, perWeek: number, rand: () => number, met = new Map<string, number>(), last = new Set<string>()): Array<Array<[number, number]>> {
  const { owners: O, squads: T } = grid, key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`), rounds: Array<Array<[number, number]>> = [], first = firstHalf(O);
  /** The owners from `from` on, `size` of them, each host the one k further on, in the squad s further on. */
  const around = (from: number, size: number, k: number, s: number) => Array.from({ length: size * T }, (_, n): [number, number] => {
    const squad = Math.floor(n / size), o = n % size;
    // Halfway round, two owners would host each other in the same round, so one half of the owners shifts by another squad.
    const by = 2 * k === size && T > 1 && o >= size / 2 ? (T - s + 1) % T : s;
    return [squad * O + from + o, ((squad + by) % T) * O + from + (o + k) % size];
  });
  for (let s = 0; s < T; s++) {
    for (let k = 1; k < O; k++) rounds.push(around(0, O, k, s));
    if (!halves(grid)) continue;
    for (let k = 1; k < first; k++) rounds.push([...around(0, first, k, s), ...around(first, O - first, 1 + (k - 1) % (O - first - 1), s)]);
    if (O % 2 === 0) for (let k = 0; k < first; k++) for (const j of [k, (k + 1) % first]) {
      const across = (from: number, to: number, by: number) => Array.from({ length: first * T }, (_, n): [number, number] => [Math.floor(n / first) * O + from + n % first, ((Math.floor(n / first) + s) % T) * O + to + (n + by) % first]);
      rounds.push([...across(0, first, k), ...across(first, 0, j)]);
    }
  }
  const division = Array.from({ length: O * T }, (_, t) => divisionOf(grid, t)), side = division.map(d => conferenceOf(grid, d)), two = side.includes(1);
  let all = 0, between = 0;
  const out: Array<Array<[number, number]>> = [], count = new Map(met);
  for (let w = 0; w < weeks; w++) {
    let best: Array<[number, number]> = [], lowest = Infinity;
    const behind = two && between < all / 4; // a quarter of the matches are between the conferences, or more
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
            const n = count.get(x) ?? 0;
            score += division[a] === division[b] ? n / 3 : side[a] === side[b] ? n + 0.25 : n + (behind ? -0.5 : 0.5);
          }
          if (score < least) { least = score; pick = round; }
        }
        total += least;
        for (const [a, b] of pick) { inWeek.add(key(a, b)); week.push([a, b]); }
      }
      if (total < lowest) { lowest = total; best = week; }
    }
    last = new Set(best.map(([a, b]) => key(a, b)));
    for (const [a, b] of best) { count.set(key(a, b), (count.get(key(a, b)) ?? 0) + 1); all++; if (side[a] !== side[b]) between++; }
    out.push(best);
  }
  return out;
}

/** The fewest home stages a team keeps in play, whatever its owner leaves out and the other side bans. A team whose fighters have only one between them keeps that. */
export const MIN_STAGES = 2;

/** Each team's fighters. */
export type Sides = Record<string, string[]>;
/** How many swaps between an owner's own teams it takes, at the least, to get from one week's teams to the next. A swap exchanges two fighters. Fighters who
 *  are new to the owner don't count, nor does putting them in an empty place: they only fill what the others leave. */
export function teamSwaps(before: Sides, after: Sides): number {
  const from = new Map(Object.entries(before).flatMap(([t, ids]) => ids.map(f => [f, t] as const))), moves = new Map<string, number>(), key = (a: string, b: string) => `${a} ${b}`, teams = Object.keys(after);
  let moved = 0;
  for (const [t, ids] of Object.entries(after)) for (const f of ids) { const was = from.get(f); if (was !== undefined && was !== t) { moved++; moves.set(key(was, t), (moves.get(key(was, t)) ?? 0) + 1); } }
  // Every closed round saves a swap: two fighters who change places are one swap, three in a round are two. The shortest rounds first.
  const round = (): string[] | undefined => teams.flatMap(start => {
    const reached = [[start]], seen = new Set<string>();
    for (const path of reached) for (const t of teams) if ((moves.get(key(path.at(-1)!, t)) ?? 0) > 0) {
      if (t === start) return [path];
      if (!seen.has(t)) { seen.add(t); reached.push([...path, t]); }
    }
    return [];
  }).sort((a, b) => a.length - b.length)[0];
  let rounds = 0;
  for (let r = round(); r; r = round()) { rounds++; for (const [i, t] of r.entries()) { const k = key(t, r[(i + 1) % r.length]!); moves.set(k, moves.get(k)! - 1); } }
  return moved - rounds;
}
