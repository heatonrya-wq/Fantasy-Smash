// Traits an owner can't put together on one fighter (apps/api/src/domain/traitPairs.json).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawSpirits, isExtra, NEGATIVES, pickProblem, POINTS, SPIRITS, traitName, type OwnedSpirits } from '../src/domain/spirits.js';
import pairs from '../src/domain/traitPairs.json' with { type: 'json' };
import { against, ATTACKS, together, UNKNOWN } from '../src/domain/traitPairs.js';
import { rng } from '../src/domain/odds.js';

const id = (name: string) => [...NEGATIVES.values()].find(n => n.trait === name)?.id ?? [...SPIRITS.values()].find(s => s.offered && s.trait === name)!.id;
const main = [...SPIRITS.values()].find(s => s.offered && s.role === 'primary' && !s.effect)!.id;
const o: OwnedSpirits = { copies: {}, levels: { f: 9 }, stocks: 3, usable: new Set([...[...SPIRITS.values()].filter(s => s.offered).map(s => s.id), ...NEGATIVES.keys()]), week: { more: true, full: [] } };
const why = (m: number, ...extras: string[]) => pickProblem({ fighter: 'f', main: m, extras: extras.map(id), pay: { levels: 8 } }, o);

test('every name in the file is a trait’s, or one that is still coming', () => {
  assert.deepEqual(UNKNOWN, []);
  assert.deepEqual((pairs.coming as string[]).filter(n => [...NEGATIVES.values()].some(t => t.trait === n) || [...SPIRITS.values()].some(s => s.offered && s.trait === n)), [], 'built now: take it out of "coming"');
  for (const n of Object.values<string[]>(pairs.without).flat()) assert.ok(ATTACKS.includes(n), n);
});

test('nobody is paid twice for one loss, or paid for one that is cancelled', () => {
  assert.deepEqual([why(main, 'Bad With Elements', 'Flammable'), why(main, 'Slowpoke', 'Quick Feet'), why(main, 'No Double Jump', 'Spare Jump'), why(main, 'Slowpoke', 'Glass Jaw')], ['traits_clash', 'traits_clash', 'traits_clash', null]);
  assert.equal(why(id('Crafty Sprinter'), 'Slowpoke'), 'traits_clash', 'the main trait counts');
  for (const n of NEGATIVES.keys()) for (const x of against(n)) assert.ok(against(x.id).some(y => y.id === n), `${traitName(n)} and ${traitName(x.id)} rule each other out`);
  assert.deepEqual([against(id('Bad With Elements')).find(x => x.id === id('Flammable'))!.why, against(id('Flammable')).find(x => x.id === id('Bad With Elements'))!.why], ['covers', 'covered']);
});

test('chance never puts them together', () => {
  let negative = 0;
  for (let seed = 1; seed < 400; seed++) for (const p of drawSpirits([], ['f'], o, rng(seed), { ...POINTS, startPoints: 0 })) {
    assert.equal(pickProblem(p, o), null);
    assert.equal(together([p.main as number, ...p.extras!]), null);
    negative += p.extras!.filter(x => isExtra(x) && NEGATIVES.has(x)).length;
  }
  assert.ok(negative > 100);
});
