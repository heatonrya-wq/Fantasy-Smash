// Which games have each match feature so far (docs/game-parity.md). The guide and scoreboard promise nothing a game doesn't
// do. Add a game here once the feature has been seen working in it. When every game has every feature, delete this file.
const FEATURES: Record<string, { what: string; games: string[] }> = {
  teamItems: { what: 'Only the team that owns an item can pick it up', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate', 'smash4', 'smash4-3ds'] },
  boosts: { what: 'The home boost, and the small and full chemistry boosts', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate', 'smash4', 'smash4-3ds'] },
  timer: { what: 'The time limit on each game', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate', 'smash4', 'smash4-3ds'] },
  spikes: { what: 'Points for spike and meteor knockouts', games: ['melee', 'ssb64', 'smash-remix', 'ultimate', 'smash4', 'smash4-3ds'] },
  itemKos: { what: 'Points for item knockouts', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate', 'smash4', 'smash4-3ds'] },
  costumes: { what: 'Red costumes for the home team and blue for the visitors', games: ['melee', 'ssb64', 'smash-remix', 'brawl', 'ultimate', 'smash4', 'smash4-3ds'] },
};
export type Feature = 'teamItems' | 'boosts' | 'timer' | 'spikes' | 'itemKos' | 'costumes';
export const hasFeature = (game: string, feature: Feature) => FEATURES[feature]!.games.includes(game);
/** The features this game doesn't have yet. */
export const missingFeatures = (game: string) => Object.values(FEATURES).filter(f => !f.games.includes(game)).map(f => f.what);
