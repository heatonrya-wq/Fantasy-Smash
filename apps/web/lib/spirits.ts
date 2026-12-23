import { effectText, SPIRIT_TYPES, type Spirit } from '../../api/src/domain/spiritCatalog';

export interface SpiritRow {
  id: number; /** Its trait name. */ name: string; primary: boolean; /** Null for a support. */ type: string | null;
  /** A primary's room, or what a support takes. */ slots: number;
  attack: [number, number] | null; defense: [number, number] | null; effect: string | null;
}
/** The spirits on offer, as the Traits page shows them. */
export const spiritRows = (spirits: Iterable<Spirit>): SpiritRow[] => [...spirits].filter(s => s.offered).map(s => {
  const primary = s.role === 'primary';
  return {
    id: s.id, name: s.trait!, primary, type: primary ? SPIRIT_TYPES[s.type!]! : null, slots: primary ? s.slots! : s.cost!,
    attack: primary ? [s.attack1!, s.attack!] : null, defense: primary ? [s.defense1!, s.defense!] : null,
    effect: s.idle ? 'Does nothing in our matches' : effectText(s),
  };
});
