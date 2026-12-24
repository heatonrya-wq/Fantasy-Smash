// Ultimate's spirits in a manager season (docs/manager-mode.md, step M.8). Only rules here, no database.

import { SPIRITS, type Spirit } from './spiritCatalog.js';
import { joins, together } from './traitPairs.js';
import { BEFORE, BUNDLES, cleanPay, CONTAGIOUS, GAME_LIMIT, GETTING_OLD, isNegative, isOff, limitOf, mostPay, NEGATIVES, paid, PAYMENTS, POINTS, priceOf, tenths, type Negative, type Pay, type Points } from './traitPoints.js';

export { SPIRITS, type Spirit };
export { BEFORE, BUNDLES, CONTAGIOUS, FINAL, GAME_LIMIT, GETTING_OLD, IN_GAME, isNegative, isOff, limitOf, mostPay, NEGATIVES, paid, PAYMENTS, POINTS, pointsOf, priceOf, type Negative, type Pay, type Points } from './traitPoints.js';
export const MAX_LEVEL = 99;

/** The name people see. */
export const traitName = (id: number) => SPIRITS.get(id)?.trait ?? NEGATIVES.get(id)?.trait ?? BUNDLES.get(id)?.trait;
export const isExtra = (id: number) => NEGATIVES.has(id) || BUNDLES.has(id) || SPIRITS.get(id)?.role === 'support';
export const bringsItem = (id: number) => typeof SPIRITS.get(id)?.needs === 'number';
/** The points a fighter has left. */
export const balance = (main: number, extras: number[], p: Points = POINTS, pay?: Pay, level?: number) => tenths([main, ...extras].reduce((n, id) => n - priceOf(id, p), p.startPoints + paid(pay, p.pay, level)));

/** Negative traits of before December 23, 2026 that are payments now: Bruised, Battered and Short-Lived. Saved plans and locked matches can still have them. */
const WERE: Record<number, Pay> = { 10007: { percent: 30 }, 10008: { percent: 60 }, 10009: { stocks: 1 } };
/** Main traits that left the list on December 23, 2026, because their effect does nothing, and the one of the same type without an effect that owners have instead.
 *  A copy keeps its number in the database, its XP and the old one's steps between levels, so nobody loses a level. */
const INSTEAD: Record<number, number> = { 287: 1081, 505: 750, 570: 994, 1104: 301 };
export const nowIs = (id: number) => INSTEAD[id] ?? id;
/** The same choice with those as payments, and with what a main trait is now. */
export function carried<T extends { main?: string | number | null; extras?: number[]; pay?: Pay }>(p: T): T {
  if (typeof p.main === 'number' && nowIs(p.main) !== p.main) p = { ...p, main: nowIs(p.main) };
  if (!p.extras?.some(x => WERE[x])) return p;
  const pay = { ...p.pay };
  for (const x of p.extras) for (const [k, n] of Object.entries(WERE[x] ?? {}) as Array<[keyof Pay, number]>) pay[k] = Math.min((pay[k] ?? 0) + n, POINTS.pay[k].max ?? Infinity);
  return { ...p, extras: p.extras.filter(x => !WERE[x]), pay };
}
/** What a fighter holds, for the match PC: the game's own effects, and what it gives up. A lowered CPU level is in the match's own levels already. */
export function forMatch(held: { supports: number[]; pay?: Pay }, stocks: number) {
  const { extras, pay = {} } = carried({ extras: held.supports, pay: held.pay });
  return { supports: extras.flatMap(x => { const { does, outside }: Partial<Negative> = NEGATIVES.get(x) ?? BUNDLES.get(x) ?? {}; return outside ? [] : does?.spirits ?? does?.spirit ?? x; }), ...(pay.percent ? { startPercent: pay.percent } : {}), ...(pay.launched ? { launched: pay.launched } : {}),
    ...(pay.stocks && stocks > 1 ? { stocks: Math.max(1, stocks - pay.stocks) } : {}) };
}

/** The fighters of the side that began with fewer stocks because it gave more up for points. Being behind in stocks is no comeback for them. */
export function behindByPay(home: string[], away: string[], held: Record<string, { supports: number[]; pay?: Pay }>, stocks: number): string[] {
  const gave = (side: string[]) => side.reduce((n, f) => n + (held[f] ? stocks - (forMatch(held[f]!, stocks).stocks ?? stocks) : 0), 0), h = gave(home), a = gave(away);
  return h > a ? home : a > h ? away : [];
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

const SMASH_BALL = 104;
/** What a season's matches are like, for the negative traits that need something to hurt. */
export interface Matches { /** The items that appear, by the game's numbers. */ appear: Set<number>; teamAttack: boolean; /** Final Smashes come from a meter, without a ball. */ meter?: boolean }
const matters = ({ needs }: { needs?: Negative['needs'] }, { appear, teamAttack, meter }: Matches) => !needs || (needs === 'mates' ? teamAttack : needs === 'meter' ? !!meter : needs === 'final' ? !!meter || appear.has(SMASH_BALL) : needs === 'item' ? [...appear].some(n => n !== SMASH_BALL) : needs.some(n => appear.has(n)));
/** The same for the game's own extra traits, which say what their effect takes in other words. */
const needOf = (s: Spirit): Negative['needs'] => (typeof s.needs !== 'string' ? undefined : s.needs === 'smash-ball' ? 'final' : s.needs === 'final-smash-meter' ? 'meter' : 'item');
/** Those a season has. `old`: it ran before the bundles. One that brings an item needs that item on the season's list. One written down as negative, or an extra trait that gives points, has to be able to do something: nobody is paid for nothing. A season with a list of its own offers only those on it. */
export const usableSpirits = (itemNumbers: Set<number>, matches: Matches = { appear: itemNumbers, teamAttack: true }, old = false, points: Points = POINTS) => new Set([
  ...(old ? [] : BUNDLES.keys()),
  ...[...SPIRITS.values()].filter(s => (s.offered || (old && BEFORE.has(s.id))) && (typeof s.needs !== 'number' || itemNumbers.has(s.needs)) && (s.role === 'primary' || !isNegative(s.id, priceOf(s.id, points)) || matters({ needs: needOf(s) }, matches))).map(s => s.id),
  ...[...NEGATIVES.values()].filter(n => !isOff(n.id) && matters(n, matches)).map(n => n.id)].filter(id => !points.on || points.on.includes(id)));

// Those the site does itself (docs/negative-traits.md).
export const SLOW_LEARNER = 10502, INJURY_PRONE = 10504;
export const INJURY_PERCENT = 30;
const AGE_STEP = 3, AGE_MOST = 60;
/** Getting Old can only be chosen with at least this many weeks to come: in the last ones it would hardly cost anything. */
export const AGE_WEEKS = 3;
/** The percent a fighter with Getting Old starts each stock at, in a week, when it has had it since another. */
export const ageIn = (week: number, from: number) => Math.min(AGE_MOST, AGE_STEP * Math.max(0, week - from + 1));
/** What a week is like. `more`: whether the season has a later week. `left`: how many. */
export interface Week { more: boolean; left?: number; /** The owner's copies at the highest level. */ full: string[] }
/** The traits of a fighter that can't hurt this week, so they can't be taken for points. */
export function harmless(p: Pick, o: OwnedSpirits): number[] {
  const w = o.week;
  return (Array.isArray(p.extras) ? p.extras : []).filter(x => (x === SLOW_LEARNER ? !w?.more || (typeof p.main === 'string' && w.full.includes(p.main)) : x === GETTING_OLD ? !ages(p.fighter, o) && (w?.left ?? 0) < AGE_WEEKS : x === INJURY_PRONE && !w?.more));
}
const ages = (fighter: string, o: OwnedSpirits) => Object.hasOwn(o.old ?? {}, fighter);
/** The traits a fighter can't get rid of. */
const lasting = (fighter: string, o: OwnedSpirits) => (ages(fighter, o) && o.usable.has(GETTING_OLD) ? [GETTING_OLD] : []);
/** The same choice with those in it. */
export function keeping<T extends Pick>(p: T, o: OwnedSpirits): T {
  const extras = p.extras ?? [], add = p.main && Array.isArray(extras) ? lasting(p.fighter, o).filter(x => !extras.includes(x)) : [];
  return add.length ? { ...p, extras: [...add, ...extras] } : p;
}


/** A plan's choice without the negative traits that are off now, so their points don't count either. */
export const withoutOff = <T extends { extras?: number[] }>(p: T): T => (p.extras?.some(isOff) ? { ...p, extras: p.extras.filter(x => !isOff(x)) } : p);

/** What a fighter holds, in the words people and Claude owners see: a main trait and extra traits. `main`: a copy's id, a trait's number for a new copy, or null for none, like leaving it out. `pay`: what it gives up for points. */
export interface Pick { fighter: string; main?: string | number | null; extras?: number[]; pay?: Pay }
/** An owner's copies by id, with each one's spirit, the CPU level of each of their fighters, and what the season has. `stocks`: the fewest a match of it has. */
export interface OwnedSpirits { copies: Record<string, number>; levels: Record<string, number>; usable: Set<number>; stocks: number; /** What its season charges. */ points?: Points; /** Left out where no week is meant. */ week?: Week; /** Its fighters with Getting Old, and since which week. */ old?: Record<string, number> }
const numberOf = (p: Pick, o: OwnedSpirits) => (typeof p.main === 'string' ? (Object.hasOwn(o.copies, p.main) ? o.copies[p.main] : undefined) : p.main ?? undefined);

const hurts = (id: number, o: OwnedSpirits) => isNegative(id, priceOf(id, o.points));
/** What a teammate caught from a contagious fighter this week. */
export interface Caught { fighter: string; trait: number; from: string }
/** The negative traits that can pass from one fighter to another this week. Never Contagious itself, nor one that stays for good. */
export function catchable(from: Pick, to: Pick, o: OwnedSpirits): number[] {
  const main = numberOf(to, o), has = to.extras ?? [];
  if (!main || !from.extras?.includes(CONTAGIOUS)) return [];
  const room = [main, ...has].filter(bringsItem).length < POINTS.itemTraits;
  return from.extras.filter(x => hurts(x, o) && (room || !bringsItem(x)) && x !== CONTAGIOUS && x !== GETTING_OLD && !has.includes(x) && joins([main, ...has], x) && !harmless({ ...to, extras: [x] }, o).length && forMatch({ supports: [...has, x] }, 1).supports.length <= GAME_LIMIT);
}
/** What spreads in a team this week: each contagious fighter passes one trait to one teammate, who catches one at most. */
export function spread(team: string[], picks: Pick[], o: OwnedSpirits, rand: () => number): Caught[] {
  const any = <T>(list: T[]) => list[Math.floor(rand() * list.length)], out: Caught[] = [], mine = picks.filter(p => team.includes(p.fighter));
  for (const from of mine) {
    const to = any(mine.filter(p => p !== from && !out.some(c => c.fighter === p.fighter) && catchable(from, p, o).length));
    if (to) out.push({ fighter: to.fighter, trait: any(catchable(from, to, o))!, from: from.fighter });
  }
  return out;
}
/** The contagious fighters nobody can catch anything from, so they can't be paid for it. A place that is still open counts as somebody who can. */
export const idleContagion = (teams: string[][], picks: Pick[], o: OwnedSpirits, size: number): string[] => picks.filter(p => p.extras?.includes(CONTAGIOUS)).filter(p => {
  if (size < 2 || !p.extras!.some(x => hurts(x, o) && x !== CONTAGIOUS && x !== GETTING_OLD)) return true;
  const team = teams.find(t => t.includes(p.fighter));
  return !!team && team.length >= size && !team.some(f => { if (f === p.fighter) return false; const to = picks.find(x => x.fighter === f); return !!to && catchable(p, to, o).length > 0; });
}).map(p => p.fighter);

const levelOf = (fighter: string, o: OwnedSpirits) => o.levels[fighter] ?? 1;
const mostOf = (fighter: string, o: OwnedSpirits, p: Points) => mostPay(levelOf(fighter, o), o.stocks, p.pay);
/** Why a fighter can't hold this, or null. */
export function pickProblem(p: Pick, o: OwnedSpirits, points: Points = o.points ?? POINTS): string | null {
  const { main: spirit, extras = [], pay } = p;
  if (!Array.isArray(extras) || !extras.every(Number.isInteger)) return 'bad_trait';
  if (pay !== undefined) {
    const most = mostOf(p.fighter, o, points);
    if (!pay || typeof pay !== 'object' || Array.isArray(pay) || Object.keys(pay).some(k => !(PAYMENTS as readonly string[]).includes(k))) return 'bad_payment';
    if (PAYMENTS.some(k => pay[k] !== undefined && (!Number.isInteger(pay[k]) || pay[k]! < 0 || pay[k]! > most[k] || pay[k]! % points.pay[k].step !== 0))) return 'bad_payment';
  }
  if (spirit === undefined || spirit === null) return extras.length || (pay && paid(pay, points.pay)) ? 'needs_a_main' : null;
  if (typeof spirit !== 'string' && !Number.isInteger(spirit)) return 'bad_trait';
  const id = numberOf(p, o);
  if (typeof spirit === 'string' && id === undefined) return 'not_yours';
  const s = SPIRITS.get(id!);
  if (!s || s.role !== 'primary' || !o.usable.has(s.id)) return 'bad_trait';
  if (new Set(extras).size !== extras.length) return 'same_trait_twice';
  if (!extras.every(x => o.usable.has(x) && isExtra(x))) return 'bad_trait';
  if (harmless(p, o).length) return 'cant_hurt';
  const wrong = together([s.id, ...extras]);
  if (wrong) return wrong;
  if (extras.length > limitOf(points.limit) || forMatch({ supports: extras }, 1).supports.length > GAME_LIMIT) return 'too_many_traits';
  if ([s.id, ...extras].filter(bringsItem).length > points.itemTraits) return 'too_many_items';
  return balance(s.id, extras, points, pay, levelOf(p.fighter, o)) < 0 ? 'no_points' : null;
}

/** What each of these fighters holds in a week that locks: what its owner chose and nothing else. No main trait is no trait at all. */
export const settled = (picks: Pick[], fighters: string[], o: OwnedSpirits, points: Points = o.points ?? POINTS): Pick[] => fighters.map(fighter => {
  const p = keeping(picks.find(x => x.fighter === fighter) ?? { fighter }, o);
  return p.main ? { fighter, main: p.main, extras: p.extras ?? [], ...(p.pay && paid(p.pay, points.pay) ? { pay: cleanPay(p.pay) } : {}) } : { fighter, main: null };
});
