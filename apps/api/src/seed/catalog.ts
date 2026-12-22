// Game catalogs. Melee IDs are the in-game external IDs Slippi uses (characterId, stageId).

import type { Db } from '../db.js';
import { MoveId, moves } from '@slippi/slippi-js/node';
import { V1_SET_WIN_BONUS, V1_WEIGHTS } from '../domain/scoring.js';
import { REMIX_CHARACTERS, REMIX_ITEMS, REMIX_STAGES } from './remixCatalog.js';
import { SSB64_CHARACTERS, SSB64_ITEMS, SSB64_STAGES } from './ssb64Catalog.js';
import { BRAWL_CHARACTERS, BRAWL_ITEMS, BRAWL_STAGES } from './brawlCatalog.js';
import { PROJECT_M_CHARACTERS, PROJECT_M_ITEMS, PROJECT_M_STAGES } from './projectMCatalog.js';
import { SMASH4_CHARACTERS, SMASH4_ITEMS, SMASH4_STAGES } from './sm4shCatalog.js';
import { SMASH4_3DS_CHARACTERS, SMASH4_3DS_ITEMS, SMASH4_3DS_STAGES } from './sm4sh3dsCatalog.js';
import { ULTIMATE_CHARACTERS, ULTIMATE_ITEMS, ULTIMATE_STAGES } from './ultimateCatalog.js';

export const GAMES = [
  { id: 'melee', name: 'Super Smash Bros. Melee', runtime: 'slippi-dolphin', level_min: 1, level_max: 9 },
  { id: 'ssb64', name: 'Super Smash Bros.', runtime: 'mupen64plus', level_min: 1, level_max: 9 },
  { id: 'smash-remix', name: 'Smash Remix', runtime: 'bizhawk', level_min: 1, level_max: 9 },
  { id: 'brawl', name: 'Super Smash Bros. Brawl', runtime: 'dolphin', level_min: 1, level_max: 9 },
  { id: 'project-m', name: 'Project M', runtime: 'dolphin', level_min: 1, level_max: 9 },
  { id: 'smash4', name: 'Super Smash Bros. for Wii U', runtime: 'cemu', level_min: 1, level_max: 9 },
  { id: 'smash4-3ds', name: 'Super Smash Bros. for Nintendo 3DS', runtime: 'azahar', level_min: 1, level_max: 9 },
  { id: 'ultimate', name: 'Super Smash Bros. Ultimate', runtime: 'switch-emu', level_min: 1, level_max: 9 },
];

export const MELEE_CHARACTERS: Array<[number, string, string]> = [
  [0, 'captain-falcon', 'Captain Falcon'], [1, 'donkey-kong', 'Donkey Kong'], [2, 'fox', 'Fox'], [3, 'mr-game-and-watch', 'Mr. Game & Watch'],
  [4, 'kirby', 'Kirby'], [5, 'bowser', 'Bowser'], [6, 'link', 'Link'], [7, 'luigi', 'Luigi'], [8, 'mario', 'Mario'], [9, 'marth', 'Marth'],
  [10, 'mewtwo', 'Mewtwo'], [11, 'ness', 'Ness'], [12, 'peach', 'Peach'], [13, 'pikachu', 'Pikachu'], [14, 'ice-climbers', 'Ice Climbers'],
  [15, 'jigglypuff', 'Jigglypuff'], [16, 'samus', 'Samus'], [17, 'yoshi', 'Yoshi'], [18, 'zelda', 'Zelda'], [19, 'sheik', 'Sheik'],
  [20, 'falco', 'Falco'], [21, 'young-link', 'Young Link'], [22, 'dr-mario', 'Dr. Mario'], [23, 'roy', 'Roy'], [24, 'pichu', 'Pichu'],
  [25, 'ganondorf', 'Ganondorf'],
];

export const MELEE_STAGES: Array<[number, string, string, boolean]> = [
  [2, 'fountain-of-dreams', 'Fountain of Dreams', false], [3, 'pokemon-stadium', 'Pokémon Stadium', true],
  [4, 'princess-peachs-castle', "Princess Peach's Castle", true], [5, 'kongo-jungle', 'Kongo Jungle', true], [6, 'brinstar', 'Brinstar', true],
  [7, 'corneria', 'Corneria', true], [8, 'yoshis-story', "Yoshi's Story", false], [9, 'onett', 'Onett', true], [10, 'mute-city', 'Mute City', true],
  [11, 'rainbow-cruise', 'Rainbow Cruise', true], [12, 'jungle-japes', 'Jungle Japes', true], [13, 'great-bay', 'Great Bay', true],
  [14, 'hyrule-temple', 'Temple', false], [15, 'brinstar-depths', 'Brinstar Depths', true], [16, 'yoshis-island', "Yoshi's Island", true],
  [17, 'green-greens', 'Green Greens', true], [18, 'fourside', 'Fourside', true], [19, 'mushroom-kingdom', 'Mushroom Kingdom', true],
  [20, 'mushroom-kingdom-ii', 'Mushroom Kingdom II', true], [22, 'venom', 'Venom', true], [23, 'poke-floats', 'Poké Floats', true],
  [24, 'big-blue', 'Big Blue', true], [25, 'icicle-mountain', 'Icicle Mountain', true], [27, 'flat-zone', 'Flat Zone', true],
  [28, 'dream-land-n64', 'Dream Land N64', false], [29, 'yoshis-island-n64', "Yoshi's Island N64", false],
  [30, 'kongo-jungle-n64', 'Kongo Jungle N64', false], [31, 'battlefield', 'Battlefield', false], [32, 'final-destination', 'Final Destination', false],
];

/**
 * Home stages by theme: the first two are the fighter's own. The others step in when a teammate already brings one of them.
 * Every stage is in someone's first two, so every stage stays in use however fighters are paired.
 */
export const MELEE_HOME_STAGES: Record<string, string[]> = {
  'captain-falcon': ['mute-city', 'big-blue', 'final-destination', 'fourside'],
  'donkey-kong': ['kongo-jungle', 'jungle-japes', 'kongo-jungle-n64', 'green-greens'],
  'fox': ['corneria', 'venom', 'battlefield', 'final-destination'],
  'mr-game-and-watch': ['flat-zone', 'kongo-jungle-n64', 'mushroom-kingdom', 'icicle-mountain'],
  'kirby': ['green-greens', 'fountain-of-dreams', 'dream-land-n64', 'yoshis-story'],
  'bowser': ['princess-peachs-castle', 'brinstar-depths', 'mushroom-kingdom', 'final-destination'],
  'link': ['hyrule-temple', 'great-bay', 'battlefield', 'jungle-japes'],
  'luigi': ['mushroom-kingdom-ii', 'rainbow-cruise', 'mushroom-kingdom', 'princess-peachs-castle'],
  'mario': ['mushroom-kingdom', 'rainbow-cruise', 'princess-peachs-castle', 'mushroom-kingdom-ii'],
  'marth': ['battlefield', 'princess-peachs-castle', 'hyrule-temple', 'final-destination'],
  'mewtwo': ['final-destination', 'pokemon-stadium', 'poke-floats', 'venom'],
  'ness': ['onett', 'fourside', 'fountain-of-dreams', 'flat-zone'],
  'peach': ['princess-peachs-castle', 'mushroom-kingdom-ii', 'rainbow-cruise', 'mushroom-kingdom'],
  'pikachu': ['pokemon-stadium', 'poke-floats', 'dream-land-n64', 'onett'],
  'ice-climbers': ['icicle-mountain', 'flat-zone', 'mushroom-kingdom', 'kongo-jungle-n64'],
  'jigglypuff': ['poke-floats', 'dream-land-n64', 'pokemon-stadium', 'fountain-of-dreams'],
  'samus': ['brinstar', 'brinstar-depths', 'venom', 'big-blue'],
  'yoshi': ['yoshis-island', 'yoshis-island-n64', 'yoshis-story', 'rainbow-cruise'],
  'zelda': ['hyrule-temple', 'fountain-of-dreams', 'great-bay', 'princess-peachs-castle'],
  'sheik': ['hyrule-temple', 'fourside', 'great-bay', 'battlefield'],
  'falco': ['corneria', 'venom', 'big-blue', 'mute-city'],
  'young-link': ['great-bay', 'hyrule-temple', 'yoshis-story', 'green-greens'],
  'dr-mario': ['mushroom-kingdom', 'flat-zone', 'mushroom-kingdom-ii', 'rainbow-cruise'],
  'roy': ['battlefield', 'brinstar-depths', 'hyrule-temple', 'final-destination'],
  'pichu': ['yoshis-story', 'pokemon-stadium', 'poke-floats', 'onett'],
  'ganondorf': ['hyrule-temple', 'final-destination', 'brinstar-depths', 'venom'],
};

/** Two home stages for each partner, four different ones in all. */
export function homeStages(first: string, second: string): [string[], string[]] {
  const a = MELEE_HOME_STAGES[first].slice(0, 2);
  const b = MELEE_HOME_STAGES[second].filter(stage => !a.includes(stage)).slice(0, 2);
  return [a, b];
}

// Item switch items with their in-game item IDs (the bit numbers of the item switch; see tools/runner/match_codes.py).
export const MELEE_ITEMS: Array<[number, string]> = [
  [12, 'Beam Sword'], [11, 'Home-Run Bat'], [24, 'Fan'], [22, 'Star Rod'], [23, "Lip's Stick"], [16, 'Ray Gun'], [25, 'Fire Flower'],
  [21, 'Super Scope'], [14, 'Green Shell'], [15, 'Red Shell'], [7, 'Mr. Saturn'], [6, 'Bob-omb'], [19, 'Motion-Sensor Bomb'], [17, 'Freezie'],
  [4, 'Party Ball'], [5, 'Barrel Cannon'], [28, 'Hammer'], [34, 'Poké Ball'], [8, 'Heart Container'], [9, 'Maxim Tomato'], [29, 'Warp Star'],
  [26, 'Super Mushroom'], [27, 'Poison Mushroom'], [10, 'Starman'], [31, 'Bunny Hood'], [32, 'Metal Box'], [33, 'Cloaking Device'],
  [30, 'Screw Attack'], [18, 'Food'], [20, 'Flipper'],
];

export const STAT_DEFINITIONS: Array<[string, string]> = [
  ['kos', 'KOs'], ['ko_assists', 'KO assists'], ['stocks_lost', 'Stocks lost'], ['sds', 'Self-destructs'], ['team_kills', 'Team-kills'],
  ['stocks_remaining', 'Stocks left'], ['damage_dealt', 'Damage to opponents'], ['damage_to_partner', 'Damage to partner'],
  ['spike_kos', 'Spike/meteor KOs'], ['item_kos', 'Item KOs'], ['last_standing', 'Last fighter standing'], ['game_win', 'Game win'],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function seedCatalog(db: Db) {
  for (const g of GAMES) {
    await db.query(`insert into games (id, name, runtime, level_min, level_max) values ($1,$2,$3,$4,$5) on conflict (id) do nothing`,
      [g.id, g.name, g.runtime, g.level_min, g.level_max]);
  }
  for (const [id, s, name] of MELEE_CHARACTERS) {
    await db.query(`insert into characters (game_id, slug, name, internal_id) values ('melee',$1,$2,$3) on conflict (game_id, slug) do nothing`, [s, name, id]);
  }
  for (const [id, s, name, hazards] of MELEE_STAGES) {
    await db.query(`insert into stages (game_id, slug, name, internal_id, has_hazards) values ('melee',$1,$2,$3,$4) on conflict (game_id, slug) do nothing`, [s, name, id, hazards]);
  }
  for (const [id, name] of MELEE_ITEMS) {
    await db.query(`insert into items (game_id, slug, name, internal_id) values ('melee',$1,$2,$3)
      on conflict (game_id, slug) do update set internal_id = excluded.internal_id`, [slug(name), name, id]);
  }
  // Smash Remix: the league pool of 39 fighters, Remix's tournament-legal stages and every item a match can list.
  for (const [id, s, name] of REMIX_CHARACTERS) {
    await db.query(`insert into characters (game_id, slug, name, internal_id) values ('smash-remix',$1,$2,$3) on conflict (game_id, slug) do nothing`, [s, name, id]);
  }
  for (const [id, s, name] of REMIX_STAGES) {
    await db.query(`insert into stages (game_id, slug, name, internal_id) values ('smash-remix',$1,$2,$3) on conflict (game_id, slug) do nothing`, [s, name, id]);
  }
  for (const [id, s, name] of REMIX_ITEMS) {
    await db.query(`insert into items (game_id, slug, name, internal_id) values ('smash-remix',$1,$2,$3)
      on conflict (game_id, slug) do update set internal_id = excluded.internal_id`, [s, name, id]);
  }
  // Plain Smash 64 (12 fighters): known to the site, though Melee's 13-team season needs more fighters than it has.
  // Brawl: the 39-fighter league pool, all 41 stages and every item a match can list (the Smash Ball is in every match).
  // Project M: 39 of its 41 fighters, the 41 arenas on its stage select and Brawl's items.
  // Smash 4 for Wii U: the 39-fighter league pool, all 40 stages and the item switch without the Container cell.
  // Smash 4 for 3DS: the Wii U league's 39 fighters, all 28 stages and its item switch without the Containers cell.
  // Ultimate: 96 fighters (the 89 plus seven named Mii builds), all 115 VS stages and the item switch without containers.
  for (const [game, chars, stages, items] of [['ssb64', SSB64_CHARACTERS, SSB64_STAGES, SSB64_ITEMS], ['brawl', BRAWL_CHARACTERS, BRAWL_STAGES, BRAWL_ITEMS],
    ['project-m', PROJECT_M_CHARACTERS, PROJECT_M_STAGES, PROJECT_M_ITEMS], ['smash4', SMASH4_CHARACTERS, SMASH4_STAGES, SMASH4_ITEMS],
    ['smash4-3ds', SMASH4_3DS_CHARACTERS, SMASH4_3DS_STAGES, SMASH4_3DS_ITEMS], ['ultimate', ULTIMATE_CHARACTERS, ULTIMATE_STAGES, ULTIMATE_ITEMS]] as const) {
    // A fighter keeps its slug when renamed (the Ultimate catalog's SLUGS), so the new name replaces the old one.
    for (const [id, s, name] of chars) await db.query(`insert into characters (game_id, slug, name, internal_id) values ($1,$2,$3,$4)
      on conflict (game_id, slug) do update set name = excluded.name`, [game, s, name, id]);
    for (const [id, s, name] of stages) await db.query(`insert into stages (game_id, slug, name, internal_id) values ($1,$2,$3,$4) on conflict (game_id, slug) do nothing`, [game, s, name, id]);
    for (const [id, s, name] of items) await db.query(`insert into items (game_id, slug, name, internal_id) values ($1,$2,$3,$4)
      on conflict (game_id, slug) do update set internal_id = excluded.internal_id`, [game, s, name, id]);
  }
  const knownMoves = Object.values(MoveId)
    .filter((id): id is MoveId => typeof id === 'number')
    .map(id => moves.getMoveInfo(id))
    .filter(move => move.id !== moves.UnknownMove.id);
  await db.query(`insert into moves (game_id, internal_id, name)
    select 'melee', id, name from jsonb_to_recordset($1::jsonb) as move(id integer, name text)
    on conflict (game_id, internal_id) do nothing`, [JSON.stringify(knownMoves)]);
  for (const [key, name] of STAT_DEFINITIONS) {
    await db.query(`insert into stat_definitions (key, game_id, name) values ($1, null, $2) on conflict do nothing`, [key, name]);
  }
  const existing = await db.query(`select id from scoring_rulesets where name = 'v1' and version = 1`);
  if (!existing.rowCount) {
    await db.query(`insert into scoring_rulesets (game_id, name, version, weights, set_win_bonus) values (null, 'v1', 1, $1, $2)`, [V1_WEIGHTS, V1_SET_WIN_BONUS]);
  }
}
