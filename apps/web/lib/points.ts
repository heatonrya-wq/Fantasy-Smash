// What each fantasy point was for, in plain words. The keys are the scoring breakdown's (apps/api/src/domain/scoring.ts).
import type { PointGame } from './types';

/** Singular and plural, in the order they are listed. Damage keys are written as a percentage instead. */
const LABELS: Record<string, [string, string]> = {
  game_win: ['win', 'wins'],
  kos: ['KO', 'KOs'],
  ko_assists: ['assist', 'assists'],
  spike_kos: ['spike KO', 'spike KOs'],
  item_kos: ['item KO', 'item KOs'],
  damage_dealt: ['damage to opponents', 'damage to opponents'],
  stocks_remaining: ['stock left', 'stocks left'],
  last_standing: ['last one standing', 'games last one standing'],
  shutout: ['shutout win', 'shutout wins'],
  comeback: ['comeback win', 'comeback wins'],
  stocks_lost: ['stock lost', 'stocks lost'],
  sds: ['SD', 'SDs'],
  team_kills: ['KO on a teammate', 'KOs on teammates'],
  damage_to_partner: ['damage to teammates', 'damage to teammates'],
};
const DAMAGE = new Set(['damage_dealt', 'damage_to_partner']);
/** Things that happen once in a game: one of them reads without a number, like "win +3". */
const ONCE = new Set(['game_win', 'shutout', 'comeback', 'last_standing']);
const ORDER = Object.keys(LABELS);

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Up to two decimals, without trailing zeros, with a real minus sign. */
export const num = (n: number) => String(r2(n)).replace('-', '−');
export const signed = (n: number) => (n > 0 ? '+' : '') + num(n);

/** "2 KOs", "1 SD", "win", "240% damage to opponents". Unknown keys still read as words. */
export function label(key: string, count: number | null) {
  const [one, many] = LABELS[key] ?? [key.replace(/_/g, ' '), key.replace(/_/g, ' ')];
  if (count === null) return one;
  if (DAMAGE.has(key)) return `${Math.round(count)}% ${one}`;
  if (ONCE.has(key) && count === 1) return one;
  return `${num(count)} ${count === 1 ? one : many}`;
}

export interface Explained { lines: Array<{ key: string; text: string; points: number }>; sum: number; games: number; average: number }

/** Adds up a fighter's games in one match: each kind of point across all games, then the average per game. */
export function explain(games: PointGame[]): Explained {
  const by = new Map<string, { count: number | null; points: number }>();
  for (const g of games) for (const i of g.items) {
    const was = by.get(i.key);
    by.set(i.key, { count: was?.count === null || i.count === null ? null : (was?.count ?? 0) + i.count, points: (was?.points ?? 0) + i.points });
  }
  const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  const lines = [...by].sort(([a], [b]) => rank(a) - rank(b)).map(([key, v]) => ({ key, text: label(key, v.count), points: r2(v.points) }));
  const sum = r2(games.reduce((a, g) => a + g.total, 0));
  return { lines, sum, games: games.length, average: games.length ? r2(sum / games.length) : 0 };
}

/** One line, like "2 KOs +4, 1 SD −2, win +3, averaged over 3 games". */
export const sentence = (e: Explained) =>
  `${e.lines.map(l => `${l.text} ${signed(l.points)}`).join(', ')}, averaged over ${e.games} ${e.games === 1 ? 'game' : 'games'}`;
