// What main traits cost, with the prices as they are (traitPoints.json, from the trait tests).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { balance, drawSpirits, pickProblem, POINTS, priceOf, SPIRITS, usableSpirits, type OwnedSpirits } from '../src/domain/spirits.js';
import { cheapMain } from '../src/domain/traitPoints.js';

const mains = [...SPIRITS.values()].filter(s => s.offered && s.role === 'primary').map(s => s.id), prices = mains.map(id => priceOf(id));
const all = (): OwnedSpirits => ({ copies: {}, levels: { a: 9, b: 9, c: 9 }, stocks: 4, usable: usableSpirits(new Set(Array.from({ length: 200 }, (_, i) => i))), week: { more: true, left: 5, full: [] } });

test('every main trait has a price, the weakest none', () => {
  assert.ok(mains.every(id => id in POINTS.prices));
  assert.deepEqual([Math.min(...prices), Math.max(...prices) > 10], [0, true]);
});

test('there are cheap ones to draw, and what is drawn is always legal', () => {
  assert.ok(prices.filter(p => p <= cheapMain()).length >= 10);
  for (let seed = 1; seed < 200; seed++) for (const got of drawSpirits([], ['a', 'b', 'c'], all(), rng(seed))) {
    assert.equal(pickProblem(got, all()), null);
    assert.ok(balance(got.main as number, got.extras!, POINTS, got.pay) >= 0);
  }
});

test('the dearest main trait can be paid for', () => {
  const dear = mains[prices.indexOf(Math.max(...prices))]!;
  assert.equal(pickProblem({ fighter: 'a', main: dear, extras: [], pay: { levels: 3 } }, all()), null);
  assert.equal(pickProblem({ fighter: 'a', main: dear, extras: [] }, all()), 'no_points');
});
