import { FACES } from './faces';
import type { SummonKind } from './types';
import { WHAT_IT_DOES } from './what-it-does';

// Large pictures: a fighter's whole body, and items, Pokémon and Assist Trophy characters. Ultimate only so far.
// public/art/<game>/<kind>/<name>.webp and a small <name>-s.webp, made by tools/runner/ultimate_pictures.py.
// docs/ultimate-pictures.md says where each came from. test/art.test.tsx checks them against the game's lists.

export interface Pictured { slug: string; game?: string; picture_url?: string | null }
/** A fighter's large picture: the admin's own, else their whole body in the game they play in. Null where there is only the head icon. */
export const renderPath = (f: Pictured, small = false) => f.picture_url
  || (f.game === 'ultimate' && FACES.ultimate!.has(f.slug) ? `/art/ultimate/fighters/${f.slug}${small ? '-s' : ''}.webp` : null);

export type ThingKind = 'item' | SummonKind;
const FOLDERS: Record<ThingKind, string> = { item: 'items', pokemon: 'pokemon', assist: 'assist' };
/** "Flies & Hand" and "Kapp'n (Riptide)" -> "flies-hand" and "kappn": pages often have only the name, and admin lists put the owner behind it. */
const fileName = (name: string) => name.replace(/ \(.*$/, '').normalize('NFKD').replace(/[\u0300-\u036f.'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The picture of an item, a Pokémon or an Assist Trophy character, by its name. Null when that game has none here. */
export function thingPath(kind: ThingKind, name: string, game?: string, small = false) {
  const file = fileName(name);
  return game === 'ultimate' && WHAT_IT_DOES[kind][file] ? `/art/ultimate/${FOLDERS[kind]}/${file}${small ? '-s' : ''}.webp` : null;
}

/** One plain sentence on what it does, by its name. Null when that game has none here. */
export const whatItDoes = (kind: ThingKind, name: string, game?: string) => (game === 'ultimate' && WHAT_IT_DOES[kind][fileName(name)]) || null;
