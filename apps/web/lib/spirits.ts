import { NEGATIVES, priceOf } from '../../api/src/domain/spirits';
import { effectText, SPIRIT_TYPES, type Spirit } from '../../api/src/domain/spiritCatalog';

export interface SpiritRow {
  id: number; /** Its trait name. */ name: string; primary: boolean; /** Null for an extra trait. */ type: string | null;
  /** In points. Below 0 for a negative trait, which gives them. */ price: number;
  attack: [number, number] | null; defense: [number, number] | null; effect: string | null;
}
/** The spirits on offer and the negative traits, as the Traits page shows them. */
export const spiritRows = (spirits: Iterable<Spirit>): SpiritRow[] => [...[...spirits].filter(s => s.offered).map((s): SpiritRow => {
  const primary = s.role === 'primary';
  return {
    id: s.id, name: s.trait!, primary, type: primary ? SPIRIT_TYPES[s.type!]! : null, price: priceOf(s.id),
    attack: primary ? [s.attack1!, s.attack!] : null, defense: primary ? [s.defense1!, s.defense!] : null,
    effect: s.idle ? 'Does nothing in our matches' : effectText(s),
  };
}), ...[...NEGATIVES.values()].map(n => ({ id: n.id, name: n.trait, primary: false, type: null, price: priceOf(n.id), attack: null, defense: null, effect: n.effect }))];
