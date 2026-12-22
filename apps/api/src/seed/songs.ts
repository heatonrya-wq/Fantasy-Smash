// The songs each stage can play, from the games' own data. [the game's song ID, name], the stage's main song first.
// Stages with one song are left out: there is nothing to vote on. No stage is ever given another stage's songs (Ryan, December 22, 2026).
// A game is listed here only once its runner can play the song it is told to. Smash 64 has one song per stage, so it never will be.

import { BRAWL_SONGS } from './brawlCatalog.js';
import { REMIX_SONGS } from './remixCatalog.js';
import { SMASH4_3DS_SONGS } from './sm4sh3dsCatalog.js';
import { SMASH4_SONGS } from './sm4shCatalog.js';
import { ULTIMATE_SONGS } from './ultimateCatalog.js';

export type Songs = Record<number, Array<[string, string]>>;

// Melee: read from the disc's grGroundParam tables (Gr*.dat), which the game picks from. IDs are its hps_files numbers.
export const MELEE_SONGS: Songs = {
  3: [['64', 'Pokémon Stadium'], ['63', 'Pokémon Battle']],
  9: [['60', 'Mother'], ['61', 'Mother 2']],
  13: [['34', 'Great Bay'], ['74', 'Saria’s Song']],
  14: [['75', 'Temple'], ['1', 'Fire Emblem']],
  16: [['95', 'Yoshi’s Island'], ['77', 'Super Mario Bros. 3']],
  19: [['41', 'Mushroom Kingdom'], ['7', 'Dr. Mario']],
  20: [['43', 'Mushroom Kingdom II'], ['7', 'Dr. Mario']],
  24: [['3', 'Big Blue'], ['55', 'Mach Rider']],
  25: [['40', 'Icicle Mountain'], ['2', 'Balloon Fighter']],
  31: [['81', 'Battlefield'], ['38', 'Multi-Man Melee']],
  32: [['78', 'Final Destination'], ['39', 'Multi-Man Melee 2']],
};

export const STAGE_SONGS: Record<string, Songs> = {
  melee: MELEE_SONGS, 'smash-remix': REMIX_SONGS, brawl: BRAWL_SONGS, smash4: SMASH4_SONGS, 'smash4-3ds': SMASH4_3DS_SONGS, ultimate: ULTIMATE_SONGS,
};
