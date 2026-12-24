// Writes tools/control/site_tips.json: what the site says about items, Pokémon, Assist Trophies, stages and traits, for the trait page of the
// match PC, which has no website to ask. Run it after changing one of those texts, from apps/web: node --import tsx scripts/trait-page-tips.ts
// test/trait-page-tips.test.ts fails while the two differ.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SPIRITS } from '../../api/src/domain/spiritCatalog';
import { BUNDLES, NEGATIVES } from '../../api/src/domain/traitPoints';
import { BEATS, beatenBy, harder, weaker, type TraitType } from '../../api/src/domain/traitTypes';
import { STAGE_LINES } from '../lib/stages';
import { traitTip } from '../lib/trait-tip';
import { WHAT_IT_DOES } from '../lib/what-it-does';

export const FILE = new URL('../../../tools/control/site_tips.json', import.meta.url);

/** `does`: what it does, or null for attack and defense only. `stats`: attack and defense at level 1, then at 99. */
interface Trait { kind: string; does: string | null; stats?: number[] }
function trait(id: number): Trait | null {
  const bad = NEGATIVES.get(id), s = SPIRITS.get(id), tip = traitTip(id);
  if (!tip) return null;
  // The site adds "Not in matches yet" to some traits. On the trait page they are in matches.
  return { kind: tip.kind, does: bad ? bad.effect : tip.effect?.replace(/\. Not in matches yet$/, '') ?? null, ...(!bad && s?.role === 'primary' ? { stats: [s.attack1!, s.defense1!, s.attack!, s.defense!] } : {}) };
}

export function text() {
  const types = Object.fromEntries((Object.keys(BEATS) as TraitType[]).map(t => [t, `Hits ${BEATS[t]} traits ${harder()} and ${beatenBy(t)} traits ${weaker()}.`]));
  const ids = [...new Set([...SPIRITS.keys(), ...NEGATIVES.keys(), ...BUNDLES.keys()])].sort((a, b) => a - b);
  const traits = Object.fromEntries(ids.flatMap(id => { const t = trait(id); return t ? [[id, t]] : []; }));
  const parts: Record<string, Record<string, unknown>> = { ...WHAT_IT_DOES, stage: STAGE_LINES.ultimate!, types, traits };
  const lines = (part: Record<string, unknown>) => Object.entries(part).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
  return `{\n${Object.entries(parts).map(([k, part]) => ` ${JSON.stringify(k)}: {\n${lines(part)}\n }`).join(',\n')}\n}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) writeFileSync(FILE, text());
