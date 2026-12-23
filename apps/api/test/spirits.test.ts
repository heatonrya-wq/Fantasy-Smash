// The rules of spirits in a manager season (docs/manager-mode.md, step M.8).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/domain/odds.js';
import { balance, bringsItem, drawSpirits, forMatch, isExtra, levelAt, NEGATIVES, pickProblem, POINTS, SPIRITS, traitName, usableSpirits, xpNeeded, type OwnedSpirits, type Points } from '../src/domain/spirits.js';
import { emptyTeam, fillPlan, planProblems, stillOwned } from '../src/domain/weekPlan.js';

const usable = usableSpirits(new Set()), all = [...usable].map(id => SPIRITS.get(id)!), mains = all.filter(s => s?.role === 'primary').map(s => s.id), good = all.filter(s => s?.role === 'support').map(s => s.id);
const mine: OwnedSpirits = { copies: { c1: mains[0]!, c2: mains[1]! }, usable };
// Prices of our own, so the real ones can change: 1 for every extra trait, and negative ones give 2.
const set = (more: Partial<Points> = {}): Points => ({ limit: null, itemTraits: 3, startPoints: 0, prices: Object.fromEntries([...[...SPIRITS.values()].filter(s => s.role === 'support').map(s => [s.id, 1]), ...[...NEGATIVES.keys()].map(n => [n, -2])]), ...more });
const [hurt, worse] = [...NEGATIVES.keys()] as [number, number];

test('levels take the XP the game asks for', () => {
  assert.deepEqual([1, 10, 25, 50, 75, 99].map(l => xpNeeded(590, l)), [0, 309, 1140, 4255, 12558, 33330]); // Claus, from the game
  assert.deepEqual([0, 308, 309, 4255, 33329, 33330, 99999].map(xp => levelAt(590, xp)), [1, 9, 10, 50, 98, 99, 99]);
  for (const s of all) if (s?.role === 'primary') { assert.ok(s.xp! > 0); assert.equal(levelAt(s.id, xpNeeded(s.id, 40)), 40, s.name); }
});

test('only what is on offer, fits and is theirs', () => {
  const beamSword = [...SPIRITS.values()].find(s => s.offered && s.needs === 50)!;
  assert.ok(!usable.has(beamSword.id) && usableSpirits(new Set([50])).has(beamSword.id), 'an item-giver needs its item on the list');
  const why = (main: any, extras?: any) => pickProblem({ fighter: 'f', main, extras }, mine, set()), [one, two, three] = good as [number, number, number];
  assert.deepEqual([why('c1'), why(mains[2]), why(null), why(undefined), why('c1', [one, hurt, two])], [null, null, null, null, null]);
  assert.deepEqual([why('c2', [one]), why('c1', [one, two, three, hurt]), why('c1', [one, one]), why('c1', [mains[1]]), why('other'), why('constructor'), why(one), why(beamSword.id), why(null, [one]), why(1.5), why('c1', 'x')],
    ['no_points', 'no_points', 'used_twice', 'bad_trait', 'not_yours', 'not_yours', 'bad_trait', 'bad_trait', 'needs_a_main', 'bad_trait', 'bad_trait']);
});

test('the limits: how many extra traits, how many that bring an item, and points that are never below zero', () => {
  const items = [...SPIRITS.values()].filter(s => s.offered && bringsItem(s.id)), o: OwnedSpirits = { copies: {}, usable: usableSpirits(new Set(items.map(s => s.needs as number))) };
  const givers = items.filter(s => s.role === 'support').map(s => s.id), itemMain = items.find(s => s.role === 'primary')?.id, plain = mains.find(m => !bringsItem(m))!;
  const why = (main: number, extras: number[] | undefined, p: Points) => pickProblem({ fighter: 'f', main, extras }, o, p);
  assert.equal(why(plain, [hurt, worse, ...givers.slice(0, 3)], set()), null);
  assert.equal(why(plain, [hurt, worse, ...givers.slice(0, 4)], set()), 'too_many_items');
  if (itemMain) assert.equal(why(itemMain, [hurt, worse, ...givers.slice(0, 3)], set()), 'too_many_items', 'the main one counts');
  assert.equal(why(plain, [hurt, good[0]!, good[1]!, worse], set({ limit: 3 })), 'too_many_traits');
  assert.equal(why(plain, [...NEGATIVES.keys(), ...good.filter(g => !bringsItem(g)).slice(0, 18)], set()), null, 'without a limit only the points count');
  const dear = (price: number, more = {}) => { const p = set(more); return { ...p, prices: { ...p.prices, [plain]: price } }; };
  assert.deepEqual([why(plain, [], dear(2)), why(plain, [hurt], dear(2)), why(plain, undefined, dear(4)), why(plain, undefined, dear(4, { limit: 1 }))], ['no_points', null, null, 'no_points'], 'a main trait can cost points too');
});

test('the shared file has a price for every trait, and today’s limit is 3', () => {
  const offered = [...SPIRITS.values()].filter(s => s.offered).map(s => s.id);
  assert.deepEqual(Object.keys(POINTS.prices).map(Number).sort((a, b) => a - b), [...offered, ...NEGATIVES.keys()].sort((a, b) => a - b));
  assert.ok(Object.values(POINTS.prices).every(Number.isInteger));
  for (const n of NEGATIVES.keys()) assert.ok(POINTS.prices[n]! < 0 && !SPIRITS.has(n));
  assert.deepEqual([POINTS.limit, POINTS.itemTraits], [3, 3]);
  const names = [...offered, ...NEGATIVES.keys()].map(id => traitName(id)!.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('negative traits become the game’s effects, a start percent and a stock fewer', () => {
  const by = (name: string) => [...NEGATIVES.values()].find(n => n.trait === name)!.id;
  assert.deepEqual(forMatch([good[0]!, by('Lead Shoes'), by('Bruised'), by('Battered'), by('Short-Lived')], 3), { supports: [good[0], 204], startPercent: 90, stocks: 2 });
  assert.deepEqual(forMatch([good[0]!, by('Short-Lived')], 1), { supports: [good[0]] });
  assert.ok(usableSpirits(new Set(), 2).has(by('Short-Lived')) && !usableSpirits(new Set(), 1).has(by('Short-Lived')), 'no points for a stock that can’t be taken');
});

test('what is drawn always fits, whatever the prices and limits', () => {
  const o: OwnedSpirits = { copies: mine.copies, usable: usableSpirits(new Set([...SPIRITS.values()].flatMap(s => (typeof s.needs === 'number' ? [s.needs] : [])))) };
  const dear = set({ limit: 3 }); for (const [i, m] of mains.entries()) dear.prices[m] = i % 9; // some cost more than three negative traits give
  let negative = 0, plenty = 0;
  for (const p of [POINTS, set(), set({ limit: 3 }), set({ startPoints: 4 }), dear]) for (let seed = 1; seed < 60; seed++) for (const got of drawSpirits([], ['a', 'b', 'c', 'd'], o, rng(seed), p)) {
    assert.equal(pickProblem(got, o, p), null);
    const main = typeof got.main === 'string' ? o.copies[got.main]! : got.main as number;
    assert.ok(balance(main, got.extras!, p) >= 0 && got.extras!.every(isExtra));
    negative += got.extras!.filter(x => NEGATIVES.has(x)).length; plenty += +(got.extras!.length > 3);
  }
  assert.ok(negative > 100 && plenty > 10);
});

test('what is left open is drawn: their own copies first, and extra traits that fit', () => {
  for (let seed = 1; seed < 100; seed++) {
    const got = drawSpirits([{ fighter: 'a', main: null }, { fighter: 'b', main: 'c2', extras: [] }], ['a', 'b', 'c', 'd'], mine, rng(seed));
    assert.deepEqual([got[0]!.main, got[1], got[2]!.main], [null, { fighter: 'b', main: 'c2', extras: [] }, 'c1']);
    assert.equal(typeof got[3]!.main, 'number', 'and then a new one');
    for (const p of got) assert.equal(pickProblem(p, mine), null);
  }
});

test('in a week plan spirits stay with their fighter, and one that was traded drops out', () => {
  const owned = { fighters: ['a', 'b'], items: [], pokemon: [], assists: [], spirits: mine }, plan = (traits: any[]) => ({ teams: { A: { ...emptyTeam(), fighters: ['a'] }, B: emptyTeam() }, leftOut: [], traits });
  assert.deepEqual(planProblems(plan([{ fighter: 'a', main: 'c1' }, { fighter: 'b', main: 'c2' }]), ['A', 'B'], owned, 1), []);
  assert.equal(planProblems(plan([{ fighter: 'a', main: 'c1' }, { fighter: 'b', main: 'c1' }]), ['A', 'B'], owned, 1)[0]!.code, 'used_twice');
  assert.equal(planProblems(plan([{ fighter: 'a', level: 99 }]), ['A', 'B'], owned, 1)[0]!.code, 'bad_plan');
  assert.equal(planProblems(plan([{ fighter: 'a', main: 'c1' }]), ['A', 'B'], { ...owned, spirits: undefined }, 1)[0]!.code, 'no_traits');
  assert.deepEqual(stillOwned(plan([{ fighter: 'a', main: 'gone' }, { fighter: 'b', main: 'c2' }]), ['A', 'B'], owned, 1).traits, [{ fighter: 'b', main: 'c2' }]);
  assert.deepEqual(stillOwned(plan([{ fighter: 'b', main: 'c2', extras: good.slice(0, 5) }]), ['A', 'B'], owned, 1).traits, [{ fighter: 'b', main: 'c2' }], 'extra traits that no longer fit go, the main one stays');
  const full = fillPlan(plan([{ fighter: 'b', main: 'c2', extras: [] }]), owned, 1, rng(1));
  assert.deepEqual([full.teams.B!.fighters, full.traits!.find(p => p.fighter === 'b')], [['b'], { fighter: 'b', main: 'c2', extras: [] }]);
  assert.equal(full.traits!.length, 2);
});
