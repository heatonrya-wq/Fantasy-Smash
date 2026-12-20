// CPU league standings, tiebreakers, playoff seeding and chemistry.

export interface SetResult { home: string; away: string; homeGames: number; awayGames: number; week: number }
export interface TeamInfo { id: string; division: string; conference: string }
export interface Row {
  id: string; division: string; conference: string;
  wins: number; losses: number; gamesWon: number; gamesLost: number;
  divisionRank?: number; conferenceRank?: number;
}

function h2h(results: SetResult[], a: string, b: string) {
  let w = 0;
  for (const r of results) {
    if (r.home === a && r.away === b) w += r.homeGames > r.awayGames ? 1 : -1;
    if (r.home === b && r.away === a) w += r.awayGames > r.homeGames ? 1 : -1;
  }
  return w;
}

/** Tiebreak order: set wins, head-to-head set record, game differential, games won, then id for stability. */
export function standings(teams: TeamInfo[], results: SetResult[]): Row[] {
  const rows = new Map<string, Row>(teams.map(t => [t.id, { ...t, wins: 0, losses: 0, gamesWon: 0, gamesLost: 0 }]));
  for (const r of results) {
    const h = rows.get(r.home)!, a = rows.get(r.away)!;
    h.gamesWon += r.homeGames; h.gamesLost += r.awayGames;
    a.gamesWon += r.awayGames; a.gamesLost += r.homeGames;
    if (r.homeGames > r.awayGames) { h.wins++; a.losses++; } else { a.wins++; h.losses++; }
  }
  const cmp = (x: Row, y: Row) =>
    y.wins - x.wins || h2h(results, y.id, x.id) || (y.gamesWon - y.gamesLost) - (x.gamesWon - x.gamesLost) ||
    y.gamesWon - x.gamesWon || x.id.localeCompare(y.id);
  const all = [...rows.values()].sort(cmp);
  for (const key of ['division', 'conference'] as const) {
    const groups = new Map<string, Row[]>();
    for (const r of all) groups.set(r[key], [...(groups.get(r[key]) ?? []), r]);
    for (const g of groups.values()) g.forEach((r, i) => { r[key === 'division' ? 'divisionRank' : 'conferenceRank'] = i + 1; });
  }
  return all;
}

export interface Seed { conference: string; seed: number; teamId: string; via: 'division' | 'wildcard' }

/**
 * Per conference: division winners take seeds 1-2 (ordered by record), the best remaining team is the wildcard (seed 3).
 * Overall seeding across conferences for byes: the two best division winners get round-1 byes.
 */
export function playoffSeeds(rows: Row[], wildcardsPerConference = 1): Seed[] {
  const seeds: Seed[] = [];
  const confs = [...new Set(rows.map(r => r.conference))];
  for (const c of confs) {
    const inConf = rows.filter(r => r.conference === c);
    const winners = inConf.filter(r => r.divisionRank === 1);
    const rest = inConf.filter(r => r.divisionRank !== 1).slice(0, wildcardsPerConference);
    winners.forEach((r, i) => seeds.push({ conference: c, seed: i + 1, teamId: r.id, via: 'division' }));
    rest.forEach((r, i) => seeds.push({ conference: c, seed: winners.length + i + 1, teamId: r.id, via: 'wildcard' }));
  }
  return seeds;
}

export type Clinch = 'bye' | 'division' | 'wildcard' | 'playoff' | 'eliminated';

/**
 * What each team is already sure of before the regular season ends. remaining: regular sets each team still has to play.
 * Only set wins count, because tiebreakers can still change. So a clinch is never wrong, but one that depends on a tie shows up later.
 */
export function earlyClinches(rows: Row[], remaining: Map<string, number>, wildcardsPerConference = 1, byes = 2): Map<string, Clinch> {
  const most = (r: Row) => r.wins + (remaining.get(r.id) ?? 0);
  const found = new Map<string, Clinch>();
  for (const team of rows) {
    const others = rows.filter(r => r.id !== team.id);
    const divisions = [...new Set(others.filter(r => r.conference === team.conference).map(r => r.division))];
    // Teams of the conference ahead of this one, split into its division rivals and the wildcard places the others would fill.
    const ahead = (isAhead: (r: Row) => boolean) => {
      const count = (division: string) => others.filter(r => r.division === division && r.conference === team.conference && isAhead(r)).length;
      return { rivals: count(team.division), wildcards: divisions.reduce((sum, d) => sum + Math.max(0, count(d) - 1), 0) };
    };
    const could = ahead(r => most(r) >= team.wins), must = ahead(r => r.wins > most(team));
    if (could.rivals === 0) {
      const contenders = new Set(others.filter(r => r.division !== team.division && most(r) >= team.wins).map(r => r.division));
      found.set(team.id, contenders.size < byes ? 'bye' : 'division');
    } else if (could.wildcards < wildcardsPerConference) found.set(team.id, 'playoff');
    else if (must.rivals > 0 && must.wildcards >= wildcardsPerConference) found.set(team.id, 'eliminated');
  }
  return found;
}

/** Rounds a bracket needs, and how many top seeds skip the first one. Six teams: three rounds and two byes. */
export function bracketShape(teams: number) {
  const rounds = Math.ceil(Math.log2(Math.max(2, teams)));
  return { rounds, byes: 2 ** rounds - teams };
}

/** Pairs a round from the teams still in, best seed first: best against worst. The better seed hosts first. */
export const roundPairs = <T>(alive: T[]): Array<[T, T]> => Array.from({ length: alive.length / 2 }, (_, i) => [alive[i]!, alive[alive.length - 1 - i]!]);

/** Every playoff team from best seed to worst: division winners by record, then wildcards by record. */
export function overallSeedOrder(rows: Row[], seeds: Seed[]): string[] {
  const order = rows.map(r => r.id);
  const winners = seeds.filter(s => s.via === 'division').map(s => s.teamId).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const wild = seeds.filter(s => s.via === 'wildcard').map(s => s.teamId).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return [...winners, ...wild];
}

/** Home side for game n (1-based) of a playoff set: higher seed hosts games 1, 3, 5. */
export function playoffHomeIsHigherSeed(gameNumber: number) {
  return gameNumber % 2 === 1;
}

// Chemistry -----------------------------------------------------------------

/** The effects have defaults, because most seasons don't list their own. Full chemistry is meant to be worth about half a CPU level. */
export const CHEMISTRY_EFFECTS = { penaltyLevels: 1, halfHandicap: 0.125, fullHandicap: 0.25, fullLevels: 0 };
export interface ChemistryParams { halfAtSets: number; fullAtSets: number; penaltySets: number; penaltyLevels?: number; halfHandicap?: number; fullHandicap?: number; fullLevels?: number }
export const DEFAULT_CHEMISTRY: ChemistryParams = { halfAtSets: 4, fullAtSets: 8, penaltySets: 4 };

export type ChemistryState = 'penalty' | 'neutral' | 'half' | 'full';

/**
 * setsTogether: sets this pair has played together before the set being evaluated.
 * newPair: the pair formed by a trade or blind swap (season-start pairs have no penalty).
 */
export function chemistry(setsTogether: number, newPair: boolean, level: number, p: ChemistryParams = DEFAULT_CHEMISTRY) {
  let state: ChemistryState;
  let building = setsTogether;
  if (newPair && setsTogether < p.penaltySets) state = 'penalty';
  else {
    if (newPair) building = setsTogether - p.penaltySets;
    state = building >= p.fullAtSets ? 'full' : building >= p.halfAtSets ? 'half' : 'neutral';
  }
  let levelMod = 0, handicapMod = 0;
  if (state === 'penalty') levelMod = -(p.penaltyLevels ?? CHEMISTRY_EFFECTS.penaltyLevels);
  if (state === 'half') handicapMod = p.halfHandicap ?? CHEMISTRY_EFFECTS.halfHandicap;
  if (state === 'full') {
    // Levels stop at 9, so each level that doesn't fit becomes a step of handicap.
    const levels = p.fullLevels ?? CHEMISTRY_EFFECTS.fullLevels, over = Math.min(levels, Math.max(0, level + levels - 9));
    levelMod = levels - over;
    handicapMod = (p.fullHandicap ?? CHEMISTRY_EFFECTS.fullHandicap) + over;
  }
  return { state, levelMod, handicapMod, effectiveLevel: Math.max(1, Math.min(9, level + levelMod)) };
}
