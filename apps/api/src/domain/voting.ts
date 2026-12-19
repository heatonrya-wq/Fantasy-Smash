// Vote tallies, blind swap shuffles and waiver processing (pure logic, no DB).

export interface Ballot { optionId: string; weight: number }

/** Weighted tally. Ties break by the option order given (first listed wins), so results are deterministic. */
export function tally(options: string[], ballots: Ballot[]) {
  const totals = new Map(options.map(o => [o, 0]));
  for (const b of ballots) {
    if (!totals.has(b.optionId)) throw new Error(`ballot for unknown option ${b.optionId}`);
    totals.set(b.optionId, totals.get(b.optionId)! + b.weight);
  }
  let winner = options[0];
  for (const o of options) if (totals.get(o)! > totals.get(winner)!) winner = o;
  const votes = [...totals.values()].reduce((a, b) => a + b, 0);
  return { winner: votes > 0 ? winner : null, totals: Object.fromEntries(totals), votes };
}

export interface SwapEntry { teamId: string; fighterId: string }

/**
 * Blind swap: executes only with 2+ entries. Fighters are shuffled among entering teams so no team
 * gets its own fighter back (a random derangement). `rand` is injectable for tests.
 */
export function blindSwap(entries: SwapEntry[], rand: () => number = Math.random) {
  if (entries.length < 2) return { executed: false as const, moves: [] };
  const n = entries.length;
  let perm: number[];
  do {
    perm = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
  } while (perm.some((p, i) => p === i));
  // team i receives the fighter entered by team perm[i]
  return {
    executed: true as const,
    moves: entries.map((e, i) => ({ teamId: e.teamId, sent: e.fighterId, received: entries[perm[i]].fighterId })),
  };
}

export interface WaiverClaim { id: string; teamId: string; add: string; drop: string | null; createdAt: number }

/**
 * Rolling waivers: process claims in priority order (1 = first). A team that wins a claim moves to the back.
 * A claim fails if the fighter is gone, the dropped fighter is no longer on the roster, or the roster would overflow.
 */
export function processWaivers(
  priority: string[], claims: WaiverClaim[], rosters: Map<string, Set<string>>, freeAgents: Set<string>, rosterSize: number,
) {
  const order = [...priority];
  const pending = [...claims].sort((a, b) => a.createdAt - b.createdAt);
  const results = new Map<string, 'won' | 'lost' | 'invalid'>();
  let progress = true;
  while (progress) {
    progress = false;
    for (const teamId of order) {
      const claim = pending.find(c => c.teamId === teamId && !results.has(c.id));
      if (!claim) continue;
      const roster = rosters.get(teamId)!;
      if (!freeAgents.has(claim.add)) { results.set(claim.id, 'lost'); progress = true; break; }
      if (claim.drop && !roster.has(claim.drop)) { results.set(claim.id, 'invalid'); progress = true; break; }
      if (!claim.drop && roster.size >= rosterSize) { results.set(claim.id, 'invalid'); progress = true; break; }
      freeAgents.delete(claim.add);
      roster.add(claim.add);
      if (claim.drop) { roster.delete(claim.drop); freeAgents.add(claim.drop); }
      results.set(claim.id, 'won');
      order.splice(order.indexOf(teamId), 1);
      order.push(teamId);
      progress = true;
      break; // priority changed: restart from the top
    }
  }
  for (const c of pending) if (!results.has(c.id)) results.set(c.id, 'lost');
  return { results, priority: order };
}

/** Trade veto: blocked when a majority of the other owners (excluding the two trading teams) veto. */
export function tradeVetoed(leagueTeams: number, vetoes: number, vetoEnabled: boolean) {
  if (!vetoEnabled) return false;
  const others = leagueTeams - 2;
  return others > 0 && vetoes > others / 2;
}

/** Prediction payout from the set's pre-set odds: winners get stake / p (rounded down), losers get nothing. */
export function predictionPayout(stake: number, pickProbability: number, won: boolean) {
  if (!won) return 0;
  const p = Math.min(0.95, Math.max(0.05, pickProbability));
  return Math.floor(stake / p);
}
