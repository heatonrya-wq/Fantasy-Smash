// What a trait's card says. The list of traits is large, so pages load a card when it is first opened (app/tips/[kind]/[id]/route.ts).
import { BUNDLES, FINAL, isNegative, isOff, NEGATIVES, priceOf } from '../../api/src/domain/traitPoints';
import { effectText, SPIRITS } from '../../api/src/domain/spiritCatalog';
import { TRAIT_TYPES, type TraitType } from '../../api/src/domain/traitTypes';

export type TraitKind = TraitType | 'extra' | 'negative';
export interface TraitTipData { name: string; kind: TraitKind; effect: string | null; /** In points, below 0 when it gives them. Null until prices are final. */ price: number | null }
/** Null for a number that is no trait. */
export function traitTip(id: number, final = FINAL): TraitTipData | null {
  const s = SPIRITS.get(id), bad = NEGATIVES.get(id), price = final ? priceOf(id) : null, kind = isNegative(id) ? 'negative' as const : 'extra' as const;
  if (bad) return { name: bad.trait, kind, effect: isOff(id) ? `${bad.effect}. Not in matches yet` : bad.effect, price };
  const whole = BUNDLES.get(id);
  if (whole) return { name: whole.trait, kind, effect: whole.effect, price };
  if (!s?.trait) return null;
  return { name: s.trait, kind: s.role === 'primary' ? TRAIT_TYPES[s.type ?? 0]! : kind, effect: s.idle ? 'Does nothing in our matches' : effectText(s), price };
}
