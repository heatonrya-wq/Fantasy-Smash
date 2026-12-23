// What traits cost, from traitPoints.json, for the API and the website. The website's build can't follow an import of a value from
// another .ts file here by its .js name, so this file has none (types are fine).

import points from './traitPoints.json' with { type: 'json' };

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
export type PayPrices = Record<Payment, { step: number; max?: number; gives: number }>;
/** Every price, and the limits, in one file: traitPoints.json. A price below 0 gives points. `limit` null: as many extra traits as the game holds. */
export interface Points { limit: number | null; itemTraits: number; startPoints: number; pay: PayPrices; prices: Record<string, number> }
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
export const ANY_NEGATIVE = Object.entries(POINTS.prices).some(([id, price]) => price < 0 && !isOff(Number(id)));
/** What a main trait nobody chose costs at most: what one CPU level gives. A dearer one would make a fighter give up a lot without being asked. */
export const cheapMain = (p: Points = POINTS) => p.startPoints + p.pay.levels.gives;
/** The most of each a fighter can give up. One level and one stock always stay. */
export const mostPay = (level: number, stocks: number, p: PayPrices = POINTS.pay): Record<Payment, number> => ({ levels: Math.max(0, level - 1), percent: p.percent.max!, launched: p.launched.max!, stocks: Math.max(0, stocks - 1) });
/** The points it gives. */
export const paid = (pay: Pay | undefined, p: PayPrices = POINTS.pay) => PAYMENTS.reduce((n, k) => n + (pay?.[k] ?? 0) / p[k].step * p[k].gives, 0);
/** Only what is really given up. */
export const cleanPay = (pay: Pay): Pay => Object.fromEntries(PAYMENTS.flatMap(k => (pay[k] ? [[k, pay[k]]] : [])));
