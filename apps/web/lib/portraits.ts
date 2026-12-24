// The faces of the AI owners' characters (docs/ai-owners.md, Portraits), drawn as SVG: eight animals in one style, four moods each.
// Nothing in them is anybody else's character. The drawing area is 200 by 200, and the square itself cuts off what sticks out.

import { dottie } from './characters/dottie';
import { finley } from './characters/finley';
import { jinx } from './characters/jinx';
import { moth } from './characters/moth';
import { nana } from './characters/nana';
import { quill } from './characters/quill';
import { reef } from './characters/reef';
import { vivienne } from './characters/vivienne';

export const MOODS = ['calm', 'pleased', 'annoyed', 'gloating'] as const;
export type Mood = typeof MOODS[number];

/** By the character's slug: the drawing, and the part of it that is shown when it is small, close to the face. */
const FACES: Record<string, { draw: (mood: string) => string; close: string }> = {
  shark: { draw: finley, close: '26 22 156 156' },
  hoarder: { draw: dottie, close: '22 22 156 156' },
  professor: { draw: quill, close: '34 24 136 136' },
  gambler: { draw: jinx, close: '28 22 142 142' },
  loyalist: { draw: reef, close: '30 10 140 140' },
  grandmother: { draw: nana, close: '28 24 144 144' },
  detective: { draw: moth, close: '26 24 148 148' },
  star: { draw: vivienne, close: '58 14 120 120' },
};

/** The inside of an SVG of `box`, or null when nobody has that slug. `close` is for chat. */
export function portrait(slug: string, mood: Mood = 'calm', close = false): { svg: string; box: string } | null {
  const f = Object.hasOwn(FACES, slug) ? FACES[slug]! : null;
  return f && { svg: f.draw(mood), box: close ? f.close : '0 0 200 200' };
}
