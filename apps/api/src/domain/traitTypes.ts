// The types of main traits, for the API and the website. In the game a hit does more damage when the attacker's type beats the type of
// the fighter it hits, and less the other way round, whatever the levels (docs/trait-types.md).
export const TRAIT_TYPES = ['neutral', 'attack', 'shield', 'grab'] as const; // in the game's order
export type TraitType = (typeof TRAIT_TYPES)[number];
/** Who each type beats. Neutral beats nobody and nobody beats it. */
export const BEATS: Partial<Record<TraitType, TraitType>> = { attack: 'grab', grab: 'shield', shield: 'attack' };

export interface Matchup { /** A fighter's id or name. */ fighter: string; type: TraitType; /** The opponents it hits harder. */ over: string[] }
/** Both sides of a match: every fighter with a main trait, and the opponents its type beats. */
export function matchups(sides: Array<Array<{ fighter: string; type: TraitType }>>): Matchup[][] {
  return sides.map((side, i) => side.map(f => ({ ...f, over: sides.filter((_, n) => n !== i).flat().filter(o => BEATS[f.type] === o.type).map(o => o.fighter) })));
}
