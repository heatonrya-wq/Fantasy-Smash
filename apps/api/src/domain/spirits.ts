// Ultimate's spirits in a manager season (docs/manager-mode.md, step M.8). Only rules here, no database.

import { SPIRITS, type Spirit } from './spiritCatalog.js';
import { joins, together } from './traitPairs.js';
import { BEFORE, BUNDLES, cheapMain, cleanPay, CONTAGIOUS, GAME_LIMIT, GETTING_OLD, isNegative, isOff, limitOf, mostPay, NEGATIVES, paid, PAYMENTS, POINTS, priceOf, tenths, type Negative, type Pay, type Points } from './traitPoints.js';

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
  const add = p.main && Array.isArray(p.extras) ? lasting(p.fighter, o).filter(x => !p.extras!.includes(x)) : [];
  return add.length ? { ...p, extras: [...add, ...p.extras!] } : p;
}


/** A plan's choice without the negative traits that are off now, so their points don't count either. */
export const withoutOff = <T extends { extras?: number[] }>(p: T): T => (p.extras?.some(isOff) ? { ...p, extras: p.extras.filter(x => !isOff(x)) } : p);

/** What a fighter holds, in the words people and Claude owners see: a main trait and extra traits. `main`: a copy's id, a trait's number for a new copy, or null for none. Left out, it is drawn, and so are `extras`. `pay`: what it gives up for points, drawn along with the extras when both are left out. */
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
/** The contagious fighters nobody can catch anything from, so they can't be paid for it. A place or a choice that is still open counts as somebody who can. */
export const idleContagion = (teams: string[][], picks: Pick[], o: OwnedSpirits, size: number): string[] => picks.filter(p => p.extras?.includes(CONTAGIOUS)).filter(p => {
  if (size < 2 || !p.extras!.some(x => hurts(x, o) && x !== CONTAGIOUS && x !== GETTING_OLD)) return true;
  const team = teams.find(t => t.includes(p.fighter));
  return !!team && team.length >= size && !team.some(f => { if (f === p.fighter) return false; const to = picks.find(x => x.fighter === f); return !to || to.main === undefined || (!!to.main && !to.extras) || catchable(p, to, o).length > 0; });
}).map(p => p.fighter);

/** Those that need the right week are only there when their owner chose them. */
const byChance = (id: number) => isExtra(id) && !NEGATIVES.get(id)?.outside;
/** What a fighter gives up without being asked never includes a stock. */
const unasked = (fighter: string, o: OwnedSpirits, p: Points) => ({ ...mostOf(fighter, o, p), stocks: 0 });
const levelOf = (fighter: string, o: OwnedSpirits) => o.levels[fighter] ?? 1;
const mostOf = (fighter: string, o: OwnedSpirits, p: Points) => mostPay(levelOf(fighter, o), o.stocks, p.pay);
/** The points a fighter could have at most before it buys anything: what it gives up, or all it can without a stock, and the negative traits that give the most and go together. */
function mostPoints(main: number, fighter: string, o: OwnedSpirits, p: Points, pay: Pay = unasked(fighter, o, p)) {
  const held = lasting(fighter, o), items = () => [main, ...held].filter(bringsItem).length;
  for (const id of [...o.usable].filter(id => byChance(id) && priceOf(id, p) < 0).sort((a, b) => priceOf(a, p) - priceOf(b, p))) if (held.length < limitOf(p.limit) && (!bringsItem(id) || items() < p.itemTraits) && joins([main, ...held], id)) held.push(id);
  return tenths(held.reduce((n, id) => n - priceOf(id, p), p.startPoints + paid(pay, p.pay, levelOf(fighter, o))));
}

/** Why a fighter can't hold this, or null. */
export function pickProblem(p: Pick, o: OwnedSpirits, points: Points = o.points ?? POINTS): string | null {
  const { main: spirit, extras, pay } = p;
  if (extras !== undefined && (!Array.isArray(extras) || !extras.every(Number.isInteger))) return 'bad_trait';
  if (pay !== undefined) {
    const most = mostOf(p.fighter, o, points);
    if (!pay || typeof pay !== 'object' || Array.isArray(pay) || Object.keys(pay).some(k => !(PAYMENTS as readonly string[]).includes(k))) return 'bad_payment';
    if (PAYMENTS.some(k => pay[k] !== undefined && (!Number.isInteger(pay[k]) || pay[k]! < 0 || pay[k]! > most[k] || pay[k]! % points.pay[k].step !== 0))) return 'bad_payment';
  }
  if (spirit === undefined || spirit === null) return extras?.length || (pay && paid(pay, points.pay)) ? 'needs_a_main' : null;
  if (typeof spirit !== 'string' && !Number.isInteger(spirit)) return 'bad_trait';
  const id = numberOf(p, o);
  if (typeof spirit === 'string' && id === undefined) return 'not_yours';
  const s = SPIRITS.get(id!);
  if (!s || s.role !== 'primary' || !o.usable.has(s.id)) return 'bad_trait';
  if (!extras) return priceOf(s.id, points) > mostPoints(s.id, p.fighter, o, points, pay) ? 'no_points' : null;
  if (new Set(extras).size !== extras.length) return 'same_trait_twice';
  if (!extras.every(x => o.usable.has(x) && isExtra(x))) return 'bad_trait';
  if (harmless(p, o).length) return 'cant_hurt';
  const wrong = together([s.id, ...extras]);
  if (wrong) return wrong;
  if (extras.length > limitOf(points.limit) || forMatch({ supports: extras }, 1).supports.length > GAME_LIMIT) return 'too_many_traits';
  if ([s.id, ...extras].filter(bringsItem).length > points.itemTraits) return 'too_many_items';
  return balance(s.id, extras, points, pay, levelOf(p.fighter, o)) < 0 ? 'no_points' : null;
}

/** A weakness worth more than this is only there when its owner chose it. */
const MOST_AT_RANDOM = 4;
/** Extra traits nobody chose are a few at most, unless the main trait's price takes more. */
export const FEW = 3;
/** Extra traits at random: up to two things that give points, negative traits or a step or two of a payment, or as many as the main trait's price takes, and then what the points buy. A `chosen` payment stays as it is. What turns out not to be needed isn't given up. */
function drawExtras(fighter: string, main: number, chosen: Pay | undefined, o: OwnedSpirits, points: Points, rand: () => number): { extras: number[]; pay?: Pay } {
  const any = <T>(list: T[]) => list[Math.floor(rand() * list.length)], all = [...o.usable].filter(byChance), kept = lasting(fighter, o), held: number[] = [...kept], few = Math.min(FEW, limitOf(points.limit)), want = Math.floor(rand() * 3), pay: Pay = { ...chosen }, most = unasked(fighter, o, points);
  const free = () => { const full = [main, ...held].filter(bringsItem).length >= points.itemTraits; return all.filter(x => !held.includes(x) && !(full && bringsItem(x)) && joins([main, ...held], x)); }, room = () => held.length < limitOf(points.limit), left = () => balance(main, held, points, pay, levelOf(fighter, o));
  const more = (k: keyof Pay) => { pay[k] = (pay[k] ?? 0) + points.pay[k].step; }, canGive = () => (chosen ? [] : PAYMENTS.filter(k => points.pay[k].gives > 0 && (pay[k] ?? 0) + points.pay[k].step <= most[k]));
  for (let k; left() < 0 && (k = any(canGive()));) more(k);
  while (room() && left() < 0) {
    const giving = free().filter(x => priceOf(x, points) < 0), most = Math.min(...giving.map(x => priceOf(x, points)));
    const x = any(giving.filter(g => priceOf(g, points) === most));
    if (x === undefined) break;
    held.push(x);
  }
  for (let i = held.length; i < want; i++) {
    const giving = room() ? free().filter(x => priceOf(x, points) < 0 && priceOf(x, points) >= -MOST_AT_RANDOM) : [], k = rand() < 0.5 ? any(canGive()) : undefined, x = any(giving);
    if (k) { more(k); if (rand() < 0.5 && canGive().includes(k)) more(k); } else if (x !== undefined) held.push(x);
  }
  while (held.length < few) {
    const x = any(free().filter(g => priceOf(g, points) > 0 && priceOf(g, points) <= left()));
    if (x === undefined) break;
    held.push(x);
  }
  for (const x of held.filter(h => priceOf(h, points) < 0 && !kept.includes(h))) if (left() >= -priceOf(x, points)) held.splice(held.indexOf(x), 1);
  if (!chosen) for (const k of PAYMENTS) while (pay[k]) { pay[k]! -= points.pay[k].step; if (left() < 0) { more(k); break; } }
  return { extras: held, ...(paid(pay, points.pay) ? { pay: cleanPay(pay) } : {}) };
}

/** Settles what every one of these fighters holds: what was picked, then the owner's own copies, then new ones, all at random. A main trait nobody chose is a cheap one, or the cheapest there is. */
export function drawSpirits(picks: Pick[], fighters: string[], o: OwnedSpirits, rand: () => number, points: Points = o.points ?? POINTS): Pick[] {
  const any = <T>(list: T[]) => list[Math.floor(rand() * list.length)], used = new Set(picks.flatMap(p => (typeof p.main === 'string' ? [p.main] : [])));
  return fighters.map(fighter => {
    const p = keeping(picks.find(x => x.fighter === fighter) ?? { fighter }, o), can = (id: number) => o.usable.has(id) && ((priceOf(id, points) <= points.startPoints && !lasting(fighter, o).length) || priceOf(id, points) <= mostPoints(id, fighter, o, points)), mains = [...o.usable].filter(id => SPIRITS.get(id)?.role === 'primary' && can(id));
    let { main: spirit } = p;
    if (spirit === null) return { fighter, main: spirit };
    if (spirit === undefined) {
      const cheap = (id: number) => can(id) && priceOf(id, points) <= cheapMain(points), least = Math.min(...mains.map(id => priceOf(id, points)));
      spirit = any(Object.keys(o.copies).filter(c => !used.has(c) && cheap(o.copies[c]!))) ?? any(mains.filter(cheap)) ?? any(mains.filter(id => priceOf(id, points) === least));
      if (spirit === undefined) return { fighter, main: null };
      if (typeof spirit === 'string') used.add(spirit);
    }
    if (p.extras) return { fighter, main: spirit, extras: p.extras, ...(p.pay && paid(p.pay, points.pay) ? { pay: cleanPay(p.pay) } : {}) };
    return { fighter, main: spirit, ...drawExtras(fighter, numberOf({ fighter, main: spirit }, o)!, p.pay, o, points, rand) };
  });
}
