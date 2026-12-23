// Traits on an owner's page in a manager season (GET /v1/manager/traits, apps/api/src/services/spirits.ts).

import type { TraitType } from '../../api/src/domain/traitTypes';

export type { Thing } from './manager';
export interface TraitCopy { id: string; trait: number; name: string; type: TraitType; level: number; xp: number; nextAt: number | null; /** Only its owner sees it: no match has shown it yet, so it can’t be traded. */ unseen?: true }
/** `main`: a copy's id, a trait's number for a new copy, null for none, or left out for one at random. */
export interface TraitPick { fighter: string; main?: string | number | null; extras?: number[] }
export interface TraitList {
  on: boolean; xpPerMatch: number; /** The prices aren't final. */ testPrices: boolean; startPoints: number; /** The most extra traits, or null. */ limit: number | null; itemLimit: number;
  main: Array<{ id: number; name: string; /** In points. */ price: number; item: boolean; class: number; type: TraitType; attack: number; defense: number; effect: string | null; xpAt99: number }>;
  extra: Array<{ id: number; name: string; /** Below 0 for a negative trait, which gives points. */ price: number; item: boolean; effect: string | null }>;
}
export const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
export const priceText = (price: number, test: boolean) => `${test ? 'test price: ' : ''}${price < 0 ? `gives ${points(-price)}` : points(price)}`;
type Main = TraitList['main'][number];
/** The points left with these traits. */
export const left = (list: TraitList, main: Main, held: number[]) => held.reduce((n, id) => n - (list.extra.find(x => x.id === id)?.price ?? 0), list.startPoints - main.price);
/** The extra traits that can still be added: negative ones, and those the points buy. */
export function fits(list: TraitList, main: Main, held: number[]) {
  if (list.limit !== null && held.length >= list.limit) return [];
  const has = left(list, main, held), items = [main, ...list.extra.filter(x => held.includes(x.id))].filter(x => x.item).length;
  return list.extra.filter(s => !held.includes(s.id) && (s.price < 0 || s.price <= has) && (!s.item || items < list.itemLimit));
}
export function pickText(p: TraitPick, list: TraitList, copies: TraitCopy[]) {
  if (p.main === null) return 'no traits';
  if (p.main === undefined) return 'at random';
  const own = copies.find(c => c.id === p.main), name = own ? `${own.name}, level ${own.level}` : `${list.main.find(x => x.id === p.main)?.name ?? 'a trait'}, new`;
  return [name, ...(p.extras ?? []).map(id => list.extra.find(s => s.id === id)?.name ?? 'a trait')].join(' + ') + (p.extras ? '' : ' + random extra traits');
}
/** What is sent: every fighter, so one set back to random is sent without a trait. */
export const picksOf = (fighters: Array<{ id: string }>, value: TraitPick[]) => fighters.map(f => value.find(p => p.fighter === f.id) ?? { fighter: f.id });
/** How many main traits of each type an owner has, most first. */
export function typesOwned(copies: TraitCopy[]): Array<[TraitType, number]> {
  const n = new Map<TraitType, number>();
  for (const c of copies) if (c.type) n.set(c.type, (n.get(c.type) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
}
