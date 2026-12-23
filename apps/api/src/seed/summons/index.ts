// Pokémon and Assist Trophy characters that teams are dealt, by game (docs/pokemon-assists-plan.md). A game without a list here keeps
// Poké Balls and Assist Trophies as ordinary team items. Add a game only once a real battle has shown its code works, for example
// `import { SUMMONS as melee } from './melee.js'` and `{ melee }` below. Nothing else is needed: the catalog seed and the API's start
// write its list, and its new seasons have them.

import { SUMMONS as brawl } from './brawl.js';
import { SUMMONS as melee } from './melee.js';
import { SUMMONS as smash4 } from './smash4.js';
import { SUMMONS as remix } from './smash-remix.js';
import { SUMMONS as ssb64 } from './ssb64.js';
import { SUMMONS as ultimate } from './ultimate.js';

export type SummonKind = 'pokemon' | 'assist';
/** The game's own number (what the runner is given), its kind, slug and name. */
export type Summon = [number, SummonKind, string, string];

export const SUMMONS: Record<string, Summon[]> = { melee, brawl, smash4, ssb64, 'smash-remix': remix, ultimate };
/** Those that leave items fighters can take, by slug, and everything they can leave. One comes out only in a match with all of it on its list:
 *  nothing off the list ever appears. Ultimate from ssbwiki.com, December 23, 2026; no Pokémon of Ultimate leaves any. The other games haven't been looked through. */
export const BRINGS: Record<string, Record<string, string[]>> = {
  ultimate: {
    'assist-chef-kawasaki': ['food'],
    'assist-shovel-knight': ['food', 'maxim-tomato', 'heart-container'],
    'assist-rodin': ['ray-gun', 'steel-diver', 'super-scope', 'drill', 'beam-sword', 'ore-club'],
    'assist-rathalos': ['smart-bomb', 'bob-omb'],
  },
};
/** The item that brings each kind out, by slug in the games' item lists. */
export const OPENED_BY: Record<SummonKind, string[]> = { pokemon: ['poke-ball', 'pok-ball'], assist: ['assist-trophy'] };
