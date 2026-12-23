// Every trait can cost points or give them: its price alone says which (made-up prices).

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { balance, bringsItem, catchable, CONTAGIOUS, drawSpirits, GETTING_OLD, isExtra, isNegative, NEGATIVES, pickProblem, POINTS, priceOf, SPIRITS, usableSpirits, type OwnedSpirits } from '../src/domain/spirits.js';
import { against } from '../src/domain/traitPairs.js';

const real = { ...POINTS.prices }, offered = [...SPIRITS.values()].filter(s => s.offered), HOARDER = 10404, SLOWPOKE = 10002;
afterEach(() => { for (const k of Object.keys(POINTS.prices)) delete POINTS.prices[k]; Object.assign(POINTS.prices, real); });
beforeEach(() => { POINTS.prices[plain] = 0; });
const plain = offered.find(s => s.role === 'primary' && !s.effect)!.id, helper = offered.find(s => s.role === 'support' && s.effect && !s.needs && !against(s.id).length)!.id;
const everything = Array.from({ length: 200 }, (_, i) => i), owned = (more: Partial<OwnedSpirits> = {}): OwnedSpirits => ({ copies: {}, levels: { a: 9, b: 9, c: 9 }, stocks: 4, usable: new Set([...usableSpirits(new Set(everything)), ...NEGATIVES.keys()]), week: { more: true, left: 9, full: [] }, ...more });
const why = (extras: number[], main = plain) => pickProblem({ fighter: 'a', main, extras }, owned());

test('a trait that helps costs points and one that hurts gives them, wherever they are written down', t => {
  const start = POINTS.startPoints; POINTS.startPoints = 0; t.after(() => { POINTS.startPoints = start; });
  POINTS.prices[HOARDER] = 3; POINTS.prices[helper] = -3; POINTS.prices[SLOWPOKE] = 0;
  assert.deepEqual([HOARDER, helper, SLOWPOKE, plain].map(id => isNegative(id)), [false, true, true, false]);
  assert.deepEqual([why([HOARDER]), why([HOARDER, helper]), why([helper])], ['no_points', null, null]);
  POINTS.prices[plain] = -2;
  assert.deepEqual([isNegative(plain), balance(plain, []), why([HOARDER, helper]), why([HOARDER])], [true, 2, null, 'no_points']);
});

test('a contagious fighter passes on what hurts now', () => {
  POINTS.prices[HOARDER] = 3; POINTS.prices[helper] = -3;
  const from = { fighter: 'a', main: plain, extras: [CONTAGIOUS, HOARDER, helper] }, item = offered.filter(s => s.role === 'support' && bringsItem(s.id)).map(s => s.id);
  assert.deepEqual(catchable(from, { fighter: 'b', main: plain, extras: [] }, owned()), [helper]);
  POINTS.prices[item[3]!] = -3;
  const brings = { ...from, extras: [CONTAGIOUS, item[3]!] };
  assert.deepEqual([[], item.slice(0, 3)].map(extras => catchable(brings, { fighter: 'b', main: plain, extras }, owned())), [[item[3]], []], 'never a fourth item');
});

test('nobody is paid for an effect that can’t happen', () => {
  const needy = offered.find(s => s.role === 'support' && s.needs === 'items')!.id, has = (appear: number[]) => usableSpirits(new Set(appear), { appear: new Set(appear), teamAttack: true }).has(needy);
  assert.equal(has([]), true, 'it costs points, so taking it is the owner’s own loss');
  POINTS.prices[needy] = -3;
  assert.deepEqual([has([]), has([104]), has([13])], [false, false, true]);
});

test('whatever the prices are, what is drawn is legal', () => {
  const ids = [...offered.map(s => s.id), ...NEGATIVES.keys()];
  let gives = 0, costs = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rand = rng(seed);
    for (const id of ids) POINTS.prices[id] = isExtra(id) ? Math.floor(rand() * 21) - 10 : Math.floor(rand() * 21) - 5;
    for (const o of [owned(), owned({ old: { a: 1 } })]) for (const got of drawSpirits([], ['a', 'b', 'c'], o, rand)) {
      assert.equal(pickProblem(got, o), null, `seed ${seed}: ${JSON.stringify(got)}, ${got.extras?.map(x => priceOf(x))}`);
      if (o.old && got.fighter === 'a' && got.main) assert.ok(got.extras!.includes(GETTING_OLD));
      for (const x of got.extras ?? []) if (NEGATIVES.has(x) && priceOf(x) > 0) costs++; else if (!NEGATIVES.has(x) && priceOf(x) < 0) gives++;
    }
  }
  assert.ok(gives > 5 && costs > 5, `${gives} ${costs}`);
});
