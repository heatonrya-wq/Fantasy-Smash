import { defaultSummons } from '../services/summons.js';

// Placeholder names for the 13 CPU teams. services/teamThemes.ts replaces them with the names in themes.ts.
export const TEAMS = [
  ['Sky Comets', 'SKY', '#e8202a'], ['Thunder Gulls', 'THG', '#f5a300'], ['Riptide', 'RIP', '#0091d5'], ['Lava Lords', 'LAV', '#d4451c'],
  ['Ghost Lights', 'GST', '#7b5cd6'], ['Rocket Boys', 'RKT', '#1f6bff'], ['Glacier Kings', 'GLK', '#26a6b8'], ['Hornet Swarm', 'HRN', '#c99a00'],
  ['Storm Front', 'STF', '#4b6584'], ['Iron Knights', 'IRN', '#6d6d78'], ['Cyclone Club', 'CYC', '#12a36b'], ['Meteor Mob', 'MTR', '#b03a8c'],
  ['Phantom Five', 'PHN', '#2b2b38'],
].map(([name, shortName, color]) => ({ name: name!, shortName: shortName!, color: color! }));

// Ultimate: 32 teams of three in two conferences of 16, each with four divisions of four (docs/season-options.md).
export const ULTIMATE_TEAMS = [
  ['Sky Comets', 'SKY', '#e8202a'], ['Thunder Gulls', 'THG', '#f5a300'], ['Riptide', 'RIP', '#0091d5'], ['Lava Lords', 'LAV', '#d4451c'],
  ['Ghost Lights', 'GST', '#7b5cd6'], ['Rocket Boys', 'RKT', '#1f6bff'], ['Glacier Kings', 'GLK', '#26a6b8'], ['Hornet Swarm', 'HRN', '#c99a00'],
  ['Storm Front', 'STF', '#4b6584'], ['Iron Knights', 'IRN', '#6d6d78'], ['Cyclone Crew', 'CYC', '#12a36b'], ['Meteor Mob', 'MTR', '#b03a8c'],
  ['Phantom Five', 'PHN', '#2b2b38'], ['Solar Flares', 'SOL', '#f07c00'], ['Night Owls', 'OWL', '#3d3f8f'], ['Tidal Wave', 'TDL', '#1279a8'],
  ['Granite Giants', 'GRN', '#7a6a58'], ['Neon Foxes', 'NEO', '#e0368f'], ['Frost Bite', 'FRB', '#6cc4e0'], ['Volt Runners', 'VLT', '#d8c400'],
  ['Crimson Hawks', 'CRH', '#a3162c'], ['Jade Dragons', 'JDE', '#0f8a5f'], ['Shadow Cats', 'SHC', '#3a3045'], ['Golden Bears', 'GBR', '#b8860b'],
  ['Comet Tails', 'CMT', '#5a7bd8'], ['Ember Wolves', 'EMB', '#c2410c'], ['Coral Kings', 'CRL', '#f26b5b'], ['Star Sprinters', 'STR', '#8a63d2'],
  ['Wild Cards', 'WLD', '#2f855a'], ['Echo Valley', 'ECH', '#4a7c8c'], ['Blaze Brigade', 'BLZ', '#e4572e'], ['Moon Rangers', 'MNR', '#565f89'],
].map(([name, shortName, color]) => ({ name: name!, shortName: shortName!, color: color! }));

export const ULTIMATE_CONFERENCES = { A: 'Sky Conference', B: 'Ground Conference' };
export const ULTIMATE_DIVISIONS = {
  A1: 'Gale Division', A2: 'Ember Division', A3: 'Bolt Division', A4: 'Aurora Division',
  B1: 'Tide Division', B2: 'Stone Division', B3: 'Grove Division', B4: 'Canyon Division',
};
/** Division key -> team numbers, four to a division in order: 0 to 3 in A1, 4 to 7 in A2 and so on. */
export const ULTIMATE_DIVISION_TEAMS: Record<string, number[]> = Object.fromEntries(
  Object.keys(ULTIMATE_DIVISIONS).map((k, d) => [k, [0, 1, 2, 3].map(i => 4 * d + i)]));

/**
 * When Ultimate is played. One match PC plays every game, so Ultimate comes after Brawl's last match (11:00 pm ET) each
 * night: 11:30 pm, then midnight, 12:30, 1:00 and 1:30 am, every night of the week (0 is Monday). Times from 24:00 are
 * after midnight. 32 matches a week fill the 11:30 pm to 1:00 am slots of all seven nights (28) and the 1:30 am slot of
 * four. A Sunday night's matches after midnight are the Monday morning that starts the week, so each match stays in its week.
 * Change these to move Ultimate's matches (docs/season-options.md, Ultimate schedule).
 */
export const ULTIMATE_SLOT_TIMES = ['23:30', '24:00', '24:30', '25:00', '25:30'];
export const ULTIMATE_MATCH_DAYS = [0, 1, 2, 3, 4, 5, 6];

// One match PC plays every game, so the others play before or after Melee's 7:00, 7:30 and 8:00 pm ET on the same nights: Smash 4 for
// 3DS from 4:00 (Project M before that, from 2:30, provisional), Smash 4 from 5:30, Remix (and the original Smash 64) from 8:30 and Brawl from 10:00 pm ET.
const START: Record<string, string[]> = {
  'project-m': ['14:30', '15:00', '15:30'], 'smash4-3ds': ['16:00', '16:30', '17:00'], smash4: ['17:30', '18:00', '18:30'],
  'smash-remix': ['20:30', '21:00', '21:30'], ssb64: ['20:30', '21:00', '21:30'], brawl: ['22:00', '22:30', '23:00'],
};
/** What a new season of a game changes in the standard settings. */
export function gameConfig(gameId: string) {
  const summons = defaultSummons(gameId), own = summons ? { summons } : {}; // teams' own Pokémon and Assist Trophies, in games that are ready
  if (gameId === 'ultimate') return { ...ultimateConfig(), ...own };
  return { ...own, ...(START[gameId] ? { slotTimesEt: START[gameId] } : {}), ...(['brawl', 'project-m', 'smash4', 'smash4-3ds'].includes(gameId) ? { alwaysItems: ['smash-ball'] } : {}) };
}

/** Ultimate's settings: trios on the night slots, the eight division winners in the playoffs, the Smash Ball, and fantasy sizes for 96 fighters. */
export function ultimateConfig() {
  // Owners split the fighters, keeping at least 12 free agents and five starters in seven (12 owners: 7 and 5, 12 free agents).
  const sizes = Object.fromEntries(Array.from({ length: 11 }, (_, i) => i + 2).map(n => {
    const rosterSize = Math.min(13, Math.floor((96 - 12) / n));
    return [n, { rosterSize, starters: Math.round(rosterSize * 5 / 7), playoffTeams: n <= 3 ? 0 : n <= 6 ? 2 : n <= 9 ? 3 : 4 }];
  }));
  return {
    alwaysItems: ['smash-ball'], wildcardsPerConference: 0, fighterCount: 96,
    slotTimesEt: ULTIMATE_SLOT_TIMES, matchDays: ULTIMATE_MATCH_DAYS, matchesPerWeek: 2,
    fantasy: { sizes },
  };
}
