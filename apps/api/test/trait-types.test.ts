import test from 'node:test';
import assert from 'node:assert/strict';
import { SPIRITS } from '../src/domain/spirits.js';
import { beatenBy, edgeText, matchups, TRAIT_TYPES, type TraitType } from '../src/domain/traitTypes.js';
import { shownSpirits } from '../src/services/spirits.js';

const side = (at: string, ...types: TraitType[]) => types.map((type, i) => ({ fighter: `${at}${i}`, type }));

test('attack beats grab, grab beats shield, shield beats attack, and neutral has no part in it', () => {
  const over = (a: TraitType, b: TraitType) => matchups([side('a', a), side('b', b)])[0]![0]!.over.length > 0;
  assert.deepEqual(TRAIT_TYPES.flatMap(a => TRAIT_TYPES.filter(b => over(a, b)).map(b => `${a}>${b}`)), ['attack>grab', 'shield>attack', 'grab>shield']);
});

test('only opponents count, and a team with one of each is always even', () => {
  assert.deepEqual(matchups([side('a', 'attack', 'grab'), side('b', 'grab', 'shield')]).map(s => s.map(f => f.over)), [[['b0'], ['b1']], [[], ['a0']]]);
  for (const x of TRAIT_TYPES) for (const y of TRAIT_TYPES) for (const z of TRAIT_TYPES) {
    const [ours, theirs] = matchups([side('a', 'attack', 'shield', 'grab'), side('b', x, y, z)]).map(s => s.reduce((n, f) => n + f.over.length, 0));
    assert.equal(ours, theirs, `${x} ${y} ${z}`);
  }
});

test('each fighter’s matchups in words, with the numbers only when asked', () => {
  const [[fox]] = matchups([side('a', 'attack'), side('b', 'grab', 'shield', 'neutral', 'grab')]) as any;
  assert.deepEqual([fox.over, fox.under], [['b0', 'b3'], ['b1']]);
  assert.deepEqual([edgeText(fox, false), edgeText(fox, true), edgeText({ over: [], under: [] })], ['Hits b0 and b3 harder, and b1 weaker', 'Hits b0 and b3 30% harder, and b1 15% weaker', null]);
  assert.deepEqual(TRAIT_TYPES.map(beatenBy), [null, 'shield', 'grab', 'attack']);
});

test('a locked match shows the type of each main trait', () => {
  const grab = [...SPIRITS.values()].find(s => s.offered && s.role === 'primary' && s.type === 3)!;
  assert.deepEqual(shownSpirits({ fox: { copy: 'c', id: grab.id, level: 4, supports: [] } }), { fox: { id: grab.id, name: grab.trait, type: 'grab', level: 4, extras: [], extraIds: [] } });
});
