// What traits cost, from traitPoints.json, for the API and the website. The website's build can't follow an import of a value from
// another .ts file here by its .js name, so this file has none (types are fine).

import points from './traitPoints.json' with { type: 'json' };

/** A negative trait: another trait's effect in the game (`spirit`), or something the match gives the fighter. */
export interface Negative { id: number; trait: string; effect: string; does: { spirit?: number; startPercent?: number; stocks?: number } }
/** Every price, and the limits, in one file: traitPoints.json. A price below 0 gives points. `limit` null: as many extra traits as the points allow. */
export interface Points { limit: number | null; itemTraits: number; startPoints: number; prices: Record<string, number> }
export const POINTS: Points = points;
/** Whether the trait tests have given the prices. Until then only owners see them, marked as test prices. */
export const FINAL: boolean = points.final;
export const NEGATIVES = new Map<number, Negative>((points.negative as Negative[]).map(n => [n.id, n]));
export const priceOf = (id: number, p: Points = POINTS) => p.prices[id] ?? 0;
