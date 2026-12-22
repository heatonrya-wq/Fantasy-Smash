// Fantasy scoring: per-game points, set averaging, set-win bonus, weekly sums.

export interface StatLine {
  kos: number;
  ko_assists: number;
  stocks_lost: number;
  sds: number;
  team_kills: number;
  stocks_remaining: number;
  damage_dealt: number;
  damage_to_partner: number;
  spike_kos: number;
  item_kos: number;
  last_standing: boolean;
  game_win: boolean;
  shutout?: boolean;
  comeback?: boolean;
}

export interface Weights {
  game_win: number;
  ko: number;
  ko_assist: number;
  stock_lost: number;
  sd: number;
  team_kill: number;
  stock_remaining: number;
  damage_per_100: number;
  partner_damage_per_100: number;
  spike_ko: number;
  item_ko: number;
  shutout: number;
  comeback: number;
  last_standing: number;
}

/** Losing a stock costs nothing by itself since December 22, 2026. An admin can still give it points for a season. */
export const V1_WEIGHTS: Weights = {
  game_win: 3, ko: 2, ko_assist: 1, stock_lost: 0, sd: -2, team_kill: -3, stock_remaining: 1,
  damage_per_100: 1, partner_damage_per_100: -1, spike_ko: 1, item_ko: 1, shutout: 2, comeback: 2, last_standing: 1,
};
export const V1_SET_WIN_BONUS = 5;

const r2 = (n: number) => Math.round(n * 100) / 100;

export function gamePoints(s: StatLine, w: Weights = V1_WEIGHTS) {
  const b: Record<string, number> = {
    game_win: s.game_win ? w.game_win : 0,
    kos: s.kos * w.ko,
    ko_assists: s.ko_assists * w.ko_assist,
    stocks_lost: s.stocks_lost * w.stock_lost,
    sds: s.sds * w.sd,
    team_kills: s.team_kills * w.team_kill,
    stocks_remaining: s.stocks_remaining * w.stock_remaining,
    damage_dealt: r2((s.damage_dealt / 100) * w.damage_per_100),
    damage_to_partner: r2((s.damage_to_partner / 100) * w.partner_damage_per_100),
    spike_kos: s.spike_kos * w.spike_ko,
    item_kos: s.item_kos * w.item_ko,
    shutout: s.game_win && s.shutout ? w.shutout : 0,
    comeback: s.game_win && s.comeback ? w.comeback : 0,
    last_standing: s.last_standing ? w.last_standing : 0,
  };
  for (const k of Object.keys(b)) if (b[k] === 0) delete b[k];
  return { total: r2(Object.values(b).reduce((a, v) => a + v, 0)), breakdown: b };
}

/** How many of each scored thing happened in one game, under the same keys as `gamePoints`' breakdown. Damage is in percent. */
export function scoredCounts(s: StatLine): Record<string, number> {
  return {
    game_win: s.game_win ? 1 : 0, kos: s.kos, ko_assists: s.ko_assists, stocks_lost: s.stocks_lost, sds: s.sds, team_kills: s.team_kills,
    stocks_remaining: s.stocks_remaining, damage_dealt: Number(s.damage_dealt), damage_to_partner: Number(s.damage_to_partner),
    spike_kos: s.spike_kos, item_kos: s.item_kos, shutout: 1, comeback: 1, last_standing: 1,
  };
}

/** Points for one fighter in one set: average of game points, plus the bonus if their team won the set. */
export function setPoints(games: StatLine[], wonSet: boolean, w: Weights = V1_WEIGHTS, bonus = V1_SET_WIN_BONUS) {
  if (!games.length) throw new Error('a set needs at least one game');
  const per = games.map(g => gamePoints(g, w));
  const avg = r2(per.reduce((a, p) => a + p.total, 0) / per.length);
  const setBonus = wonSet ? bonus : 0;
  return { avg_game_points: avg, set_win_bonus: setBonus, total: r2(avg + setBonus), games: per };
}

export function weeklyPoints(setTotals: number[]) {
  return r2(setTotals.reduce((a, b) => a + b, 0));
}
