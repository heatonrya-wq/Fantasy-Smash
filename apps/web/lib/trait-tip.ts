// What a trait's card says. The list of traits is large, so pages load a card when it is first opened (app/tips/[kind]/[id]/route.ts).
import { BUNDLES, FINAL, isOff, listedNegative, NEGATIVES, priceOf, waits } from '../../api/src/domain/traitPoints';
import { effectText, SPIRITS } from '../../api/src/domain/spiritCatalog';
import FACTS from './trait-facts.json';
import { TRAIT_TYPES, type TraitType } from '../../api/src/domain/traitTypes';

export type TraitKind = TraitType | 'extra' | 'negative';
export interface TraitTipData { name: string; kind: TraitKind; effect: string | null; /** What it does with its numbers (tools/control/site_points.py). */ facts?: string[]; /** In points, below 0 when it gives them. Null until prices are final. */ price: number | null }
/** Null for a number that is no trait. */
export function traitTip(id: number, final = FINAL): TraitTipData | null {
  const s = SPIRITS.get(id), bad = NEGATIVES.get(id), price = final ? priceOf(id) : null, known = (FACTS as Record<string, string[]>)[id], facts = known && { facts: known }, kind = listedNegative(id) ? 'negative' as const : 'extra' as const;
  if (bad) return { name: bad.trait, kind, effect: isOff(id) ? `${bad.effect}. Not in matches yet` : bad.effect, ...facts, price };
  const whole = BUNDLES.get(id);
  if (whole) return { name: whole.trait, kind, effect: whole.effect, ...facts, price };
  if (!s?.trait) return null;
  return { name: s.trait, kind: s.role === 'primary' ? TRAIT_TYPES[s.type ?? 0]! : kind, effect: waits(s) ? `${effectText(s)}. Not in matches yet` : s.idle ? 'Does nothing in our matches' : effectText(s), ...facts, price };
}
