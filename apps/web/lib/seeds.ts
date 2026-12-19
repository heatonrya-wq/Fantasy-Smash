// Playoff places if the season ended now. Uses the league's own seeding rules, so it always matches the real bracket.
import { overallSeedOrder, playoffSeeds } from '../../api/src/domain/cpuLeague';
import type { Standing } from './types';

/** Team ID to overall seed (1-6). `rows` must be in the order the API returns. */
export function projectedSeeds(rows: Standing[]) {
  return new Map(overallSeedOrder(rows, playoffSeeds(rows)).map((team, i) => [team, i + 1]));
}
