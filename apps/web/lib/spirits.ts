// Spirits on an owner's page in a manager season (GET /v1/manager/spirits, apps/api/src/services/spirits.ts).

export type { Thing } from './manager';
export interface SpiritCopy { id: string; spirit: number; name: string; level: number; xp: number; nextAt: number | null }
/** `spirit`: a copy's id, a spirit's number for a new copy, null for none, or left out for one at random. */
export interface SpiritPick { fighter: string; spirit?: string | number | null; supports?: number[] }
export interface SpiritList {
  on: boolean; xpPerMatch: number;
  primaries: Array<{ id: number; name: string; class: number; slots: number; type: string; attack: number; defense: number; effect: string | null; xpAt99: number }>;
  supports: Array<{ id: number; name: string; cost: number; effect: string | null }>;
}
export const fits = (list: SpiritList, held: number[], left: number) => (held.length < 3 ? list.supports.filter(s => s.cost <= left && !held.includes(s.id)) : []);
export function pickText(p: SpiritPick, list: SpiritList, copies: SpiritCopy[]) {
  if (p.spirit === null) return 'no traits';
  if (p.spirit === undefined) return 'at random';
  const own = copies.find(c => c.id === p.spirit), name = own ? `${own.name}, level ${own.level}` : `${list.primaries.find(x => x.id === p.spirit)?.name ?? 'a trait'}, new`;
  return [name, ...(p.supports ?? []).map(id => list.supports.find(s => s.id === id)?.name ?? 'a trait')].join(' + ') + (p.supports || !list.primaries.find(x => x.id === (own?.spirit ?? p.spirit))?.slots ? '' : ' + random extra traits');
}
/** What is sent: every fighter, so one set back to random is sent without a spirit. */
export const picksOf = (fighters: Array<{ id: string }>, value: SpiritPick[]) => fighters.map(f => value.find(p => p.fighter === f.id) ?? { fighter: f.id });
