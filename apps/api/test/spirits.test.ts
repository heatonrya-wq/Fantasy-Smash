// The rules of spirits in a manager season (docs/manager-mode.md, step M.8).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rng } from '../src/domain/odds.js';
import { balance, BEFORE, behindByPay, bringsItem, BUNDLES, carried, drawSpirits, FEW, forMatch, GAME_LIMIT, IN_GAME, isExtra, isOff, levelAt, limitOf, NEGATIVES, nowIs, paid, pickProblem, POINTS, priceOf, SPIRITS, traitName, usableSpirits, withoutOff, xpNeeded, type OwnedSpirits, type Pick, type Points } from '../src/domain/spirits.js';
import { joins } from '../src/domain/traitPairs.js';
import { emptyTeam, fillPlan, planProblems, stillOwned } from '../src/domain/weekPlan.js';

for (const s of SPIRITS.values()) if (s.offered && s.role === 'primary') POINTS.prices[s.id] = 0; // what a main trait costs has a test of its own (main-prices.test.ts)
// Every negative trait is off for now (traitPoints.json). The rules for them are tested as if they weren't.
const onOffer = usableSpirits(new Set()), usable = new Set([...onOffer, ...NEGATIVES.keys()]), all = [...usable].map(id => SPIRITS.get(id)!), mains = all.filter(s => s?.role === 'primary').map(s => s.id), good = all.filter(s => s?.role === 'support').map(s => s.id);
const mine: OwnedSpirits = { copies: { c1: mains[0]!, c2: mains[1]! }, usable, levels: { a: 5, b: 9, c: 1, d: 2, f: 3 }, stocks: 3 };
// Prices of our own, so the real ones can change: 1 for every extra trait, and negative ones give 2.
const set = (more: Partial<Points> = {}): Points => ({ limit: null, itemTraits: 3, startPoints: 0, pay: { levels: { step: 1, gives: 1 }, percent: { step: 10, max: 60, gives: 1 }, launched: { step: 10, max: 50, gives: 1 }, stocks: { step: 1, gives: 3 } }, prices: Object.fromEntries([...[...SPIRITS.values()].filter(s => s.role === 'support').map(s => [s.id, 1]), ...[...NEGATIVES.keys()].map(n => [n, -2])]), ...more });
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
    ['no_points', 'no_points', 'same_trait_twice', 'bad_trait', 'not_yours', 'not_yours', 'bad_trait', 'bad_trait', 'needs_a_main', 'bad_trait', 'bad_trait']);
});

test('a main trait that left the list is the one without an effect now, for whoever has it or had planned it', () => {
  for (const id of [287, 505, 570, 1104]) {
    const was = SPIRITS.get(id)!, is = SPIRITS.get(nowIs(id))!;
    assert.deepEqual([was.offered, was.idle, usable.has(id), usable.has(is.id), is.type, is.effect], [undefined, true, false, true, was.type, undefined]);
    assert.ok(is.attack! + is.defense! > was.attack! + was.defense! && is.trait!.endsWith('Purist'));
    assert.deepEqual(carried({ fighter: 'f', main: id, extras: [] }), { fighter: 'f', main: is.id, extras: [] });
  }
  assert.equal(nowIs(mains[0]!), mains[0]);
});

test('the limits: how many extra traits, how many that bring an item, and points that are never below zero', () => {
  const items = [...SPIRITS.values()].filter(s => s.offered && bringsItem(s.id)), o: OwnedSpirits = { copies: {}, levels: {}, stocks: 1, usable: new Set([...usableSpirits(new Set(items.map(s => s.needs as number))), ...NEGATIVES.keys()]) };
  const givers = items.filter(s => s.role === 'support').map(s => s.id), itemMain = items.find(s => s.role === 'primary')?.id, plain = mains.find(m => !bringsItem(m))!;
  const why = (main: number, extras: number[] | undefined, p: Points) => pickProblem({ fighter: 'f', main, extras }, o, p);
  assert.equal(why(plain, [hurt, worse, ...givers.slice(0, 3)], set()), null);
  assert.equal(why(plain, [hurt, worse, ...givers.slice(0, 4)], set()), 'too_many_items');
  if (itemMain) assert.equal(why(itemMain, [hurt, worse, ...givers.slice(0, 3)], set()), 'too_many_items', 'the main one counts');
  assert.equal(why(plain, [hurt, good[0]!, good[1]!, worse], set({ limit: 3 })), 'too_many_traits');
  const fitting = [...IN_GAME, ...good.filter(g => !bringsItem(g))].reduce<number[]>((held, x) => (held.length < 55 && joins([plain, ...held], x) ? [...held, x] : held), []);
  assert.equal(fitting.length, 55);
  assert.equal(why(plain, fitting, set()), null, 'without a limit only the points count');
  const free = set({ limit: null, prices: {} }), many = good.filter(g => !bringsItem(g) && joins([plain, 10011], g));
  assert.deepEqual([GAME_LIMIT, limitOf(null), limitOf(99), limitOf(3)], [58, 58, 58, 3]);
  assert.ok(many.length > GAME_LIMIT);
  assert.deepEqual([why(plain, many.slice(0, 58), free), why(plain, many.slice(0, 59), free), why(plain, many.slice(0, 59), { ...free, limit: 99 })], [null, 'too_many_traits', 'too_many_traits'], 'never more than the game holds');
  assert.deepEqual([why(plain, [10011, ...many.slice(0, 55)], free), why(plain, [10011, ...many.slice(0, 56)], free)], [null, 'too_many_traits'], 'one that is three in the game takes three places');
  const runner = readFileSync(new URL('../../../tools/runner/ultimate_spirits.py', import.meta.url), 'utf8');
  assert.equal(Number(/^MAX_SUPPORTS = (\d+)/m.exec(runner)![1]), GAME_LIMIT, 'the match PC has the same limit');
  const cheap: Points = { ...free, startPoints: 1000, prices: Object.fromEntries(many.map(id => [id, 1])) };
  assert.equal(drawSpirits([{ fighter: 'f', main: plain }], ['f'], o, Math.random, cheap)[0]!.extras!.length, FEW, 'the random draw keeps to a few');
  const dear = (price: number, more = {}) => { const p = set(more); return { ...p, prices: { ...p.prices, [plain]: price } }; };
  assert.deepEqual([why(plain, [], dear(2)), why(plain, [hurt], dear(2)), why(plain, undefined, dear(15)), why(plain, undefined, dear(14, { limit: 1 }))], ['no_points', null, null, 'no_points'], 'a main trait can cost points too');
});

test('the shared file has a price for every trait, and the only limit is the game’s', () => {
  const offered = [...SPIRITS.values()].filter(s => s.offered).map(s => s.id);
  assert.deepEqual(Object.keys(POINTS.prices).map(Number).sort((a, b) => a - b), [...offered, ...BUNDLES.keys(), ...BEFORE, ...NEGATIVES.keys()].sort((a, b) => a - b));
  assert.ok(Object.values(POINTS.prices).every(Number.isInteger));
  for (const n of NEGATIVES.keys()) assert.ok(!SPIRITS.has(n), `${n}`);
  assert.deepEqual([POINTS.limit, POINTS.itemTraits], [GAME_LIMIT, 3]);
  const names = [...offered, ...BUNDLES.keys(), ...NEGATIVES.keys()].map(id => traitName(id)!.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('a bundle is several effects in the game, and a season that ran before has the old traits instead', () => {
  const old = usableSpirits(new Set(), undefined, true), extras = (s: Set<number>) => [...s].filter(x => isExtra(x) && !NEGATIVES.has(x));
  assert.ok([...BUNDLES.keys()].every(id => onOffer.has(id) && !old.has(id) && isExtra(id) && !SPIRITS.has(id)));
  assert.ok([...BEFORE].every(id => !onOffer.has(id) && old.has(id) && traitName(id)), 'nothing on offer is in a bundle too, so no effect is bought twice');
  assert.equal(extras(old).length - extras(onOffer).length, BEFORE.size - BUNDLES.size);
  assert.deepEqual(forMatch({ supports: [11001, good[0]!] }, 3).supports, [448, 157, 295, good[0]]);
  for (const b of BUNDLES.values()) assert.ok(b.does.spirits.every(id => BEFORE.has(id)), b.trait);
  const sets = /^SETS = (.+)$/m.exec(readFileSync(new URL('../../../tools/runner/spirit_runs.py', import.meta.url), 'utf8'))![1]!;
  for (const b of BUNDLES.values()) assert.ok(sets.includes(`${b.id}: (${b.does.spirits.join(', ')})`), `the trait tests deal the same ${b.trait}`);
});

test('a negative trait that is off can’t be chosen, and leaves a plan with its points', () => {
  const pick = (extras: number[]) => ({ fighter: 'f', main: mains[0]!, extras }), offer = { ...mine, usable: onOffer };
  assert.ok([...NEGATIVES.keys()].every(id => isOff(id) !== onOffer.has(id)));
  assert.equal(pickProblem(pick([10001]), offer, set()), 'bad_trait');
  assert.deepEqual(drawSpirits([], ['a', 'b'], offer, () => 0.4).filter(p => p.extras?.some(isOff)), []);
  assert.deepEqual([withoutOff(pick([10001, good[0]!, 10002])), withoutOff<Pick>({ fighter: 'f' })], [pick([good[0]!]), { fighter: 'f' }]);
});

test('negative traits become the game’s effects, a start percent and a stock fewer', () => {
  const leadShoes = [...NEGATIVES.values()].find(n => n.trait === 'Lead Shoes')!.id;
  assert.deepEqual(forMatch({ supports: [good[0]!, leadShoes], pay: { levels: 2, percent: 30, launched: 20, stocks: 1 } }, 3), { supports: [good[0], 204], startPercent: 30, launched: 20, stocks: 2 });
  assert.deepEqual(forMatch({ supports: [good[0]!], pay: { stocks: 2 } }, 1), { supports: [good[0]] });
  assert.deepEqual(forMatch({ supports: [good[0]!, 10008, 10009] }, 3), { supports: [good[0]], startPercent: 60, stocks: 2 }, 'a match locked before December 23, 2026');
});

test('what a fighter gives up: only what it has, in whole steps, and it buys traits', () => {
  const why = (fighter: string, pay: any, extras: number[] | undefined = [], o = mine) => pickProblem({ fighter, main: 'c1', extras, pay }, o, set()), [one, two, three] = good as [number, number, number];
  assert.deepEqual([why('a', { levels: 4 }), why('a', { levels: 5 }), why('c', { levels: 1 }), why('nobody', { levels: 1 })], [null, 'bad_payment', 'bad_payment', 'bad_payment'], 'never below level 1');
  assert.deepEqual([why('a', { percent: 60 }), why('a', { percent: 70 }), why('a', { percent: 15 }), why('a', { percent: -10 }), why('a', { stocks: 2 }), why('a', { stocks: 3 }), why('a', { stocks: 1 }, [], { ...mine, stocks: 1 }), why('a', { speed: 1 }), why('a', null), why('a', { levels: '1' })],
    [null, 'bad_payment', 'bad_payment', 'bad_payment', null, 'bad_payment', 'bad_payment', 'bad_payment', 'bad_payment', 'bad_payment']);
  assert.deepEqual([why('a', { levels: 1, percent: 10 }, [one, two]), why('a', { levels: 1, percent: 10 }, [one, two, three]), why('c', {}, [one])], [null, 'no_points', 'no_points']);
  assert.deepEqual([pickProblem({ fighter: 'a', pay: { levels: 1 } }, mine, set()), pickProblem({ fighter: 'a', main: null, pay: {} }, mine, set())], ['needs_a_main', null]);
  assert.equal(paid({ levels: 2, percent: 30, launched: 10, stocks: 1 }, set().pay), 9);
});

test('Bruised, Battered and Short-Lived became payments, and a choice that no longer fits keeps its main trait', t => {
  const start = POINTS.startPoints; POINTS.startPoints = 0; t.after(() => { POINTS.startPoints = start; });
  assert.deepEqual(carried({ fighter: 'a', main: 'c1', extras: [good[0]!, 10007, 10008] }), { fighter: 'a', main: 'c1', extras: [good[0]], pay: { percent: 60 } });
  const plain = { fighter: 'a', extras: [good[0]!] }; assert.equal(carried(plain), plain);
  const two = good.filter(g => POINTS.prices[g] === 4 && !bringsItem(g)).slice(0, 1), owned = { fighters: ['a'], items: [], pokemon: [], assists: [], spirits: mine };
  const kept = (extras: number[]) => stillOwned({ teams: {}, leftOut: [], traits: [{ fighter: 'a', main: 'c1', extras }] }, [], owned, 1).traits;
  assert.deepEqual([kept([...two, 10008]), kept([...two, 10007])], [[{ fighter: 'a', main: 'c1', extras: two, pay: { percent: 60 } }], [{ fighter: 'a', main: 'c1' }]]);
});

test('no payment is an obvious pick: a level is worth five times 10%, a stock more than 60%, launched further the least', () => {
  const p = POINTS.pay, per = (k: 'percent' | 'launched') => p[k].gives / p[k].step;
  assert.equal(p.levels.gives, 5 * p.percent.gives);
  assert.ok(p.stocks.gives > p.percent.max! * per('percent') && per('launched') < per('percent'));
});

test('nobody gives up a stock without asking, nor clearly more than their traits cost', () => {
  const price = (id: number) => POINTS.prices[id] ?? 0;
  for (let seed = 1; seed < 300; seed++) for (const got of drawSpirits([], ['a', 'b', 'c', 'd'], mine, rng(seed))) {
    const spare = balance(typeof got.main === 'string' ? mine.copies[got.main]! : got.main as number, got.extras!, POINTS, got.pay);
    assert.equal(got.pay?.stocks, undefined);
    assert.ok(spare >= 0 && spare < 5 + POINTS.startPoints, `${spare} points unused`);
    if (got.pay?.percent || got.pay?.launched) assert.equal(spare, 0);
    assert.ok(got.extras!.every(x => price(x) > 0 || spare < -price(x)));
  }
});

test('fewer stocks by choice is no comeback, for the side that gave up more', () => {
  const held = { a: { supports: [], pay: { stocks: 1 } }, b: { supports: [] }, c: { supports: [10009] }, d: { supports: [], pay: { stocks: 2 } } };
  assert.deepEqual([behindByPay(['a'], ['b'], held, 3), behindByPay(['b'], ['a'], held, 3), behindByPay(['a'], ['c'], held, 3), behindByPay(['a', 'b'], ['d', 'b'], held, 3), behindByPay(['a'], ['b'], held, 1), behindByPay(['x'], ['y'], {}, 3)], [['a'], ['a'], [], ['d', 'b'], [], []]);
});

test('a payment that is chosen stays, and the rest is drawn with it', () => {
  for (let seed = 1; seed < 60; seed++) {
    const got = drawSpirits([{ fighter: 'a', main: 'c1', pay: { levels: 3 } }, { fighter: 'b', main: 'c2', pay: {} }], ['a', 'b'], mine, rng(seed));
    assert.deepEqual([got[0]!.pay, got[1]!.pay], [{ levels: 3 }, undefined]);
    for (const p of got) assert.equal(pickProblem(p, mine), null);
  }
});

test('what is drawn always fits, whatever the prices and limits', () => {
  const o: OwnedSpirits = { ...mine, usable: new Set([...usableSpirits(new Set([...SPIRITS.values()].flatMap(s => (typeof s.needs === 'number' ? [s.needs] : [])))), ...NEGATIVES.keys()]) };
  const dear = set({ limit: 3 }); for (const [i, m] of mains.entries()) dear.prices[m] = i % 30; // some cost more than a fighter can ever have
  let negative = 0, plenty = 0, gave = 0;
  for (const p of [POINTS, set(), set({ limit: 3 }), set({ startPoints: 4 }), dear]) for (let seed = 1; seed < 60; seed++) for (const got of drawSpirits([], ['a', 'b', 'c', 'd'], o, rng(seed), p)) {
    assert.equal(pickProblem(got, o, p), null);
    const main = typeof got.main === 'string' ? o.copies[got.main]! : got.main as number;
    assert.ok(balance(main, got.extras!, p, got.pay) >= 0 && got.extras!.every(isExtra));
    negative += got.extras!.filter(x => NEGATIVES.has(x)).length; if (p !== dear) assert.ok(got.extras!.length <= FEW, 'a few at most'); plenty += +(got.extras!.length === FEW); gave += +!!got.pay;
  }
  assert.deepEqual([negative > 100, plenty > 10, gave > 100], [true, true, true]);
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
  assert.deepEqual(stillOwned(plan([{ fighter: 'b', main: 'c2', extras: [], pay: { levels: 9 } }, { fighter: 'a', main: 'c1', extras: [10007], pay: { levels: 1 } }]), ['A', 'B'], owned, 1).traits, [{ fighter: 'b', main: 'c2' }, { fighter: 'a', main: 'c1', extras: [], pay: { levels: 1, percent: 30 } }]);
  const full = fillPlan(plan([{ fighter: 'b', main: 'c2', extras: [] }]), owned, 1, rng(1));
  assert.deepEqual([full.teams.B!.fighters, full.traits!.find(p => p.fighter === 'b')], [['b'], { fighter: 'b', main: 'c2', extras: [] }]);
  assert.equal(full.traits!.length, 2);
});

test('the traits the site does itself can only be taken where they can hurt', () => {
  const main = [...SPIRITS.values()].find(s => s.role === 'primary' && s.offered && priceOf(s.id) === 0)!.id;
  const o = (week: object): any => ({ copies: { c1: main }, levels: { f: 5 }, usable: new Set([main, 10502, 10504]), stocks: 3, week: { more: true, full: [], ...week } });
  const wrong = (extra: number, week: object) => pickProblem({ fighter: 'f', main: 'c1', extras: [extra] }, o(week));
  assert.equal(wrong(10502, {}), null);
  assert.equal(wrong(10502, { more: false }), 'cant_hurt', 'no later match for the XP');
  assert.equal(wrong(10502, { full: ['c1'] }), 'cant_hurt', 'nothing left to learn');
  assert.equal(wrong(10504, {}), null);
  assert.equal(wrong(10504, { more: false }), 'cant_hurt');
});
