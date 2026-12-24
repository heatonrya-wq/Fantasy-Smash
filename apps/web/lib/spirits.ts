import { BUNDLES, isOff, listedNegative, NEGATIVES, nowOf, ON, priceOf, waits } from '../../api/src/domain/traitPoints';
import { effectText, SPIRIT_TYPES, type Spirit } from '../../api/src/domain/spiritCatalog';

export interface SpiritRow {
  id: number; /** Its trait name. */ name: string; primary: boolean; /** Null for an extra trait. */ type: string | null;
  negative: boolean; /** In points as the trait tests have them now, below 0 when it gives them. */ price: number; /** Nobody can choose it yet. */ off?: true; /** New seasons don't have it. */ old?: true;
  attack: [number, number] | null; defense: [number, number] | null; effect: string | null;
}
const price = (id: number) => nowOf(id) ?? priceOf(id);
/** Whether a trait has its place on the page. Flammable, Afraid of Water and Bad Wiring went into Bad With Elements and have no points of their own. */
const listed = (id: number) => nowOf(id) !== undefined || priceOf(id) !== 0;
/** The spirits on offer, those that wait for something, and every negative trait, as the Traits page shows them. */
export const spiritRows = (spirits: Iterable<Spirit>): SpiritRow[] => [...[...spirits].filter(s => s.offered || waits(s)).map((s): SpiritRow => {
  const primary = s.role === 'primary';
  return {
    id: s.id, name: s.trait!, primary, type: primary ? SPIRIT_TYPES[s.type!]! : null, negative: listedNegative(s.id), price: price(s.id),
    attack: primary ? [s.attack1!, s.attack!] : null, defense: primary ? [s.defense1!, s.defense!] : null,
    effect: s.idle && !waits(s) ? 'Does nothing in our matches' : effectText(s), ...(waits(s) ? { off: true as const } : {}),
  };
}), ...[...BUNDLES.values()].map((b): SpiritRow => ({ id: b.id, name: b.trait, primary: false, type: null, negative: listedNegative(b.id), price: price(b.id), attack: null, defense: null, effect: b.effect })),
...[...NEGATIVES.values()].filter(n => listed(n.id)).map((n): SpiritRow => ({ id: n.id, name: n.trait, primary: false, type: null, negative: listedNegative(n.id), price: price(n.id), attack: null, defense: null, effect: n.effect, ...(isOff(n.id) ? { off: true } : {}) }))].map(r => (ON.has(r.id) ? r : { ...r, old: true }));
