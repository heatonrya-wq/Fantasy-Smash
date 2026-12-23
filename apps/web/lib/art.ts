import { FACES } from './faces';

// Large pictures: a fighter's whole body, and items, Pokémon and Assist Trophy characters. Ultimate only so far.
// public/art/<game>/<kind>/<name>.webp and a small <name>-s.webp, made by tools/runner/ultimate_pictures.py.
// docs/ultimate-pictures.md says where each came from. test/art.test.tsx checks them against the game's lists.

export interface Pictured { slug: string; game?: string; picture_url?: string | null }
/** A fighter's large picture: the admin's own, else their whole body in the game they play in. Null where there is only the head icon. */
export const renderPath = (f: Pictured, small = false) => f.picture_url
  || (f.game === 'ultimate' && FACES.ultimate!.has(f.slug) ? `/art/ultimate/fighters/${f.slug}${small ? '-s' : ''}.webp` : null);
