// What traits cost, from traitPoints.json, for the API and the website. The website's build can't follow an import of a value from
// another .ts file here by its .js name, so this file has none (types are fine).

import points from './traitPoints.json' with { type: 'json' };
import chosen from './traitsOn.json' with { type: 'json' };

/** A trait written down as negative, whatever its price says now (`isNegative`): another trait's effect in the game (`does`), or one of our own that the match PC's mod gives (tools/runner/ultimate_weaknesses.json, docs/negative-traits.md). */
export interface Negative { id: number; trait: string; effect: string; does?: { spirit?: number; spirits?: number[] };
  /** Only on offer in a season where it can hurt: any item appears, one of these items is on the list (the game's numbers), teammates can hit each other, Final Smashes are on, or they come from the meter. */
  needs?: 'item' | 'mates' | 'final' | 'meter' | number[];
  /** The site does it: the match PC never hears of it. */
  outside?: true }
/** What a fighter gives up for points besides negative traits: CPU levels, percent at the start of every stock, how much further it is launched (in percent), and stocks. */
export const PAYMENTS = ['levels', 'percent', 'launched', 'stocks'] as const;
export type Payment = (typeof PAYMENTS)[number];
export type Pay = Partial<Record<Payment, number>>;
/** The points for each step. `max` is left out where the fighter's own level or the season's stocks set it. */
export type PayPrices = Record<Payment, { step: number; max?: number; gives: number; /** What a CPU level gives from 5 down, where it isn't the same. */ below5?: number }>;
/** Every price, and the limits, in one file: traitPoints.json. A price below 0 gives points. `limit` null: as many extra traits as the game holds. */
export interface Points { limit: number | null; itemTraits: number; startPoints: number; pay: PayPrices; prices: Record<string, number>; /** The traits it offers. Left out: all there are. */ on?: number[] }
/** The most extra traits a fighter can have in the game: it has 59 places and the main trait takes one. The same as MAX_SUPPORTS in tools/runner/ultimate_spirits.py, which refuses the match above it. */
export const GAME_LIMIT = 58;
/** The most extra traits, whatever the file says. */
export const limitOf = (limit: number | null) => Math.min(limit ?? GAME_LIMIT, GAME_LIMIT);
export const POINTS: Points & { limit: number } = { ...points, limit: limitOf(points.limit) };
/** Whether the trait tests have given the prices. Until then only owners see them, marked as test prices. */
export const FINAL: boolean = points.final;
export const NEGATIVES = new Map<number, Negative>((points.negative as Negative[]).map(n => [n.id, n]));
/** A positive extra trait that is several of the game's effects at once. The match PC only hears of those. */
export interface Bundle { id: number; trait: string; effect: string; does: { spirits: number[] } }
export const BUNDLES = new Map<number, Bundle>((points.bundles as Bundle[]).map(b => [b.id, b]));
/** Extra traits that went into others on December 23, 2026 ("before" in the file). Seasons that ran then keep them, and have no bundles. */
export const BEFORE = new Set<number>(points.before);
/** Negative traits nobody can choose or be dealt: "off" in the file. All six since December 23, 2026: the match PC's mod gave them to the game where it skips them (docs/ultimate-spirits.md). Take a number out of "off" to bring its trait back. */
export const isOff = (id: number) => (points.off as number[]).includes(id);
/** A fighter keeps it for the rest of the season once a week with it has locked. The website asks before a plan with it is saved. */
export const GETTING_OLD = 10505;
export const CONTAGIOUS = 10506;
/** The negative traits the match PC's mod has to give. */
export const IN_GAME = [...NEGATIVES.values()].filter(n => !n.outside).map(n => n.id);
export const priceOf = (id: number, p: Points = POINTS) => p.prices[id] ?? 0;
/** Whether a trait counts as negative: its price says so, wherever it is written down, so a new price moves it. At 0 points it stays where it was. */
export const isNegative = (id: number, price = priceOf(id)) => price < 0 || (price === 0 && NEGATIVES.has(id));
export const ANY_NEGATIVE = [...NEGATIVES.keys()].some(id => !isOff(id));
/** What a main trait nobody chose costs at most, beyond what a fighter begins with. A dearer one would make a fighter give up a lot without being asked. With the 50 main traits that are tested, 5 left eight to draw from and no attack one; 8 leaves 28 of all four types. */
const CHEAP = 8;
export const cheapMain = (p: Points = POINTS) => p.startPoints + CHEAP;
/** The trait tests' newest points, for the Traits page: "now" in the file, which tools/control/site_points.py writes. Above 0 costs, below 0 gives, in tenths.
 *  Older seasons charge `prices`, which are also the tests' own first guess, so never write these over those. `turned`: those surely on the other side by now. */
export const NOW: { date: string; matches: number; pay: Record<Payment | 'levelsBelow5', number>; turned: number[]; prices: Record<string, number> } = points.now;
/** Undefined for a trait the tests don't have. */
export const nowOf = (id: number): number | undefined => NOW.prices[id];
/** A trait the tests play that no season has yet: those that need the Final Smash Meter. */
export const waits = (s: { id: number; offered?: boolean }) => !s.offered && nowOf(s.id) !== undefined;
/** Whether the Traits page lists a trait as negative. The tests' points alone don't move it: half of them are still luck. */
export const listedNegative = (id: number) => NEGATIVES.has(id) !== NOW.turned.includes(id);
/** Those the trait tests don't have: the four the site does itself, and three that wait for the Final Smash Meter. No switch is about them. */
const UNTESTED = [10502, 10504, GETTING_OLD, CONTAGIOUS, 342, 573, 1360];
/** The traits a season made now offers (Ryan, December 23, 2026: "the rest will be hidden by default"): those that are tested, from traitsOn.json, and those above. That file has the tests' numbers, and a few negative traits have another one here. */
export const ON = new Set<number>([...chosen.main, ...chosen.extra, ...chosen.negative.map(n => [...NEGATIVES.values()].find(x => x.does?.spirit === n)?.id ?? n), ...UNTESTED]);
/** What a season made now charges and offers, for good: the tests' points. A trait only changes sides once the tests are sure ("anything can become positive or negative if the results bear it out"). Until then it is free, or taking all the unclear ones would be free points. */
export function measured(): Points {
  const fair = (id: number) => { const n = nowOf(id); return n === undefined ? priceOf(id) : NOW.turned.includes(id) ? n : NEGATIVES.has(id) ? Math.min(0, n) : Math.max(0, n); };
  const { levels, percent, launched, stocks } = POINTS.pay, { pay } = NOW;
  return { limit: POINTS.limit, itemTraits: POINTS.itemTraits, startPoints: POINTS.startPoints, on: [...ON], prices: Object.fromEntries([...new Set([...Object.keys(POINTS.prices), ...Object.keys(NOW.prices)])].map(id => [id, fair(Number(id))])),
    pay: { levels: { ...levels, gives: pay.levels, below5: pay.levelsBelow5 }, percent: { ...percent, gives: pay.percent }, launched: { ...launched, gives: pay.launched }, stocks: { ...stocks, gives: pay.stocks } } };
}
/** What a season charges: what it was made with, or for one from before that was kept, the older points, with free main traits and nothing to begin with. */
export const pointsOf = (config: { traitPoints?: unknown }): Points => (config.traitPoints as Points | undefined) ?? { ...POINTS, startPoints: 0 };
/** Points are in tenths. */
export const tenths = (n: number) => Math.round(n * 10) / 10 || 0;
/** The most of each a fighter can give up. One level and one stock always stay. */
export const mostPay = (level: number, stocks: number, p: PayPrices = POINTS.pay): Record<Payment, number> => ({ levels: Math.max(0, level - 1), percent: p.percent.max!, launched: p.launched.max!, stocks: Math.max(0, stocks - 1) });
/** The points it gives. `level`: the fighter's own CPU level, since a level can give more from 5 down. */
export const paid = (pay: Pay | undefined, p: PayPrices = POINTS.pay, level = 9) => tenths(PAYMENTS.reduce((n, k) => {
  const steps = (pay?.[k] ?? 0) / p[k].step, low = k === 'levels' ? Math.min(steps, Math.max(0, steps - Math.max(0, level - 5))) : 0;
  return n + (steps - low) * p[k].gives + low * (p[k].below5 ?? p[k].gives);
}, 0));
/** Only what is really given up. */
export const cleanPay = (pay: Pay): Pay => Object.fromEntries(PAYMENTS.flatMap(k => (pay[k] ? [[k, pay[k]]] : [])));
