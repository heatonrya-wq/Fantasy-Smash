// The rules of an owner's week plan (docs/manager-mode.md, A week).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { emptyTeam, fillPlan, keepHomes, planProblems, stillOwned, unplaced, type Plan } from '../src/domain/weekPlan.js';

const owned = { fighters: ['a', 'b', 'c', 'd'], items: ['i1', 'i2', 'i3', 'i4', 'i5'], pokemon: ['p1'], assists: [] };
const plan = (x: Partial<Plan['teams'][string]> = {}, leftOut: string[] = []): Plan => ({ teams: { A: { ...emptyTeam(), ...x }, B: emptyTeam() }, leftOut });

test('what is unset is drawn, and nothing is used twice', () => {
  for (let seed = 1; seed < 200; seed++) {
    const p = fillPlan(plan({ fighters: ['b'], items: ['i1', 'i2'] }, ['i5']), owned, 2, rng(seed)), all = Object.values(p.teams).flatMap(t => [...t.fighters, ...t.items, ...t.pokemon]);
    assert.deepEqual([p.teams.A!.fighters[0], p.teams.A!.fighters.length, p.teams.B!.fighters.length], ['b', 2, 2]);
    assert.deepEqual([p.teams.A!.items, p.teams.B!.items.length], [['i1', 'i2'], 2], 'things go where there are fewest');
    assert.equal(new Set(all).size, all.length);
    assert.ok(!all.includes('i5'), 'left out on purpose');
    assert.deepEqual(unplaced(p, owned), { fighters: [], items: [], pokemon: [], assists: [] });
  }
});

test('what is no longer owned drops out', () => {
  const p = stillOwned(plan({ fighters: ['a', 'x'], items: ['i1', 'gone'], homesOut: ['x'] }, ['i2', 'gone2']), ['A', 'B'], owned, 2);
  assert.deepEqual([p.teams.A, p.leftOut], [{ ...emptyTeam(), fighters: ['a'], items: ['i1'] }, ['i2']]);
});

test('a team keeps two home stages', () => {
  const homes = { a: 's1', b: 's2', c: 's3', d: 's2' }, out = (fighters: string[], homesOut: string[]) => keepHomes({ fighters, homesOut }, homes).homesOut;
  assert.deepEqual([out(['a', 'b', 'c'], ['a']), out(['a', 'b', 'c'], ['a', 'b']), out(['a', 'b', 'c'], ['a', 'b', 'c']), out(['a', 'b', 'd'], ['b']), out(['a', 'b', 'd'], ['b', 'd']), out(['a'], ['a'])], [['a'], ['a'], ['a'], ['b'], ['b'], []]);
  const three = { ...owned, fighters: ['a', 'b', 'c'] };
  for (let seed = 1; seed < 50; seed++) assert.ok(fillPlan(plan({ fighters: ['a', 'b'], homesOut: ['a', 'b'] }), three, 3, rng(seed), homes).teams.A!.homesOut.length <= 1);
});

test('a wrong plan is refused with a reason', () => {
  const code = (p: unknown) => planProblems(p, ['A', 'B'], owned, 2, { a: 's1', b: 's2', c: 's3', d: 's2' })[0]?.code ?? null;
  assert.equal(code(plan({ fighters: ['a', 'b'], homesOut: [] })), null);
  assert.equal(code(plan({ fighters: ['b', 'd'], homesOut: ['b'] })), null, 'two fighters with the same home');
  assert.equal(code(plan({ fighters: ['a', 'b'], homesOut: ['a'] })), 'needs_a_home', 'two stages stay');
  assert.equal(code(plan({ fighters: ['a', 'b'], homesOut: ['a', 'b'] })), 'needs_a_home');
  assert.equal(code(plan({ fighters: ['a', 'b', 'c'] })), 'team_too_big');
  assert.equal(code(plan({ fighters: ['x'] })), 'not_yours');
  assert.equal(code(plan({ items: ['p1'] })), 'not_yours');
  assert.equal(code({ teams: { A: { ...emptyTeam(), fighters: ['a'] }, B: { ...emptyTeam(), fighters: ['a'] } }, leftOut: [] }), 'used_twice');
  assert.equal(code(plan({ items: ['i1'] }, ['i1'])), 'used_twice');
  assert.equal(code({ teams: { C: emptyTeam() }, leftOut: [] }), 'not_your_team');
  assert.equal(planProblems({ teams: { A: { ...emptyTeam(), fighters: ['x', 'a'] }, B: { ...emptyTeam(), fighters: ['a', 'y'] } }, leftOut: [] }, ['A', 'B'], owned, 2).length, 3, 'all of them at once');
  for (const bad of [null, 5, {}, { teams: [], leftOut: [] }, { teams: { A: null }, leftOut: [] }, { teams: { A: { ...emptyTeam(), extra: 1 } }, leftOut: [] }]) assert.equal(code(bad), 'bad_plan');
});
