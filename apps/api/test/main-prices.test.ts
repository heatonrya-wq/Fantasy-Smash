// Main traits that cost points (docs/manager-mode.md, Points), with made-up prices.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { drawSpirits, NEGATIVES, pickProblem, POINTS, priceOf, SPIRITS, usableSpirits, type OwnedSpirits, type Points } from '../src/domain/spirits.js';
import { cheapMain } from '../src/domain/traitPoints.js';

const mains = [...SPIRITS.values()].filter(s => s.offered && s.role === 'primary').sort((a, b) => a.attack! + a.defense! - b.attack! - b.defense!).map(s => s.id);
/** From `least` for the weakest to `top` for the strongest. */
const prices = (top: number, least = 0): Points => ({ ...POINTS, prices: { ...POINTS.prices, ...Object.fromEntries(mains.map((id, i) => [id, least + Math.round(i / (mains.length - 1) * (top - least))])) } });
const dear = mains.at(-1)!, owned = (level: number, negative = false): OwnedSpirits => ({ copies: { c: dear }, levels: { f: level }, stocks: 3, usable: new Set([...usableSpirits(new Set()), ...(negative ? NEGATIVES.keys() : [])]) });

test('whoever chooses nothing gets a legal choice, with a cheap main trait', () => {
  for (const p of [prices(6), prices(20), prices(40), prices(30, 7)]) for (const level of [1, 2, 9]) for (const negative of [false, true]) for (let seed = 1; seed < 40; seed++) {
    const o = owned(level, negative), [got] = drawSpirits([], ['f'], o, rng(seed), p);
    assert.equal(pickProblem(got!, o, p), null);
    assert.ok(got!.main !== null && got!.main !== 'c', 'not the dear copy, though it is their own');
    assert.ok(priceOf(got!.main as number, p) <= Math.max(cheapMain(p), Math.min(...mains.map(id => priceOf(id, p)))));
    assert.ok(!got!.pay?.stocks);
  }
});

test('their own copy still comes first when it is cheap', () => {
  const o = { ...owned(5), copies: { c: mains[0]! } };
  for (let seed = 1; seed < 20; seed++) assert.equal(drawSpirits([], ['f'], o, rng(seed), prices(20))[0]!.main, 'c');
});

test('a dear main trait has to be paid for, and one no payment covers is refused', () => {
  const p = prices(20), why = (o: OwnedSpirits, more: object) => pickProblem({ fighter: 'f', main: 'c', ...more }, o, p);
  assert.deepEqual([why(owned(9), { extras: [] }), why(owned(9), { extras: [], pay: { levels: 4 } }), why(owned(9), {}), why(owned(1), {}), why(owned(1), { extras: [10101], pay: { percent: 60 } })], ['no_points', null, null, 'no_points', 'bad_trait']);
  for (let seed = 1; seed < 40; seed++) assert.equal(pickProblem(drawSpirits([{ fighter: 'f', main: 'c' }], ['f'], owned(9), rng(seed), p)[0]!, owned(9), p), null, 'chosen with random extras');
});
