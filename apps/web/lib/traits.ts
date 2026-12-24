// Traits on an owner's page in a manager season (GET /v1/manager/traits, apps/api/src/services/spirits.ts).

import type { TraitType } from '../../api/src/domain/traitTypes';
import { isNegative, limitOf, NEGATIVES, paid, PAYMENTS, tenths, type Pay, type Payment, type PayPrices } from '../../api/src/domain/traitPoints';

export type { Thing } from './manager';
export type { Pay };
export interface TraitCopy { id: string; trait: number; name: string; type: TraitType; /** In points. Missing from an older API. */ price?: number; level: number; xp: number; nextAt: number | null; /** Only its owner sees it: no match has shown it yet, so it can’t be traded. */ unseen?: true }
/** `main`: a copy's id, a trait's number for a new copy, null for none, or left out for one at random. `pay`: what the fighter gives up for points. */
export interface TraitPick { fighter: string; main?: string | number | null; extras?: number[]; pay?: Pay }
export interface TraitList {
  on: boolean; xpPerMatch: number; /** The prices aren't final. */ testPrices: boolean; startPoints: number; /** The most extra traits. An older API can send null. */ limit: number | null; itemLimit: number; /** What each step of a payment gives. `max` is left out for levels: the fighter's own set it. Missing from an older API. */ pay?: PayPrices;
  main: Array<{ id: number; name: string; /** In points. */ price: number; item: boolean; class: number; type: TraitType; attack: number; defense: number; effect: string | null; xpAt99: number }>;
  extra: Array<{ id: number; name: string; /** Below 0 when it gives points. */ price: number; item: boolean; effect: string | null;
    /** Traits it can't be with, main ones too: it covers them, they cover it, or one takes away what the other does. */ not?: Array<{ id: number; why: 'covers' | 'covered' | 'opposite' }>; /** The ways to attack it takes away. */ stops?: string[] }>;
  /** Every way to attack. */ attacks?: string[];
}
export const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
/** What a trait does to a fighter's points, always with its verb: a number alone was read the wrong way round. */
export const priceText = (price: number) => (price < 0 ? `gives ${points(-price)}` : price ? `costs ${points(price)}` : points(0));
type Main = TraitList['main'][number];
/** The points left with these traits. */
export const left = (list: TraitList, main: Main, held: number[], pay?: Pay, level?: number) => tenths(held.reduce((n, id) => n - (list.extra.find(x => x.id === id)?.price ?? 0), list.startPoints + paid(pay, list.pay, level) - main.price));
/** The extra traits that can still be added: negative ones, and those the points buy. */
export function fits(list: TraitList, main: Main, held: number[], pay?: Pay, level?: number) {
  if (held.length >= limitOf(list.limit)) return [];
  const has = left(list, main, held, pay, level), items = [main, ...list.extra.filter(x => held.includes(x.id))].filter(x => x.item).length;
  return list.extra.filter(s => !held.includes(s.id) && (s.price < 0 || s.price <= has) && (!s.item || items < list.itemLimit) && !barred(list, main, held, s));
}
type Extra = TraitList['extra'][number];
/** Which side of the form a trait stands on. */
export const givesPoints = (x: { id: number; price: number }) => isNegative(x.id, x.price);
/** Why an extra trait can't join what a fighter has, or null. */
export function barred(list: TraitList, main: Main, held: number[], s: Extra): string | null {
  const clash = s.not?.find(x => x.id === main.id || held.includes(x.id));
  if (clash) {
    const name = clash.id === main.id ? main.name : list.extra.find(x => x.id === clash.id)?.name ?? 'another trait';
    return clash.why === 'covered' ? `already part of ${name}` : clash.why === 'covers' ? `already includes ${name}` : s.price < 0 ? `${name} cancels it` : `cancels ${name}`;
  }
  const stopped = new Set([...held.flatMap(id => list.extra.find(x => x.id === id)?.stops ?? []), ...(s.stops ?? [])]);
  return s.stops?.length && list.attacks?.length && list.attacks.every(a => stopped.has(a)) ? 'no attacks would be left' : null;
}
const SAYS: Record<Payment, (n: number, level?: number) => string> = {
  levels: (n, level) => (level ? `plays at level ${Math.max(1, level - n)} instead of ${level}` : `${n} CPU ${n === 1 ? 'level' : 'levels'} lower`),
  percent: n => `starts every stock at ${n}%`, launched: n => `launched ${n}% further`, stocks: n => `${n} ${n === 1 ? 'stock' : 'stocks'} fewer`,
};
/** What a fighter gives up, in words. */
export const payText = (pay: Pay | undefined, level?: number) => PAYMENTS.flatMap(k => (pay?.[k] ? [SAYS[k](pay[k]!, level)] : []));
/** Everything a fighter loses by its choices, negative traits too, each to go after its name: "jumps less high". */
export const losses = (p: TraitPick, list: TraitList, level?: number) => [
  ...payText(p.pay, level).map(x => (/^\d/.test(x) ? `has ${x}` : x.startsWith('launched') ? `is ${x}` : x)),
  ...(p.extras ?? []).flatMap(id => { const s = list.extra.find(x => x.id === id && x.price < 0); return s ? [s.effect && NEGATIVES.has(id) ? s.effect.replace(/^Easier/, 'is easier').replace(/^./, c => c.toLowerCase()) : `has ${s.name}`] : []; }),
];
/** Every amount of a payment, none first, with the words for a list. */
export function payChoices(k: Payment, list: TraitList, level: number, stocks = list.pay?.stocks.max ?? 0) {
  if (!list.pay) return [];
  const { step } = list.pay[k], most = k === 'levels' ? level - 1 : k === 'stocks' ? stocks : list.pay[k].max!;
  const says = { levels: (n: number) => `${level - n}`, percent: (n: number) => `${n}%`, launched: (n: number) => (n ? `${n}%` : 'No'), stocks: (n: number) => (n ? `${n} fewer` : 'All') }[k];
  return Array.from({ length: Math.floor(most / step) + 1 }, (_, i) => ({ value: i * step, text: says(i * step) + (i ? ` · ${priceText(-paid({ [k]: i * step }, list.pay, level))}` : '') }));
}
export function pickText(p: TraitPick, list: TraitList, copies: TraitCopy[]) {
  if (p.main === null) return 'no traits';
  if (p.main === undefined) return 'at random';
  const own = copies.find(c => c.id === p.main), name = own ? `${own.name}, level ${own.level}` : `${list.main.find(x => x.id === p.main)?.name ?? 'a trait'}, new`;
  return [name, ...(p.extras ?? []).map(id => list.extra.find(s => s.id === id)?.name ?? 'a trait')].join(' + ') + (p.extras ? '' : ' + random extra traits') + payText(p.pay).map(x => `, ${x}`).join('');
}
/** What is sent: every fighter, so one set back to random is sent without a trait. */
export const picksOf = (fighters: Array<{ id: string }>, value: TraitPick[]) => fighters.map(f => value.find(p => p.fighter === f.id) ?? { fighter: f.id });
/** How many main traits of each type an owner has, most first. */
export function typesOwned(copies: TraitCopy[]): Array<[TraitType, number]> {
  const n = new Map<TraitType, number>();
  for (const c of copies) if (c.type) n.set(c.type, (n.get(c.type) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
}
