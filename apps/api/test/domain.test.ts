import { test } from 'node:test';
import { gameHandicap, hostOf } from '../src/services/matches.js';
import { MELEE_CHARACTERS, MELEE_HOME_STAGES, MELEE_STAGES, homeStages } from '../src/seed/catalog.js';
import assert from 'node:assert/strict';
import { gamePoints, setPoints, type StatLine } from '../src/domain/scoring.js';
import { leagueDefaults, snakeOrder, roundRobin, fantasyPlayoffPlan, rankFantasy } from '../src/domain/leagueRules.js';
import { standings, playoffSeeds, overallSeedOrder, earlyClinches, chemistry, playoffHomeIsHigherSeed } from '../src/domain/cpuLeague.js';
import { pickWinners, tally, blindSwap, processWaivers, tradeVetoed, predictionPayout } from '../src/domain/voting.js';

const base: StatLine = {
  kos: 0, ko_assists: 0, stocks_lost: 0, sds: 0, team_kills: 0, stocks_remaining: 0, damage_dealt: 0,
  damage_to_partner: 0, spike_kos: 0, item_kos: 0, last_standing: false, game_win: false,
};

test('every scoring row', () => {
  const cases: Array<[Partial<StatLine>, number]> = [
    [{ game_win: true }, 3], [{ kos: 1 }, 2], [{ ko_assists: 1 }, 1], [{ stocks_lost: 1 }, -1], [{ sds: 1 }, -2],
    [{ team_kills: 1 }, -3], [{ stocks_remaining: 1 }, 1], [{ damage_dealt: 100 }, 1], [{ damage_to_partner: 100 }, -1],
    [{ spike_kos: 1 }, 1], [{ item_kos: 1 }, 1], [{ game_win: true, shutout: true }, 5], [{ game_win: true, comeback: true }, 5],
    [{ last_standing: true }, 1], [{ shutout: true }, 0], [{ comeback: true }, 0],
  ];
  for (const [s, pts] of cases) assert.equal(gamePoints({ ...base, ...s }).total, pts, JSON.stringify(s));
});

test('strong Lvl 9 game is about 10 points', () => {
  const p = gamePoints({ ...base, game_win: true, kos: 2, ko_assists: 1, stocks_lost: 1, stocks_remaining: 2, damage_dealt: 150 });
  assert.equal(p.total, 10.5);
});

test('set averaging: a 2-0 sweep and a 2-1 set count equally per game', () => {
  const g = { ...base, game_win: true, kos: 2 };
  const l = { ...base, kos: 2 };
  const sweep = setPoints([g, g], true);
  const close = setPoints([g, l, g], true);
  assert.equal(sweep.avg_game_points, 7);
  assert.equal(close.avg_game_points, 6);
  assert.equal(sweep.total, 12);
  assert.equal(close.total, 11);
  assert.equal(setPoints([l, l], false).total, 4);
});

test('league size defaults match the spec table', () => {
  const t = (n: number) => { const d = leagueDefaults(n); return [d.rosterSize, d.starters, d.playoffTeams]; };
  assert.deepEqual(t(2), [12, 6, 0]);
  assert.deepEqual(t(3), [8, 5, 0]);
  assert.deepEqual(t(4), [6, 4, 2]);
  assert.deepEqual(t(6), [4, 3, 2]);
  assert.deepEqual(t(8), [3, 2, 3]);
  assert.deepEqual(t(12), [2, 2, 4]);
  for (let n = 2; n <= 12; n++) assert.ok(leagueDefaults(n).rosterSize * n <= 26, `pool fits for ${n}`);
  assert.equal(leagueDefaults(3).tradeVeto, false);
  assert.equal(leagueDefaults(6).regularWeeks, 11);
  assert.equal(leagueDefaults(8).regularWeeks, 10);
  assert.throws(() => leagueDefaults(13));
});

test('snake order reverses every round', () => {
  assert.deepEqual(snakeOrder(3, 3), [0, 1, 2, 2, 1, 0, 0, 1, 2]);
});

test('round robin: everyone plays once per week and meets everyone', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const weeks = roundRobin(ids, 5);
  const seen = new Set<string>();
  for (const w of weeks) {
    const inWeek = w.flat();
    assert.equal(new Set(inWeek).size, 6);
    for (const [x, y] of w) seen.add([x, y].sort().join());
  }
  assert.equal(seen.size, 15);
  const odd = roundRobin(['a', 'b', 'c'], 3);
  assert.ok(odd.every(w => w.length === 1));
});

test('fantasy ranking: wins, then points for', () => {
  const r = rankFantasy([
    { id: 'x', wins: 3, losses: 1, ties: 0, pointsFor: 100 },
    { id: 'y', wins: 3, losses: 1, ties: 0, pointsFor: 120 },
    { id: 'z', wins: 4, losses: 0, ties: 0, pointsFor: 50 },
  ]);
  assert.deepEqual(r.map(x => x.id), ['z', 'y', 'x']);
  assert.equal(fantasyPlayoffPlan(0, 12).length, 0);
  assert.equal(fantasyPlayoffPlan(3, 11)[0].byes![0], 1);
});

test('cpu standings with head-to-head tiebreak and playoff seeds', () => {
  const teams = [
    { id: 'A', division: 'd1', conference: 'c1' }, { id: 'B', division: 'd1', conference: 'c1' },
    { id: 'C', division: 'd2', conference: 'c1' }, { id: 'D', division: 'd2', conference: 'c1' },
  ];
  const res = [
    { home: 'A', away: 'B', homeGames: 1, awayGames: 2, week: 1 },
    { home: 'A', away: 'C', homeGames: 2, awayGames: 0, week: 1 },
    { home: 'B', away: 'D', homeGames: 0, awayGames: 2, week: 2 },
    { home: 'C', away: 'D', homeGames: 2, awayGames: 1, week: 2 },
  ];
  const s = standings(teams, res);
  // A and B are 1-1; B beat A head to head
  assert.ok(s.findIndex(r => r.id === 'B') < s.findIndex(r => r.id === 'A'));
  assert.equal(s.find(r => r.id === 'B')!.divisionRank, 1);
  const seeds = playoffSeeds(s);
  assert.equal(seeds.filter(x => x.via === 'division').length, 2);
  assert.equal(seeds.filter(x => x.via === 'wildcard').length, 1);
  assert.equal(overallSeedOrder(s, seeds).length, 3);
  assert.equal(playoffHomeIsHigherSeed(1), true);
  assert.equal(playoffHomeIsHigherSeed(2), false);
  assert.equal(playoffHomeIsHigherSeed(5), true);
});

test('chemistry follows the spec', () => {
  assert.equal(chemistry(0, false, 7).state, 'neutral');
  assert.deepEqual(chemistry(4, false, 7), { state: 'half', levelMod: 0, handicapMod: 0.125, effectiveLevel: 7 });
  assert.deepEqual(chemistry(8, false, 7), { state: 'full', levelMod: 0, handicapMod: 0.25, effectiveLevel: 7 });
  assert.deepEqual(chemistry(8, false, 9), { state: 'full', levelMod: 0, handicapMod: 0.25, effectiveLevel: 9 });
  // A season can still give levels. A level 9 can't go higher, so it gets handicap instead.
  const own = { halfAtSets: 4, fullAtSets: 8, penaltySets: 4, fullHandicap: 1, fullLevels: 1 };
  assert.deepEqual(chemistry(8, false, 7, own), { state: 'full', levelMod: 1, handicapMod: 1, effectiveLevel: 8 });
  assert.deepEqual(chemistry(8, false, 9, own), { state: 'full', levelMod: 0, handicapMod: 2, effectiveLevel: 9 });
  assert.deepEqual(chemistry(2, true, 6), { state: 'penalty', levelMod: -1, handicapMod: 0, effectiveLevel: 5 });
  assert.equal(chemistry(4, true, 6).state, 'neutral');
  assert.equal(chemistry(8, true, 6).state, 'half');
  assert.equal(chemistry(12, true, 6).state, 'full');
});

test('weighted tally, with ties settled at random', () => {
  const t = tally(['a', 'b', 'c'], [{ optionId: 'b', weight: 2 }, { optionId: 'c', weight: 2 }, { optionId: 'a', weight: 1 }]);
  assert.equal(t.winner, null, 'a tie has no winner until voting closes');
  assert.equal(tally(['a', 'b'], [{ optionId: 'b', weight: 1 }]).winner, 'b');
  const won = { a: 0, b: 0, c: 0 } as Record<string, number>;
  for (let i = 0; i < 4000; i++) { const p = pickWinners(t.totals); assert.ok(p.tied && p.winners.length === 1); won[p.winners[0]!]!++; }
  assert.equal(won.a, 0, 'only tied options can win');
  assert.ok(Math.abs(won.b! - 2000) < 200, `about even: ${won.b}`); // over 6 standard deviations
  assert.deepEqual(pickWinners({ a: 3, b: 2, c: 2, d: 0 }, 1), { winners: ['a'], tied: false });
  const two = pickWinners({ a: 3, b: 2, c: 2 }, 2);
  assert.ok(two.tied && two.winners[0] === 'a' && two.winners.length === 2);
  assert.equal(pickWinners({ a: 2, b: 2, c: 1 }, 2).tied, false, 'both tied options got in');
  assert.deepEqual(pickWinners({ a: 0 }, 1), { winners: [], tied: false });
  assert.equal(t.votes, 5);
  assert.equal(tally(['a', 'b'], []).winner, null);
  assert.throws(() => tally(['a'], [{ optionId: 'z', weight: 1 }]));
});

test('blind swap needs two teams and never returns a fighter to its team', () => {
  assert.equal(blindSwap([{ teamId: 't1', fighterId: 'f1' }]).executed, false);
  const two = blindSwap([{ teamId: 't1', fighterId: 'f1' }, { teamId: 't2', fighterId: 'f2' }]);
  assert.deepEqual(two.moves.map(m => m.received), ['f2', 'f1']);
  let seed = 1;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let trial = 0; trial < 200; trial++) {
    const n = 2 + (trial % 6);
    const entries = Array.from({ length: n }, (_, i) => ({ teamId: `t${i}`, fighterId: `f${i}` }));
    const r = blindSwap(entries, rand);
    assert.ok(r.executed);
    assert.ok(r.moves.every(m => m.sent !== m.received));
    assert.deepEqual(r.moves.map(m => m.received).sort(), entries.map(e => e.fighterId).sort());
  }
});

test('rolling waivers: winner moves to the back', () => {
  const rosters = new Map([['t1', new Set(['a', 'b'])], ['t2', new Set(['c', 'd'])], ['t3', new Set(['e', 'f'])]]);
  const fa = new Set(['x', 'y']);
  const claims = [
    { id: 'c1', teamId: 't1', add: 'x', drop: 'a', createdAt: 1 },
    { id: 'c2', teamId: 't2', add: 'x', drop: 'c', createdAt: 2 },
    { id: 'c3', teamId: 't2', add: 'y', drop: 'c', createdAt: 3 },
    { id: 'c4', teamId: 't1', add: 'y', drop: 'b', createdAt: 4 },
  ];
  const r = processWaivers(['t1', 't2', 't3'], claims, rosters, fa, 2);
  assert.equal(r.results.get('c1'), 'won');
  assert.equal(r.results.get('c2'), 'lost');
  assert.equal(r.results.get('c3'), 'won');
  assert.equal(r.results.get('c4'), 'lost');
  assert.deepEqual(r.priority, ['t3', 't1', 't2']);
  assert.ok(rosters.get('t1')!.has('x') && fa.has('a'));
});

test('trade veto majority and prediction payouts', () => {
  assert.equal(tradeVetoed(6, 3, true), true);
  assert.equal(tradeVetoed(6, 2, true), false);
  assert.equal(tradeVetoed(3, 1, false), false);
  assert.equal(predictionPayout(100, 0.5, true), 200);
  assert.equal(predictionPayout(100, 0.5, false), 0);
  assert.equal(predictionPayout(100, 0.99, true), 105);
});

test('themed home stages: any pairing gets four different stages and no stage goes unused', () => {
  const stages = new Set(MELEE_STAGES.map(([, slug]) => slug));
  const fighters = MELEE_CHARACTERS.map(([, slug]) => slug);
  assert.deepEqual(Object.keys(MELEE_HOME_STAGES).sort(), [...fighters].sort());
  assert.ok(Object.values(MELEE_HOME_STAGES).flat().every(slug => stages.has(slug)));
  assert.equal(new Set(Object.values(MELEE_HOME_STAGES).flatMap(list => list.slice(0, 2))).size, stages.size);
  for (const a of fighters) for (const b of fighters) {
    if (a === b) continue;
    const pool = homeStages(a, b).flat();
    assert.equal(new Set(pool).size, 4, `${a} + ${b}`);
    for (const own of [a, b].flatMap(f => MELEE_HOME_STAGES[f].slice(0, 2))) assert.ok(pool.includes(own));
  }
});

test('the home handicap follows the host of each game', () => {
  assert.deepEqual([1, 2, 3].map(g => hostOf('regular', g)), ['home', 'home', 'home']);
  assert.deepEqual([1, 2, 3, 4, 5].map(g => hostOf('playoff', g)), ['home', 'away', 'home', 'away', 'home']);
  assert.deepEqual([gameHandicap(5, true, 1), gameHandicap(5, false, 1), gameHandicap(9, true, 1), gameHandicap(5, true, 0.25)], [6, 5, 9, 5.25]);
});

test('early clinches are never wrong, however the season ends', () => {
  let seed = 7;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const teams = [4, 3, 3, 3].flatMap((size, d) => Array.from({ length: size }, (_, i) => ({ id: `${d}${i}`, division: `d${d}`, conference: `c${d >> 1}` })));
  const finish = (known: any[], left: any[], favorite?: string, unlucky?: string) => {
    const rows = standings(teams, [...known, ...left.map(g => {
      const homeWins = favorite && [g.home, g.away].includes(favorite) ? g.home === favorite : unlucky && [g.home, g.away].includes(unlucky) ? g.away === unlucky : rand() < 0.5;
      return { ...g, homeGames: homeWins ? 2 : 0, awayGames: homeWins ? 0 : 2 };
    })]);
    const seeds = playoffSeeds(rows);
    return { order: overallSeedOrder(rows, seeds), seeds };
  };
  const seen: Record<string, number> = {};
  for (let season = 0; season < 40; season++) {
    const strength = new Map(teams.map(t => [t.id, rand()]));
    const games = Array.from({ length: 2 }, () => teams.flatMap((a, i) => teams.slice(i + 1).map(b => ({ home: a.id, away: b.id, week: 1, order: rand() })))).flat().sort((a, b) => a.order - b.order);
    for (const played of [100, 125, 145, 153]) {
      const known = games.slice(0, played).map(g => { const w = rand() < 0.5 + (strength.get(g.home)! - strength.get(g.away)!) * 0.8; return { ...g, homeGames: w ? 2 : 1, awayGames: w ? 1 : 2 }; });
      const left = games.slice(played);
      const found = earlyClinches(standings(teams, known), new Map(teams.map(t => [t.id, left.filter(g => [g.home, g.away].includes(t.id)).length])));
      for (const [id, clinch] of found) {
        seen[clinch] = (seen[clinch] ?? 0) + 1;
        for (let ending = 0; ending < 12; ending++) {
          const { order, seeds } = finish(known, left, clinch === 'eliminated' ? id : undefined, clinch === 'eliminated' ? undefined : id);
          const place = order.indexOf(id) + 1;
          if (clinch === 'eliminated') assert.equal(place, 0);
          else assert.ok(place > 0, `${clinch} but missed the playoffs`);
          if (clinch === 'bye') assert.ok(place <= 2);
          if (clinch === 'division' || clinch === 'bye') assert.equal(seeds.find(x => x.teamId === id)!.via, 'division');
        }
      }
    }
  }
  for (const kind of ['bye', 'division', 'playoff', 'eliminated']) assert.ok(seen[kind]! > 5, `${kind} was seen ${seen[kind]} times`);
});
