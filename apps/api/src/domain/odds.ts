// Placeholder "computer odds" until the simulation harness supplies real numbers.
// Calibrated to the balance targets: a Lvl 5 pair beats a Lvl 9 pair ~22% per game, home adds ~8 points at even strength.

const K = 0.316; // logit per level of average-level difference
const HOME_LOGIT = 0.32;

export function gameWinProbability(homeAvgLevel: number, awayAvgLevel: number) {
  const x = K * (homeAvgLevel - awayAvgLevel) + HOME_LOGIT;
  return 1 / (1 + Math.exp(-x));
}

/** Probability of winning a best-of-n set given an independent per-game probability p. */
export function setWinProbability(p: number, bestOf: number) {
  const need = Math.ceil(bestOf / 2);
  let total = 0;
  // win `need` games, losing k < need first
  for (let k = 0; k < need; k++) total += binom(need - 1 + k, k) * p ** need * (1 - p) ** k;
  return total;
}

function binom(n: number, k: number) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export function setOdds(homeLevels: number[], awayLevels: number[], bestOf: number) {
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const p = setWinProbability(gameWinProbability(avg(homeLevels), avg(awayLevels)), bestOf);
  return { home: Math.round(p * 1000) / 1000, away: Math.round((1 - p) * 1000) / 1000 };
}

/** Deterministic PRNG for seeding (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
