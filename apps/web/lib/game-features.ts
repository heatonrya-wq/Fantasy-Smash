// Which games have each match feature so far (docs/game-parity.md). The guide and scoreboard promise nothing a game doesn't
// do. Add a game here once the feature has been seen working in it. When every game has every feature, delete this file.
const GAMES = { melee: 'Melee', ssb64: 'Smash 64', 'smash-remix': 'Smash Remix', brawl: 'Brawl', smash4: 'Smash 4 for Wii U', 'smash4-3ds': 'Smash 4 for 3DS', ultimate: 'Ultimate' };
const ALL = Object.keys(GAMES);
const FEATURES: Record<string, { what: string; games: string[] }> = {
  teamItems: { what: 'Only the team that owns an item can pick it up', games: ['melee', 'ssb64', 'smash-remix', 'brawl'] },
  boosts: { what: 'The home boost, and the small and full chemistry boosts', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate'] },
  timer: { what: 'The time limit on each game', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate'] },
  spikes: { what: 'Points for spike and meteor knockouts', games: ['melee', 'ssb64'] },
  itemKos: { what: 'Points for item knockouts', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate'] },
  costumes: { what: 'Red costumes for the home team and blue for the visitors', games: ['melee', 'ssb64', 'brawl'] },
};
export type Feature = 'teamItems' | 'boosts' | 'timer' | 'spikes' | 'itemKos' | 'costumes';
export const hasFeature = (game: string, feature: Feature) => FEATURES[feature]!.games.includes(game);
/** [feature, the games that don't have it yet], for features some game lacks. */
export const missingFeatures = () => Object.values(FEATURES).map(f => [f.what, ALL.filter(g => !f.games.includes(g))] as const)
  .filter(([, games]) => games.length).map(([what, games]) => [what, games.length === ALL.length ? 'All games' : games.map(g => GAMES[g as keyof typeof GAMES]).join(', ')]);
