// Playoff places if the season ended now. Uses the league's own seeding rules, so it always matches the real bracket.
import { bracketShape, overallSeedOrder, playoffSeeds } from '../../api/src/domain/cpuLeague';
import type { Standing } from './types';

/** Team ID to overall seed . `rows` must be in the order the API returns. */
export function projectedSeeds(rows: Standing[], wildcards: number) {
  return new Map(overallSeedOrder(rows, playoffSeeds(rows, wildcards)).map((team, i) => [team, i + 1]));
}

/** Who each seed meets first, or null for a bye. */
export function firstRound(teams: number) {
  const { byes } = bracketShape(teams);
  return { teams, opponent: (seed: number) => (seed <= byes ? null : teams + byes + 1 - seed) };
}
