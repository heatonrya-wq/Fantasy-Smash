// The types of main traits, for the API and the website. In the game a hit does more damage when the attacker's type beats the type of
// the fighter it hits, and less the other way round, whatever the levels (docs/trait-types.md).
export const TRAIT_TYPES = ['neutral', 'attack', 'shield', 'grab'] as const; // in the order of the game's menus; its battles count grab before shield
export type TraitType = (typeof TRAIT_TYPES)[number];
/** Who each type beats. Neutral beats nobody and nobody beats it. */
export const BEATS: Partial<Record<TraitType, TraitType>> = { attack: 'grab', grab: 'shield', shield: 'attack' };

export interface Matchup { /** A fighter's id or name. */ fighter: string; type: TraitType; /** The opponents it hits harder. */ over: string[]; /** Those it hits weaker. */ under: string[] }
/** Both sides of a match: every fighter with a main trait, and the opponents its type beats. */
export function matchups(sides: Array<Array<{ fighter: string; type: TraitType }>>): Matchup[][] {
  return sides.map((side, i) => side.map(f => {
    const others = sides.filter((_, n) => n !== i).flat(), names = (is: (o: TraitType) => boolean) => others.filter(o => is(o.type)).map(o => o.fighter);
    return { ...f, over: names(o => BEATS[f.type] === o), under: names(o => BEATS[o] === f.type) };
  }));
}
/** The type that beats this one. */
export const beatenBy = (type: TraitType) => TRAIT_TYPES.find(t => BEATS[t] === type) ?? null;

/** What the game does to a hit's damage, in percent. Measured in our matches (tools/runner/type_check.py). */
export const HITS = { harder: 30, weaker: 15 };
export const SHOW_NUMBERS: boolean = true;
export const harder = (numbers = SHOW_NUMBERS) => (numbers ? `${HITS.harder}% harder` : 'harder'), weaker = (numbers = SHOW_NUMBERS) => (numbers ? `${HITS.weaker}% weaker` : 'weaker');

const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
/** One fighter's matchups in words: "Hits Roy harder, and Mario weaker". Null when its type changes nothing. */
export function edgeText(m: Pick<Matchup, 'over' | 'under'>, numbers = SHOW_NUMBERS) {
  const says = [m.over.length ? `${and(m.over)} ${harder(numbers)}` : '', m.under.length ? `${and(m.under)} ${weaker(numbers)}` : ''].filter(Boolean);
  return says.length ? `Hits ${says.join(', and ')}` : null;
}
