// Getting Old and Contagious, which the site does itself (docs/negative-traits.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { ageIn, catchable, CONTAGIOUS, forMatch, GETTING_OLD, NEGATIVES, pickProblem, settled, SPIRITS, spread, type OwnedSpirits, type Pick } from '../src/domain/spirits.js';
import points from '../src/domain/traitPoints.json' with { type: 'json' };
import { emptyTeam, planProblems, stillOwned } from '../src/domain/weekPlan.js';

points.off.length = 0; // off for now, tested as if they weren't
for (const s of SPIRITS.values()) if (s.offered && s.role === 'primary') (points.prices as Record<string, number>)[s.id] = 0; // what a main trait costs has a test of its own (main-prices.test.ts)
const GLASS = 10101, SLOW = 10002, main = [...SPIRITS.values()].find(s => s.offered && s.role === 'primary' && !s.effect)!.id, quick = [...SPIRITS.values()].find(s => s.offered && s.role === 'primary' && s.effect === 'Speed ↑')!.id;
const o = (more: Partial<OwnedSpirits> = {}): OwnedSpirits => ({ copies: {}, levels: { a: 9, b: 9, c: 9 }, stocks: 3, usable: new Set([main, quick, ...NEGATIVES.keys()]), week: { more: true, left: 5, full: [] }, ...more });
const has = (fighter: string, extras: number[] | undefined, m: number | null = main): Pick => ({ fighter, main: m, ...(extras ? { extras } : {}) });
const owned = (s = o()) => ({ fighters: ['a', 'b', 'c'], items: [], pokemon: [], assists: [], spirits: s });
const plan = (traits: Pick[], fighters = ['a', 'b']) => ({ teams: { A: { ...emptyTeam(), fighters } }, leftOut: [], traits });

test('Getting Old adds 3% a week, stops at 60%, and can’t be chosen when hardly any weeks are left', () => {
  assert.deepEqual([ageIn(4, 4), ageIn(6, 4), ageIn(40, 1), ageIn(3, 4)], [3, 9, 60, 0]);
  assert.equal(pickProblem(has('a', [GETTING_OLD]), o()), null);
  assert.equal(pickProblem(has('a', [GETTING_OLD]), o({ week: { more: true, left: 2, full: [] } })), 'cant_hurt');
  assert.equal(pickProblem(has('a', [GETTING_OLD]), o({ week: { more: false, left: 0, full: [] }, old: { a: 1 } })), null, 'whoever has it keeps it to the end');
  assert.deepEqual(forMatch({ supports: [GETTING_OLD, CONTAGIOUS] }, 3), { supports: [] }, 'the match PC never hears of them');
});

test('a fighter keeps Getting Old, chosen or carried on', () => {
  const old = o({ old: { a: 1 } });
  assert.deepEqual(stillOwned(plan([has('a', [GLASS])]), ['A'], owned(old), 2).traits, [has('a', [GETTING_OLD, GLASS])]);
  assert.deepEqual(settled([{ fighter: 'a', main }, { fighter: 'b', main }], ['a', 'b'], old), [has('a', [GETTING_OLD]), has('b', [])]);
  assert.deepEqual(settled([], ['a'], old), [has('a', undefined, null)], 'its percent stays without any trait');
});

test('Contagious passes one other negative trait on, never itself, one that stays, or one that doesn’t go with the teammate’s', () => {
  const sick = has('a', [CONTAGIOUS, GETTING_OLD, GLASS, SLOW]);
  assert.deepEqual([catchable(sick, has('b', []), o()), catchable(sick, has('b', [GLASS]), o()), catchable(sick, has('b', [], quick), o()), catchable(sick, has('b', [], null), o()), catchable(has('a', [GLASS]), has('b', []), o())], [[GLASS, SLOW], [SLOW], [GLASS], [], []]);
  for (let seed = 1; seed < 40; seed++) {
    const got = spread(['a', 'b', 'c'], [sick, has('b', []), has('c', [CONTAGIOUS, GLASS])], o(), rng(seed));
    assert.ok(got.length >= 1 && got.length <= 2 && got.every(c => c.fighter !== c.from && [GLASS, SLOW].includes(c.trait)));
    assert.equal(new Set(got.map(c => c.fighter)).size, got.length, 'nobody catches two');
  }
  assert.deepEqual(spread(['a'], [sick, has('b', [])], o(), rng(1)), [], 'only teammates');
});

test('nobody is paid for Contagious when no teammate can catch anything', () => {
  const codes = (traits: Pick[], fighters?: string[], size = 2) => planProblems(plan(traits, fighters), ['A'], owned(), size).map(p => p.code);
  assert.deepEqual(codes([has('a', [CONTAGIOUS])]), ['nothing_to_catch'], 'nothing to pass on');
  assert.deepEqual(codes([has('a', [CONTAGIOUS, GLASS]), has('b', [GLASS])]), ['nothing_to_catch']);
  assert.deepEqual(codes([has('a', [CONTAGIOUS, GLASS]), has('b', undefined, null)]), ['nothing_to_catch']);
  assert.deepEqual([codes([has('a', [CONTAGIOUS, GLASS]), has('b', [])]), codes([has('a', [CONTAGIOUS, GLASS])]), codes([has('a', [CONTAGIOUS, GLASS])], ['a'])], [[], ['nothing_to_catch'], []], 'an open place can still catch it, a teammate without traits can’t');
  assert.deepEqual(codes([has('a', [CONTAGIOUS, GLASS])], ['a'], 1), ['nothing_to_catch']);
  assert.deepEqual(stillOwned(plan([has('a', [CONTAGIOUS, GLASS]), has('b', [GLASS])]), ['A'], owned(), 2).traits, [has('a', [GLASS]), has('b', [GLASS])], 'one that carried on goes');
});
