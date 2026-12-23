// The rules of spirits in a manager season (docs/manager-mode.md, step M.8).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { drawSpirits, levelAt, pickProblem, SPIRITS, usableSpirits, xpNeeded, type OwnedSpirits } from '../src/domain/spirits.js';
import { emptyTeam, fillPlan, planProblems, stillOwned } from '../src/domain/weekPlan.js';

const usable = usableSpirits(new Set()), all = [...usable].map(id => SPIRITS.get(id)!), slots = (n: number) => all.find(s => s.role === 'primary' && s.slots === n)!.id, cost = (n: number) => all.filter(s => s.role === 'support' && s.cost === n).map(s => s.id);
const mine: OwnedSpirits = { copies: { c1: slots(3), c2: slots(1) }, usable };

test('levels take the XP the game asks for', () => {
  assert.deepEqual([1, 10, 25, 50, 75, 99].map(l => xpNeeded(590, l)), [0, 309, 1140, 4255, 12558, 33330]); // Claus, from the game
  assert.deepEqual([0, 308, 309, 4255, 33329, 33330, 99999].map(xp => levelAt(590, xp)), [1, 9, 10, 50, 98, 99, 99]);
  for (const s of all) if (s.role === 'primary') { assert.ok(s.xp! > 0 && s.slots! >= 0); assert.equal(levelAt(s.id, xpNeeded(s.id, 40)), 40, s.name); }
});

test('only what is on offer, fits and is theirs', () => {
  const beamSword = [...SPIRITS.values()].find(s => s.offered && s.needs === 50)!;
  assert.ok(!usable.has(beamSword.id) && usableSpirits(new Set([50])).has(beamSword.id), 'an item-giver needs its item on the list');
  const why = (spirit: any, supports?: any) => pickProblem({ fighter: 'f', spirit, supports }, mine), [one, two] = cost(1) as [number, number];
  assert.deepEqual([why('c1'), why(slots(2)), why(null), why(undefined), why('c1', [one, two])], [null, null, null, null, null]);
  assert.deepEqual([why('c2', [one, two]), why(slots(1), [cost(2)[0]]), why('c1', [one, one]), why('c1', [slots(1)]), why('other'), why('constructor'), why(one), why(beamSword.id), why(null, [one]), why(1.5), why('c1', 'x')],
    ['no_slots', 'no_slots', 'used_twice', 'bad_spirit', 'not_yours', 'not_yours', 'bad_spirit', 'bad_spirit', 'needs_a_primary', 'bad_spirit', 'bad_spirit']);
});

test('what is left open is drawn: their own copies first, and supports that fit', () => {
  for (let seed = 1; seed < 100; seed++) {
    const got = drawSpirits([{ fighter: 'a', spirit: null }, { fighter: 'b', spirit: 'c2', supports: [] }], ['a', 'b', 'c', 'd'], mine, rng(seed));
    assert.deepEqual([got[0]!.spirit, got[1], got[2]!.spirit], [null, { fighter: 'b', spirit: 'c2', supports: [] }, 'c1']);
    assert.equal(typeof got[3]!.spirit, 'number', 'and then a new one');
    for (const p of got) assert.equal(pickProblem(p, mine), null);
  }
});

test('in a week plan spirits stay with their fighter, and one that was traded drops out', () => {
  const owned = { fighters: ['a', 'b'], items: [], pokemon: [], assists: [], spirits: mine }, plan = (spirits: any[]) => ({ teams: { A: { ...emptyTeam(), fighters: ['a'] }, B: emptyTeam() }, leftOut: [], spirits });
  assert.deepEqual(planProblems(plan([{ fighter: 'a', spirit: 'c1' }, { fighter: 'b', spirit: 'c2' }]), ['A', 'B'], owned, 1), []);
  assert.equal(planProblems(plan([{ fighter: 'a', spirit: 'c1' }, { fighter: 'b', spirit: 'c1' }]), ['A', 'B'], owned, 1)[0]!.code, 'used_twice');
  assert.equal(planProblems(plan([{ fighter: 'a', level: 99 }]), ['A', 'B'], owned, 1)[0]!.code, 'bad_plan');
  assert.equal(planProblems(plan([{ fighter: 'a', spirit: 'c1' }]), ['A', 'B'], { ...owned, spirits: undefined }, 1)[0]!.code, 'no_spirits');
  assert.deepEqual(stillOwned(plan([{ fighter: 'a', spirit: 'gone' }, { fighter: 'b', spirit: 'c2' }]), ['A', 'B'], owned, 1).spirits, [{ fighter: 'b', spirit: 'c2' }]);
  const full = fillPlan(plan([{ fighter: 'b', spirit: 'c2', supports: [] }]), owned, 1, rng(1));
  assert.deepEqual([full.teams.B!.fighters, full.spirits!.find(p => p.fighter === 'b')], [['b'], { fighter: 'b', spirit: 'c2', supports: [] }]);
  assert.equal(full.spirits!.length, 2);
});
