// League-size defaults, snake order, fantasy schedules and playoff cutoffs.

export interface LeagueDefaults {
  rosterSize: number;
  starters: number;
  playoffTeams: number; // 0 = no playoff, best record wins
  tradeVeto: boolean;
  regularWeeks: number; // fantasy regular season length inside the 12-week CPU regular season
}

const ROSTER: Record<number, [number, number]> = {
  2: [12, 6], 3: [8, 5], 4: [6, 4], 5: [4, 3], 6: [4, 3],
  7: [3, 2], 8: [3, 2], 9: [2, 2], 10: [2, 2], 11: [2, 2], 12: [2, 2],
};

export function leagueDefaults(teams: number, seasonRegularWeeks = 12, sizes?: Pick<LeagueDefaults, 'rosterSize' | 'starters' | 'playoffTeams'>): LeagueDefaults {
  if (!Number.isInteger(teams) || teams < 2 || teams > 12) throw new Error('leagues have 2 to 12 teams');
  const [rosterSize, starters, wanted] = sizes ? [sizes.rosterSize, sizes.starters, sizes.playoffTeams] : [...ROSTER[teams], teams <= 3 ? 0 : teams <= 6 ? 2 : teams <= 9 ? 3 : 4];
  const playoffTeams = fitPlayoffs(wanted, seasonRegularWeeks), playoffWeeks = fantasyPlayoffWeeks(playoffTeams);
  return { rosterSize, starters, playoffTeams, tradeVeto: teams > 3, regularWeeks: seasonRegularWeeks - playoffWeeks };
}

/** Pick order for a snake draft: returns fantasy team index per overall pick (1-based picks -> array index). */
export function snakeOrder(teams: number, rounds: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < teams; i++) out.push(r % 2 === 0 ? i : teams - 1 - i);
  }
  return out;
}

/** Round-robin head-to-head pairs for `weeks` weeks (circle method; odd counts get a bye = null). */
export function roundRobin<T>(ids: T[], weeks: number): Array<Array<[T, T]>> {
  const arr: (T | null)[] = [...ids];
  if (arr.length % 2) arr.push(null);
  const n = arr.length;
  const rounds: Array<Array<[T, T]>> = [];
  let cur = arr;
  for (let r = 0; r < n - 1; r++) {
    const pairs: Array<[T, T]> = [];
    for (let i = 0; i < n / 2; i++) {
      const a = cur[i], b = cur[n - 1 - i];
      if (a !== null && b !== null) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    cur = [cur[0], cur[n - 1], ...cur.slice(1, n - 1)];
  }
  return Array.from({ length: weeks }, (_, w) => rounds[w % rounds.length]);
}

export const fantasyPlayoffWeeks = (playoffTeams: number) => (playoffTeams === 0 ? 0 : playoffTeams === 2 ? 1 : 2);

/** A very short season has smaller playoffs, or none, so at least one week is left to decide who gets in. */
export const fitPlayoffs = (playoffTeams: number, seasonWeeks: number) => (seasonWeeks < 2 ? 0 : seasonWeeks < 3 ? Math.min(playoffTeams, 2) : playoffTeams);

export interface FantasyRecord { id: string; wins: number; losses: number; ties: number; pointsFor: number }

export function rankFantasy(records: FantasyRecord[]): FantasyRecord[] {
  return [...records].sort((a, b) =>
    (b.wins + b.ties / 2) - (a.wins + a.ties / 2) || b.pointsFor - a.pointsFor || a.id.localeCompare(b.id));
}

/** Teams that can't reach the playoffs any more. left: regular games each still has to play. Before the last one only sure cases count: points can still change a tie. */
export function missedPlayoffs(records: FantasyRecord[], left: Map<string, number>, places: number): string[] {
  if (!places) return [];
  if (![...left.values()].some(n => n > 0)) return rankFantasy(records).slice(places).map(r => r.id);
  const has = (r: FantasyRecord) => r.wins + r.ties / 2;
  return records.filter(t => records.filter(r => has(r) > has(t) + (left.get(t.id) ?? 0)).length >= places).map(t => t.id);
}

/** Fantasy playoff bracket for the league's playoff size. Returns week -> pairings by seed (1-based). */
export function fantasyPlayoffPlan(playoffTeams: number, firstPlayoffWeek: number) {
  if (playoffTeams === 0) return [];
  if (playoffTeams === 2) return [{ week: firstPlayoffWeek, round: 'final', pairs: [[1, 2]] }];
  if (playoffTeams === 3) return [
    { week: firstPlayoffWeek, round: 'semifinal', pairs: [[2, 3]], byes: [1] },
    { week: firstPlayoffWeek + 1, round: 'final', pairs: [[1, 0]] }, // 0 = winner of the semifinal
  ];
  if (playoffTeams === 4) return [
    { week: firstPlayoffWeek, round: 'semifinal', pairs: [[1, 4], [2, 3]] },
    { week: firstPlayoffWeek + 1, round: 'final', pairs: [[0, 0]] },
  ];
  throw new Error(`unsupported playoff size ${playoffTeams}`);
}
