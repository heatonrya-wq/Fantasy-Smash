// Fighter stats by game: their short column names, what each means, and how a total becomes a per-game number.
import type { StatTotals } from './types';

export type StatKey = Exclude<keyof StatTotals, 'games' | 'sets' | 'games_won' | 'last_standing'> | 'win_rate' | 'points';
export interface Stat { key: StatKey; head: string; tip: string; /** Shown as a percent of damage. */ damage?: boolean; /** Only in seasons with teams. */ teams?: boolean }

export const STATS: Record<StatKey, Stat> = {
  points: { key: 'points', head: 'Pts/G', tip: 'Fantasy points per game played.' },
  win_rate: { key: 'win_rate', head: 'Win %', tip: 'Share of games played that their side won.' },
  kos: { key: 'kos', head: 'KOs', tip: 'Knockouts: opponents’ stocks they took.' },
  ko_assists: { key: 'ko_assists', head: 'Ast', tip: 'Assists: they hit an opponent shortly before someone else knocked them out.', teams: true },
  spike_kos: { key: 'spike_kos', head: 'Spk', tip: 'Spike knockouts: knocked out by a downward hit off the bottom.' },
  item_kos: { key: 'item_kos', head: 'Itm', tip: 'Item knockouts: knocked out with an item.' },
  sds: { key: 'sds', head: 'SDs', tip: 'Self-destructs: stocks lost without being hit.' },
  team_kills: { key: 'team_kills', head: 'TKs', tip: 'Team kills: knocked out their own partner.', teams: true },
  stocks_lost: { key: 'stocks_lost', head: 'Lost', tip: 'Stocks lost, by any means.' },
  stocks_left: { key: 'stocks_left', head: 'Left', tip: 'Stocks still left when the game ended.' },
  damage_dealt: { key: 'damage_dealt', head: 'Dmg', tip: 'Damage dealt to opponents, in percent.', damage: true },
  damage_taken: { key: 'damage_taken', head: 'Taken', tip: 'Damage taken, in percent.', damage: true },
};

/** Column groups for the Fighters list, so a phone never needs to scroll sideways. */
export const GROUPS: Array<{ id: string; name: string; keys: StatKey[] }> = [
  { id: 'points', name: 'Points', keys: ['points', 'win_rate', 'kos', 'damage_dealt'] },
  { id: 'kos', name: 'Knockouts', keys: ['kos', 'ko_assists', 'spike_kos', 'item_kos'] },
  { id: 'stocks', name: 'Stocks', keys: ['stocks_lost', 'stocks_left', 'sds', 'team_kills'] },
  { id: 'damage', name: 'Damage', keys: ['damage_dealt', 'damage_taken'] },
];

/** A total over `games` as a per-game number, or null when they haven't played or the API doesn't send it. */
export function perGame(t: StatTotals & { season_points?: number }, key: StatKey): number | null {
  const games = t.games ?? 0;
  if (!games) return null;
  if (key === 'points') return t.season_points === undefined ? null : t.season_points / games;
  if (key === 'win_rate') return t.games_won === undefined ? null : (100 * t.games_won) / games;
  const v = t[key];
  return v === null || v === undefined ? null : v / games;
}

/** Per-game numbers: one decimal, two for small rates, percent signs where they belong. */
export function show(key: StatKey, v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  if (key === 'win_rate') return `${Math.round(v)}%`;
  if (STATS[key].damage) return `${Math.round(v)}%`;
  return v.toFixed(key === 'points' ? 1 : 2);
}

/** "1 self-destruct", "2 self-destructs". */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
