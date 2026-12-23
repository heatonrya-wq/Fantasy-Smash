// Ultimate's spirits in a manager season (docs/manager-mode.md, step M.8). Only rules here, no database.

import { SPIRITS, type Spirit } from './spiritCatalog.js';
import points from './traitPoints.json' with { type: 'json' };

export { SPIRITS, type Spirit };
export const MAX_LEVEL = 99;

/** A negative trait: another trait's effect in the game (`spirit`), or something the match gives the fighter. */
export interface Negative { id: number; trait: string; effect: string; does: { spirit?: number; startPercent?: number; stocks?: number } }
/** Every price, and the limits, in one file: traitPoints.json. A price below 0 gives points. `limit` null: as many extra traits as the points allow. */
export interface Points { limit: number | null; itemTraits: number; startPoints: number; prices: Record<string, number> }
export const POINTS: Points = points;
/** Whether the trait tests have given the prices. Until then only owners see them, marked as test prices. */
export const FINAL: boolean = points.final;
export const NEGATIVES = new Map<number, Negative>((points.negative as Negative[]).map(n => [n.id, n]));
/** The name people see. */
export const traitName = (id: number) => SPIRITS.get(id)?.trait ?? NEGATIVES.get(id)?.trait;
export const isExtra = (id: number) => NEGATIVES.has(id) || SPIRITS.get(id)?.role === 'support';
export const bringsItem = (id: number) => typeof SPIRITS.get(id)?.needs === 'number';
export const priceOf = (id: number, p: Points = POINTS) => p.prices[id] ?? 0;
/** The points a fighter has left. */
export const balance = (main: number, extras: number[], p: Points = POINTS) => [main, ...extras].reduce((n, id) => n - priceOf(id, p), p.startPoints);
/** What a fighter's extra traits are for the match PC: the game's own effects, and what the match gives. */
export function forMatch(extras: number[], stocks: number) {
  const negative = extras.flatMap(x => NEGATIVES.get(x)?.does ?? []), sum = (k: 'startPercent' | 'stocks') => negative.reduce((n, d) => n + (d[k] ?? 0), 0);
  return { supports: extras.flatMap(x => (NEGATIVES.has(x) ? NEGATIVES.get(x)!.does.spirit ?? [] : x)),
    ...(sum('startPercent') ? { startPercent: sum('startPercent') } : {}), ...(sum('stocks') && stocks > 1 ? { stocks: Math.max(1, stocks - sum('stocks')) } : {}) };
}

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

/** Those a season has. One that brings an item needs that item on the season's list, and one that takes a stock needs a second stock. */
export const usableSpirits = (itemNumbers: Set<number>, stocks = 3) => new Set([
  ...[...SPIRITS.values()].filter(s => s.offered && (typeof s.needs !== 'number' || itemNumbers.has(s.needs))).map(s => s.id),
  ...[...NEGATIVES.values()].filter(n => stocks > (n.does.stocks ?? 0)).map(n => n.id)]);

/** What a fighter holds, in the words people and Claude owners see: a main trait and extra traits. `main`: a copy's id, a trait's number for a new copy, or null for none. Left out, it is drawn, and so are `extras`. */
export interface Pick { fighter: string; main?: string | number | null; extras?: number[] }
/** An owner's copies by id, with each one's spirit, and what the season has. */
export interface OwnedSpirits { copies: Record<string, number>; usable: Set<number> }
const numberOf = (p: Pick, o: OwnedSpirits) => (typeof p.main === 'string' ? (Object.hasOwn(o.copies, p.main) ? o.copies[p.main] : undefined) : p.main ?? undefined);

/** The points a fighter could have at most before it buys anything: the negative traits that give the most. */
const mostPoints = (o: OwnedSpirits, p: Points) => [...o.usable].filter(isExtra).map(id => -priceOf(id, p)).filter(n => n > 0).sort((a, b) => b - a).slice(0, p.limit ?? undefined).reduce((a, b) => a + b, p.startPoints);

/** Why a fighter can't hold this, or null. */
export function pickProblem(p: Pick, o: OwnedSpirits, points: Points = POINTS): string | null {
  const { main: spirit, extras } = p;
  if (extras !== undefined && (!Array.isArray(extras) || !extras.every(Number.isInteger))) return 'bad_trait';
  if (spirit === undefined || spirit === null) return extras?.length ? 'needs_a_main' : null;
  if (typeof spirit !== 'string' && !Number.isInteger(spirit)) return 'bad_trait';
  const id = numberOf(p, o);
  if (typeof spirit === 'string' && id === undefined) return 'not_yours';
  const s = SPIRITS.get(id!);
  if (!s || s.role !== 'primary' || !o.usable.has(s.id)) return 'bad_trait';
  if (!extras) return priceOf(s.id, points) > mostPoints(o, points) ? 'no_points' : null;
  if (new Set(extras).size !== extras.length) return 'used_twice';
  if (!extras.every(x => o.usable.has(x) && isExtra(x))) return 'bad_trait';
  if (points.limit !== null && extras.length > points.limit) return 'too_many_traits';
  if ([s.id, ...extras].filter(bringsItem).length > points.itemTraits) return 'too_many_items';
  return balance(s.id, extras, points) < 0 ? 'no_points' : null;
}

/** Extra traits at random: up to two negative ones, or as many as the main trait's price takes, and then what the points buy. */
function drawExtras(main: number, o: OwnedSpirits, points: Points, rand: () => number): number[] {
  const any = (list: number[]) => list[Math.floor(rand() * list.length)], all = [...o.usable].filter(isExtra), held: number[] = [], want = Math.floor(rand() * 3);
  const free = () => all.filter(x => !held.includes(x)), room = () => points.limit === null || held.length < points.limit, left = () => balance(main, held, points);
  while (room() && (left() < 0 || held.length < want)) {
    const giving = free().filter(x => priceOf(x, points) < 0), most = Math.min(...giving.map(x => priceOf(x, points)));
    const x = any(left() < 0 ? giving.filter(g => priceOf(g, points) === most) : giving);
    if (x === undefined) break;
    held.push(x);
  }
  while (room()) {
    const items = [main, ...held].filter(bringsItem).length;
    const x = any(free().filter(g => priceOf(g, points) > 0 && priceOf(g, points) <= left() && (!bringsItem(g) || items < points.itemTraits)));
    if (x === undefined) break;
    held.push(x);
  }
  return held;
}

/** Settles what every one of these fighters holds: what was picked, then the owner's own copies, then new ones, all at random. */
export function drawSpirits(picks: Pick[], fighters: string[], o: OwnedSpirits, rand: () => number, points: Points = POINTS): Pick[] {
  const any = <T>(list: T[]) => list[Math.floor(rand() * list.length)], used = new Set(picks.flatMap(p => (typeof p.main === 'string' ? [p.main] : [])));
  const most = mostPoints(o, points), can = (id: number) => o.usable.has(id) && priceOf(id, points) <= most, mains = [...o.usable].filter(id => SPIRITS.get(id)?.role === 'primary' && can(id));
  return fighters.map(fighter => {
    const p = picks.find(x => x.fighter === fighter) ?? { fighter };
    let { main: spirit } = p;
    if (spirit === null) return { fighter, main: spirit };
    if (spirit === undefined) {
      spirit = any(Object.keys(o.copies).filter(c => !used.has(c) && can(o.copies[c]!))) ?? any(mains);
      if (spirit === undefined) return { fighter, main: null };
      if (typeof spirit === 'string') used.add(spirit);
    }
    return { fighter, main: spirit, extras: p.extras ?? drawExtras(numberOf({ fighter, main: spirit }, o)!, o, points, rand) };
  });
}
