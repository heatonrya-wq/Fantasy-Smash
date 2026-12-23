// Which traits an owner can't put on one fighter together, from traitPairs.json. For owners only: the trait tests deal traits freely.

import pairs from './traitPairs.json' with { type: 'json' };
import { SPIRITS } from './spiritCatalog.js';
import { BEFORE, BUNDLES, NEGATIVES } from './traitPoints.js';

/** Why the other trait stays out: this one covers it, it covers this one, or one takes away what the other does. */
export type Why = 'covers' | 'covered' | 'opposite';
const byName = new Map<string, number[]>();
for (const [name, id] of [...[...NEGATIVES.values(), ...BUNDLES.values()].map(n => [n.trait, n.id] as const), ...[...SPIRITS.values()].filter(s => s.offered || BEFORE.has(s.id)).flatMap(s => [[s.trait!, s.id], [`= ${s.effect}`, s.id]] as Array<[string, number]>)]) byName.set(name, [...(byName.get(name) ?? []), id]);
const idsOf = (name: string) => byName.get(name) ?? [];
/** Names in the file that no trait has and that aren't announced either: a slip, or a trait that was renamed. */
export const UNKNOWN = [...new Set([pairs.covers, pairs.opposites, pairs.without].flatMap(t => Object.entries(t).flatMap(([a, b]) => [a, ...(t === pairs.without ? [] : b)])))].filter(n => !idsOf(n).length && !(pairs.coming as string[]).includes(n));

const AGAINST = new Map<number, Map<number, Why>>();
const put = (a: number, b: number, why: Why) => { if (!AGAINST.has(a)) AGAINST.set(a, new Map()); if (!AGAINST.get(a)!.has(b)) AGAINST.get(a)!.set(b, why); };
for (const [name, others] of Object.entries<string[]>(pairs.covers)) for (const a of idsOf(name)) for (const b of others.flatMap(idsOf)) { put(a, b, 'covers'); put(b, a, 'covered'); }
for (const [name, others] of Object.entries<string[]>(pairs.opposites)) for (const a of idsOf(name)) for (const b of others.flatMap(idsOf)) { put(a, b, 'opposite'); put(b, a, 'opposite'); }
/** The traits that can't be with this one. */
export const against = (id: number): Array<{ id: number; why: Why }> => [...AGAINST.get(id) ?? []].map(([other, why]) => ({ id: other, why }));

/** Every way to attack, and those a trait takes away. */
export const ATTACKS: string[] = pairs.attacks;
const WITHOUT = new Map(Object.entries<string[]>(pairs.without).flatMap(([name, ways]) => idsOf(name).map(id => [id, ways] as const)));
export const takesAttacks = (id: number): string[] => WITHOUT.get(id) ?? [];
const noAttack = (ids: number[]) => ATTACKS.every(way => ids.some(id => takesAttacks(id).includes(way)));

/** Whether a trait can join these, which go together already. */
export const joins = (held: number[], id: number): boolean => { const not = AGAINST.get(id); return !(not && held.some(h => not.has(h))) && !(WITHOUT.has(id) && noAttack([...held, id])); };
/** What is wrong with these traits on one fighter, or null. */
export const together = (ids: number[]): 'traits_clash' | 'no_attack_left' | null =>
  ids.some((a, i) => ids.slice(i + 1).some(b => AGAINST.get(a)?.has(b))) ? 'traits_clash' : noAttack(ids) ? 'no_attack_left' : null;
