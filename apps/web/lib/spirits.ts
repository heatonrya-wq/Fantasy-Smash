import { FINAL, isOff, NEGATIVES, priceOf } from '../../api/src/domain/traitPoints';
import { effectText, SPIRIT_TYPES, type Spirit } from '../../api/src/domain/spiritCatalog';

export interface SpiritRow {
  id: number; /** Its trait name. */ name: string; primary: boolean; /** Null for an extra trait. */ type: string | null;
  negative: boolean; /** In points, below 0 for a negative trait. Null until the prices are final. */ price: number | null;
  attack: [number, number] | null; defense: [number, number] | null; effect: string | null;
}
/** The spirits on offer and the negative traits, as the Traits page shows them. */
export const spiritRows = (spirits: Iterable<Spirit>, final = FINAL): SpiritRow[] => [...[...spirits].filter(s => s.offered).map((s): SpiritRow => {
  const primary = s.role === 'primary';
  return {
    id: s.id, name: s.trait!, primary, type: primary ? SPIRIT_TYPES[s.type!]! : null, negative: false, price: final ? priceOf(s.id) : null,
    attack: primary ? [s.attack1!, s.attack!] : null, defense: primary ? [s.defense1!, s.defense!] : null,
    effect: s.idle ? 'Does nothing in our matches' : effectText(s),
  };
}), ...[...NEGATIVES.values()].filter(n => !isOff(n.id)).map(n => ({ id: n.id, name: n.trait, primary: false, type: null, negative: true, price: final ? priceOf(n.id) : null, attack: null, defense: null, effect: n.effect }))];
