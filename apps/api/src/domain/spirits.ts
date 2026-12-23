// Ultimate's spirits in a manager season (docs/manager-mode.md, step M.8). Only rules here, no database.
// ultimateSpirits.json comes from tools/runner/ultimate_spirits.json: every spirit there is, with `offered` on those to choose from.

import { readFileSync } from 'node:fs';

export interface Spirit {
  id: number; name: string; role: 'primary' | 'support'; class: number; /** A primary's room for supports. */ slots?: number; /** The slots a support takes. */ cost?: number;
  /** A primary's XP at level 99. */ xp?: number; type?: number | string; attack?: number; defense?: number; effect?: string; /** An item's number, or what else its effect takes. */ needs?: number | string; offered?: boolean;
}
export const SPIRITS = new Map<number, Spirit>((JSON.parse(readFileSync(new URL('./ultimateSpirits.json', import.meta.url), 'utf8')) as Spirit[]).map(s => [s.id, s]));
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

/** What a fighter holds. `spirit`: a copy's id, a spirit's number for a new copy, or null for none. Left out, it is drawn, and so are `supports`. */
export interface Pick { fighter: string; spirit?: string | number | null; supports?: number[] }
/** An owner's copies by id, with each one's spirit, and what the season has. */
export interface OwnedSpirits { copies: Record<string, number>; usable: Set<number> }
const numberOf = (p: Pick, o: OwnedSpirits) => (typeof p.spirit === 'string' ? (Object.hasOwn(o.copies, p.spirit) ? o.copies[p.spirit] : undefined) : p.spirit ?? undefined);

/** Why a fighter can't hold this, or null. */
export function pickProblem(p: Pick, o: OwnedSpirits): string | null {
  const { spirit, supports } = p;
  if (supports !== undefined && (!Array.isArray(supports) || !supports.every(Number.isInteger))) return 'bad_spirit';
  if (spirit === undefined || spirit === null) return supports?.length ? 'needs_a_primary' : null;
  if (typeof spirit !== 'string' && !Number.isInteger(spirit)) return 'bad_spirit';
  const id = numberOf(p, o);
  if (typeof spirit === 'string' && id === undefined) return 'not_yours';
  const s = SPIRITS.get(id!);
  if (!s || s.role !== 'primary' || !o.usable.has(s.id)) return 'bad_spirit';
  if (!supports) return null;
  if (new Set(supports).size !== supports.length) return 'used_twice';
  if (!supports.every(x => o.usable.has(x) && SPIRITS.get(x)!.role === 'support')) return 'bad_spirit';
  return supports.length > MAX_SUPPORTS || supports.reduce((n, x) => n + SPIRITS.get(x)!.cost!, 0) > s.slots! ? 'no_slots' : null;
}

/** Settles what every one of these fighters holds: what was picked, then the owner's own copies, then new ones, all at random. */
export function drawSpirits(picks: Pick[], fighters: string[], o: OwnedSpirits, rand: () => number): Pick[] {
  const any = <T>(list: T[]) => list[Math.floor(rand() * list.length)], used = new Set(picks.flatMap(p => (typeof p.spirit === 'string' ? [p.spirit] : [])));
  const all = [...o.usable].map(id => SPIRITS.get(id)!), primaries = all.filter(s => s.role === 'primary'), supports = all.filter(s => s.role === 'support');
  return fighters.map(fighter => {
    const p = picks.find(x => x.fighter === fighter) ?? { fighter };
    let { spirit } = p;
    if (spirit === null) return { fighter, spirit };
    if (spirit === undefined) {
      spirit = any(Object.keys(o.copies).filter(c => !used.has(c) && o.usable.has(o.copies[c]!))) ?? any(primaries)?.id;
      if (spirit === undefined) return { fighter, spirit: null };
      if (typeof spirit === 'string') used.add(spirit);
    }
    if (p.supports) return { fighter, spirit, supports: p.supports };
    const held: number[] = [];
    for (let left = SPIRITS.get(numberOf({ fighter, spirit }, o)!)!.slots!; left > 0 && held.length < MAX_SUPPORTS;) {
      const s = any(supports.filter(x => x.cost! <= left && !held.includes(x.id)));
      if (!s) break;
      held.push(s.id); left -= s.cost!;
    }
    return { fighter, spirit, supports: held };
  });
}
