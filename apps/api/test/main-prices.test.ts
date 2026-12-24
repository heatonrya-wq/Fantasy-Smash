// What a new season's traits cost, with the trait tests' points as they are ("now" in traitPoints.json).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { balance, drawSpirits, pickProblem, POINTS, priceOf, SPIRITS, usableSpirits, type OwnedSpirits } from '../src/domain/spirits.js';
import { cheapMain, isNegative, measured, nowOf, paid, pointsOf, tenths, NEGATIVES, NOW } from '../src/domain/traitPoints.js';

const season = measured(), mains = [...SPIRITS.values()].filter(s => s.offered && s.role === 'primary').map(s => s.id), prices = mains.map(id => priceOf(id, season));
const all = (): OwnedSpirits => ({ copies: {}, points: season, levels: { a: 9, b: 9, c: 9 }, stocks: 4, usable: usableSpirits(new Set(Array.from({ length: 200 }, (_, i) => i))), week: { more: true, left: 5, full: [] } });

test('every main trait has a price, the weakest none', () => {
  assert.ok(mains.every(id => id in season.prices));
  assert.deepEqual([Math.min(...prices), Math.max(...prices) > 10], [0, true]);
});

test('there are cheap ones to draw, and what is drawn is always legal', () => {
  assert.ok(prices.filter(p => p <= cheapMain(season)).length >= 10);
  for (let seed = 1; seed < 200; seed++) for (const got of drawSpirits([], ['a', 'b', 'c'], all(), rng(seed))) {
    assert.equal(pickProblem(got, all()), null);
    assert.ok(balance(got.main as number, got.extras!, season, got.pay, 9) >= 0);
  }
});

test('the dearest main trait can be paid for', () => {
  const dear = mains[prices.indexOf(Math.max(...prices))]!;
  assert.equal(pickProblem({ fighter: 'a', main: dear, extras: [], pay: { levels: 4, stocks: 1 } }, all()), null);
  assert.equal(pickProblem({ fighter: 'a', main: dear, extras: [] }, all()), 'no_points');
});

test('a trait whose measured points are on the wrong side is free until the tests are sure', t => {
  const unclear = Object.keys(NOW.prices).map(Number).filter(id => !NOW.turned.includes(id) && (NEGATIVES.has(id) ? nowOf(id)! > 0 : nowOf(id)! < 0));
  assert.ok(unclear.length && unclear.every(id => priceOf(id, season) === 0));
  t.after(() => { NOW.turned.length = 0; });
  NOW.turned.push(unclear[0]!);
  assert.equal(priceOf(unclear[0]!, measured()), nowOf(unclear[0]!));
  assert.equal(isNegative(unclear[0]!, priceOf(unclear[0]!, measured())), !NEGATIVES.has(unclear[0]!));
});

test('a CPU level gives more from 5 down, and points stay in tenths', () => {
  const { levels, levelsBelow5: low } = NOW.pay;
  assert.deepEqual([[9, 4], [9, 6], [6, 2], [5, 1], [3, 2]].map(([level, n]) => paid({ levels: n! }, season.pay, level)), [4 * levels, 4 * levels + 2 * low, levels + low, low, 2 * low].map(tenths));
});

test('a season keeps the points it was made with, and one from before that the older ones with free main traits', () => {
  assert.equal(pointsOf({ traitPoints: season }), season);
  const old = pointsOf({});
  assert.deepEqual([old.startPoints, old.pay, Math.max(...mains.map(id => priceOf(id, old)))], [0, POINTS.pay, 0]);
});
