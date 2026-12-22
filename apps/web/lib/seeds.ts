// Playoff places if the season ended now. Uses the league's own seeding rules, so it always matches the real bracket.
import { bracketShape, cutFor, overallSeedOrder, playoffSeeds, type Cut } from '../../api/src/domain/cpuLeague';
import type { Season, Standing } from './types';

/** Team ID to overall seed . `rows` must be in the order the API returns. */
export function projectedSeeds(rows: Standing[], config: Season['config']) {
  const cut = cutFor(config);
  return new Map(overallSeedOrder(rows, playoffSeeds(rows, cut), cut).map((team, i) => [team, i + 1]));
}

/** Who each seed meets first, or null for a bye. */
export function firstRound(teams: number) {
  const { byes } = bracketShape(teams);
  return { teams, opponent: (seed: number) => (seed <= byes ? null : teams + byes + 1 - seed) };
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const inWords = (n: number) => WORDS[n] ?? String(n);

/** Who gets into the playoffs, in words. `divisions` is how many divisions there are. */
export function whoGetsIn(cut: Cut, divisions?: number) {
  if (cut.from === 'season') return `The best ${inWords(cut.teams)} teams of the season`;
  if (cut.from === 'conferences') return `The best ${cut.perConference === 1 ? 'team' : `${inWords(cut.perConference)} teams`} of each conference`;
  const extra = !cut.wildcards ? '' : `, plus the best ${cut.wildcards === 1 ? 'remaining team' : `${inWords(cut.wildcards)} remaining teams`} from each conference`;
  return (divisions === undefined ? 'The division winners' : `The ${inWords(divisions)} division winners`) + extra;
}
