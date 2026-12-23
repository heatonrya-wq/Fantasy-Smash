// Ultimate's spirits in a manager season (docs/manager-mode.md, step M.8). Only rules here, no database.

import { SPIRITS, type Spirit } from './spiritCatalog.js';

export { SPIRITS, type Spirit };
export const MAX_LEVEL = 99, MAX_SUPPORTS = 3;

/** How much more XP each level takes than the one before, by class: the game's own numbers. */
const STEP: Record<number, number> = { 1: 1.03, 2: 1.035, 3: 1.04, 4: 1.04 };
/** The XP a primary has gathered in all when it reaches a level. */
export function xpNeeded(id: number, level: number) {
  const s = SPIRITS.get(id)!, r = STEP[s.class]!;
  return Math.round(s.xp! * (r ** (Math.min(Math.max(level, 1), MAX_LEVEL) - 1) - 1) / (r ** (MAX_LEVEL - 1) - 1));
}
export function levelAt(id: number, xp: number) {
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpNeeded(id, level + 1)) level++;
  return level;
}

/** Those a season has. One that brings an item needs that item on the season's list. */
export const usableSpirits = (itemNumbers: Set<number>) => new Set([...SPIRITS.values()].filter(s => s.offered && (typeof s.needs !== 'number' || itemNumbers.has(s.needs))).map(s => s.id));

/** What a fighter holds, in the words people and Claude owners see: a main trait and extra traits. `main`: a copy's id, a trait's number for a new copy, or null for none. Left out, it is drawn, and so are `extras`. */
export interface Pick { fighter: string; main?: string | number | null; extras?: number[] }
/** An owner's copies by id, with each one's spirit, and what the season has. */
export interface OwnedSpirits { copies: Record<string, number>; usable: Set<number> }
const numberOf = (p: Pick, o: OwnedSpirits) => (typeof p.main === 'string' ? (Object.hasOwn(o.copies, p.main) ? o.copies[p.main] : undefined) : p.main ?? undefined);

/** Why a fighter can't hold this, or null. */
export function pickProblem(p: Pick, o: OwnedSpirits): string | null {
  const { main: spirit, extras: supports } = p;
  if (supports !== undefined && (!Array.isArray(supports) || !supports.every(Number.isInteger))) return 'bad_trait';
  if (spirit === undefined || spirit === null) return supports?.length ? 'needs_a_main' : null;
  if (typeof spirit !== 'string' && !Number.isInteger(spirit)) return 'bad_trait';
  const id = numberOf(p, o);
  if (typeof spirit === 'string' && id === undefined) return 'not_yours';
  const s = SPIRITS.get(id!);
  if (!s || s.role !== 'primary' || !o.usable.has(s.id)) return 'bad_trait';
  if (!supports) return null;
  if (new Set(supports).size !== supports.length) return 'used_twice';
  if (!supports.every(x => o.usable.has(x) && SPIRITS.get(x)!.role === 'support')) return 'bad_trait';
  return supports.length > MAX_SUPPORTS || supports.reduce((n, x) => n + SPIRITS.get(x)!.cost!, 0) > s.slots! ? 'no_slots' : null;
}

/** Settles what every one of these fighters holds: what was picked, then the owner's own copies, then new ones, all at random. */
export function drawSpirits(picks: Pick[], fighters: string[], o: OwnedSpirits, rand: () => number): Pick[] {
  const any = <T>(list: T[]) => list[Math.floor(rand() * list.length)], used = new Set(picks.flatMap(p => (typeof p.main === 'string' ? [p.main] : [])));
  const all = [...o.usable].map(id => SPIRITS.get(id)!), primaries = all.filter(s => s.role === 'primary'), supports = all.filter(s => s.role === 'support');
  return fighters.map(fighter => {
    const p = picks.find(x => x.fighter === fighter) ?? { fighter };
    let { main: spirit } = p;
    if (spirit === null) return { fighter, main: spirit };
    if (spirit === undefined) {
      spirit = any(Object.keys(o.copies).filter(c => !used.has(c) && o.usable.has(o.copies[c]!))) ?? any(primaries)?.id;
      if (spirit === undefined) return { fighter, main: null };
      if (typeof spirit === 'string') used.add(spirit);
    }
    if (p.extras) return { fighter, main: spirit, extras: p.extras };
    const held: number[] = [];
    for (let left = SPIRITS.get(numberOf({ fighter, main: spirit }, o)!)!.slots!; left > 0 && held.length < MAX_SUPPORTS;) {
      const s = any(supports.filter(x => x.cost! <= left && !held.includes(x.id)));
      if (!s) break;
      held.push(s.id); left -= s.cost!;
    }
    return { fighter, main: spirit, extras: held };
  });
}
