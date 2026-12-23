// Traits on an owner's page in a manager season (GET /v1/manager/traits, apps/api/src/services/spirits.ts).

export type { Thing } from './manager';
export interface TraitCopy { id: string; trait: number; name: string; level: number; xp: number; nextAt: number | null }
/** `main`: a copy's id, a trait's number for a new copy, null for none, or left out for one at random. */
export interface TraitPick { fighter: string; main?: string | number | null; extras?: number[] }
export interface TraitList {
  on: boolean; xpPerMatch: number;
  main: Array<{ id: number; name: string; class: number; slots: number; type: string; attack: number; defense: number; effect: string | null; xpAt99: number }>;
  extra: Array<{ id: number; name: string; cost: number; effect: string | null }>;
}
export const fits = (list: TraitList, held: number[], left: number) => (held.length < 3 ? list.extra.filter(s => s.cost <= left && !held.includes(s.id)) : []);
export function pickText(p: TraitPick, list: TraitList, copies: TraitCopy[]) {
  if (p.main === null) return 'no traits';
  if (p.main === undefined) return 'at random';
  const own = copies.find(c => c.id === p.main), name = own ? `${own.name}, level ${own.level}` : `${list.main.find(x => x.id === p.main)?.name ?? 'a trait'}, new`;
  return [name, ...(p.extras ?? []).map(id => list.extra.find(s => s.id === id)?.name ?? 'a trait')].join(' + ') + (p.extras || !list.main.find(x => x.id === (own?.trait ?? p.main))?.slots ? '' : ' + random extra traits');
}
/** What is sent: every fighter, so one set back to random is sent without a trait. */
export const picksOf = (fighters: Array<{ id: string }>, value: TraitPick[]) => fighters.map(f => value.find(p => p.fighter === f.id) ?? { fighter: f.id });
