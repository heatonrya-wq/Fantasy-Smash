// CPU league standings, tiebreakers, playoff seeding and chemistry.

export interface SetResult { home: string; away: string; homeGames: number; awayGames: number; week: number }
/** `points` are fantasy points, only in a manager season: there they break ties. */
export interface TeamInfo { id: string; division: string; conference: string; points?: number }
export interface Row {
  id: string; division: string; conference: string; points?: number;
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

/** The tiebreakers an admin can order: head to head, game difference and games won. */
export const TIEBREAKS = ['h2h,diff,won', 'h2h,won,diff', 'diff,h2h,won', 'diff,won,h2h', 'won,h2h,diff', 'won,diff,h2h'];

/** Teams rank by set wins, in a manager season then by fantasy points, then by the tiebreakers in the season's order, then by id for stability. */
export function standings(teams: TeamInfo[], results: SetResult[], tiebreak = TIEBREAKS[0]!): Row[] {
  const rows = new Map<string, Row>(teams.map(t => [t.id, { ...t, wins: 0, losses: 0, gamesWon: 0, gamesLost: 0 }]));
  for (const r of results) {
    const h = rows.get(r.home)!, a = rows.get(r.away)!;
    h.gamesWon += r.homeGames; h.gamesLost += r.awayGames;
    a.gamesWon += r.awayGames; a.gamesLost += r.homeGames;
    if (r.homeGames > r.awayGames) { h.wins++; a.losses++; } else { a.wins++; h.losses++; }
  }
  const by: Record<string, (x: Row, y: Row) => number> = {
    h2h: (x, y) => h2h(results, y.id, x.id), diff: (x, y) => (y.gamesWon - y.gamesLost) - (x.gamesWon - x.gamesLost), won: (x, y) => y.gamesWon - x.gamesWon,
  };
  const order = tiebreak.split(',').map(k => by[k]!);
  const cmp = (x: Row, y: Row) => y.wins - x.wins || (y.points ?? 0) - (x.points ?? 0) || order.reduce((d, f) => d || f(x, y), 0) || x.id.localeCompare(y.id);
  const all = [...rows.values()].sort(cmp);
  for (const key of ['division', 'conference'] as const) {
    const groups = new Map<string, Row[]>();
    for (const r of all) groups.set(r[key], [...(groups.get(r[key]) ?? []), r]);
    for (const g of groups.values()) g.forEach((r, i) => { r[key === 'division' ? 'divisionRank' : 'conferenceRank'] = i + 1; });
  }
  return all;
}

export interface Seed { conference: string; seed: number; teamId: string; via: 'division' | 'wildcard' }

/** Who gets into the playoffs and how they are seeded. A plain number means the usual way with that many wildcards. */
export interface Cut { from: 'divisions' | 'conferences' | 'season'; wildcards: number; perConference: number; teams: number; seeding: 'winners' | 'record' }
export const CUT: Cut = { from: 'divisions', wildcards: 1, perConference: 3, teams: 6, seeding: 'winners' };
/** Who gets in, from a season's config. The website uses it too. */
export const cutFor = (config: any): Cut => ({ ...CUT, ...config?.playoffs, wildcards: config?.wildcardsPerConference ?? CUT.wildcards });
const cutOf = (c: number | Cut): Cut => (typeof c === 'number' ? { from: 'divisions', wildcards: c, perConference: 0, teams: 0, seeding: 'winners' } : c);

/**
 * From divisions: every division winner, then each conference's best other teams as wildcards. From conferences or the whole
 * season: the best records. Overall seeding across conferences for byes is in overallSeedOrder.
 */
export function playoffSeeds(rows: Row[], how: number | Cut = 1): Seed[] {
  const seeds: Seed[] = [], cut = cutOf(how), wildcardsPerConference = cut.wildcards;
  const via = (r: Row) => (r.divisionRank === 1 ? 'division' as const : 'wildcard' as const);
  if (cut.from === 'season') return rows.slice(0, cut.teams).map((r, i) => ({ conference: r.conference, seed: i + 1, teamId: r.id, via: via(r) }));
  if (cut.from === 'conferences') {
    return [...new Set(rows.map(r => r.conference))].flatMap(c => rows.filter(r => r.conference === c).slice(0, cut.perConference).map((r, i) => ({ conference: c, seed: i + 1, teamId: r.id, via: via(r) })));
  }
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
export function earlyClinches(rows: Row[], remaining: Map<string, number>, how: number | Cut = 1, byes = 2): Map<string, Clinch> {
  const cut = cutOf(how), wildcardsPerConference = cut.wildcards;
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
    const field = others.filter(r => cut.from === 'season' || r.conference === team.conference), places = cut.from === 'season' ? cut.teams : cut.perConference;
    const into = cut.from === 'divisions' ? could.rivals === 0 || could.wildcards < wildcardsPerConference : field.filter(r => most(r) >= team.wins).length < places;
    const out = cut.from === 'divisions' ? must.rivals > 0 && must.wildcards >= wildcardsPerConference : field.filter(r => r.wins > most(team)).length >= places;
    if (into) {
      // Teams that could still be seeded ahead: the winners of other divisions, or anyone when seeds go by record alone.
      const others_ = others.filter(r => most(r) >= team.wins);
      const first = cut.seeding === 'record' ? others_.length < byes : could.rivals === 0 && new Set(others_.filter(r => r.division !== team.division).map(r => r.division)).size < byes;
      found.set(team.id, first ? 'bye' : could.rivals === 0 ? 'division' : 'playoff');
    } else if (out) found.set(team.id, 'eliminated');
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

/** The seeds of a bracket from top to bottom: 1, 8, 4, 5, 2, 7, 3, 6 for eight. */
export function bracketOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) order = order.flatMap(s => [s, order.length * 2 + 1 - s]);
  return order;
}

/** A round of a fixed bracket: each part of the bracket sends the team that is still in it. A part with one team has a bye. */
export function fixedPairs(alive: number[], size: number, round: number): Array<[number, number]> {
  const order = bracketOrder(size), width = 2 ** round, left = new Set(alive);
  return Array.from({ length: size / width }, (_, i) => order.slice(i * width, (i + 1) * width).filter(s => left.has(s)).sort((a, b) => a - b))
    .filter(g => g.length === 2) as Array<[number, number]>;
}

/** Every playoff team from best seed to worst: division winners by record, then the others by record. Or everyone by record. */
export function overallSeedOrder(rows: Row[], seeds: Seed[], how: number | Cut = 1): string[] {
  const order = rows.map(r => r.id);
  if (cutOf(how).seeding === 'record') return seeds.map(s => s.teamId).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const winners = seeds.filter(s => s.via === 'division').map(s => s.teamId).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const wild = seeds.filter(s => s.via === 'wildcard').map(s => s.teamId).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return [...winners, ...wild];
}

/** Home side for game n (1-based) of a playoff set: higher seed hosts games 1, 3, 5. */
export function playoffHomeIsHigherSeed(gameNumber: number) {
  return gameNumber % 2 === 1;
}

// Chemistry -----------------------------------------------------------------

/** Off unless a season turns it on. */
export const CHEMISTRY_EFFECTS = { penaltyLevels: 0, halfHandicap: 0, fullHandicap: 0, fullLevels: 0 };
/** What seasons had when it was always on. Full chemistry is meant to be worth about half a CPU level. */
export const USUAL_CHEMISTRY = { penaltyLevels: 1, halfHandicap: 0.125, fullHandicap: 0.25, fullLevels: 0 };
export interface ChemistryParams { halfAtSets: number; fullAtSets: number; penaltySets: number; penaltyLevels?: number; halfHandicap?: number; fullHandicap?: number; fullLevels?: number }
export const DEFAULT_CHEMISTRY: ChemistryParams = { halfAtSets: 4, fullAtSets: 8, penaltySets: 4 };

/** Whether playing together does anything in a season. */
export const hasChemistry = (p?: Partial<ChemistryParams>) => (Object.keys(CHEMISTRY_EFFECTS) as Array<keyof typeof CHEMISTRY_EFFECTS>).some(k => (p?.[k] ?? CHEMISTRY_EFFECTS[k]) > 0);

export type ChemistryState = 'penalty' | 'neutral' | 'half' | 'full';

/**
 * setsTogether: sets this pair has played together before the set being evaluated.
 * newPair: the pair formed by a trade or blind swap (season-start pairs have no penalty).
 */
export function chemistry(setsTogether: number, newPair: boolean, level: number, p: ChemistryParams = DEFAULT_CHEMISTRY) {
  if (!hasChemistry(p)) return { state: 'neutral' as ChemistryState, levelMod: 0, handicapMod: 0, effectiveLevel: level };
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
