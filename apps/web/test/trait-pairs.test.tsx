import test from 'node:test';
import assert from 'node:assert/strict';
import { barred, fits, type TraitList } from '../lib/traits';

const x = (id: number, name: string, price: number, more = {}) => ({ id, name, price, item: false, effect: null, ...more });
const list = { on: true, xpPerMatch: 0, testPrices: true, startPoints: 9, limit: 58, itemLimit: 3, attacks: ['specials', 'grabs'], main: [{ id: 1, name: 'Sprinter', price: 0, item: false }],
  extra: [x(2, 'Slowpoke', -2, { not: [{ id: 1, why: 'opposite' }, { id: 3, why: 'opposite' }] }), x(3, 'Quick Feet', 2, { not: [{ id: 2, why: 'opposite' }] }), x(4, 'Elements', -3, { not: [{ id: 5, why: 'covers' }] }), x(5, 'Flammable', -1, { not: [{ id: 4, why: 'covered' }] }),
    x(6, 'Nothing Special', -9, { stops: ['specials'] }), x(7, 'Personal Space', -3, { stops: ['grabs'] })] } as unknown as TraitList;

test('a trait that can’t go with the others isn’t offered, and the list says why', () => {
  const sprinter = list.main[0]!, plain = { ...sprinter, id: 99 }, why = (main: typeof sprinter, held: number[], id: number) => barred(list, main, held, list.extra.find(e => e.id === id)!);
  assert.deepEqual([why(sprinter, [], 2), why(plain, [], 2), why(plain, [2], 3), why(plain, [3], 2), why(plain, [4], 5), why(plain, [5], 4), why(plain, [6], 7), why(plain, [], 7)],
    ['Sprinter cancels it', null, 'cancels Slowpoke', 'Quick Feet cancels it', 'already part of Elements', 'already includes Flammable', 'no attacks would be left', null]);
  assert.deepEqual(fits(list, plain, [4, 6]).map(e => e.id), [2, 3]);
  assert.equal(barred({ ...list, attacks: undefined, extra: list.extra.map(({ not: _, stops: _s, ...e }) => e) } as TraitList, plain, [2], x(3, 'Quick Feet', 2)), null, 'an older API');
});
