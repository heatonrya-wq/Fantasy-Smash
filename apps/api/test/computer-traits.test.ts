// What computer owners choose for their fighters (docs/ai-owners.md, Traits).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/domain/aiCharacters.js';
import { chooseTraits, TRAIT_TASTES } from '../src/domain/computerTraits.js';
import { balance, CONTAGIOUS, NEGATIVES, pickProblem, POINTS, traitName, usableSpirits, type OwnedSpirits, type Pick, type Points } from '../src/domain/spirits.js';
import { measured, ON } from '../src/domain/traitPoints.js';

const items = new Set(Array.from({ length: 200 }, (_, i) => i)), season = measured(), fighters = [9, 8, 7, 6, 5, 3, 2, 1].map((level, i) => ({ id: `f${i}`, level }));
const o = (points: Points = season, negative = false, more: Partial<OwnedSpirits> = {}): OwnedSpirits => ({ copies: {}, points, levels: Object.fromEntries(fighters.map(f => [f.id, f.level])), stocks: 3, week: { more: true, left: 9, full: [] },
  usable: new Set([...usableSpirits(items, undefined, false, points), ...(negative ? [...NEGATIVES.keys()].filter(id => !points.on || ON.has(id)) : [])]), ...more });
const slugs = [...CHARACTERS.map(c => c.slug), undefined], none = (p: Pick) => p.main === null;

test('every character has a taste, and names only negative traits there are', () => {
  assert.deepEqual(Object.keys(TRAIT_TASTES).sort(), CHARACTERS.map(c => c.slug).sort());
  const names = new Set([...ON].filter(id => NEGATIVES.has(id)).map(traitName));
  for (const t of Object.values(TRAIT_TASTES)) assert.deepEqual(t.pays.filter(w => !names.has(w) && !(w in season.pay)), []);
});

test('what they choose is legal and paid for, at old and new prices, with and without negative traits', () => {
  for (const [points, negative, stocks] of [[season, false, 3], [season, true, 3], [POINTS, false, 3], [POINTS, true, 1], [season, false, 1]] as const) for (const slug of slugs) {
    const own = o(points, negative, { stocks }), got = chooseTraits(slug, fighters, [], [], own);
    assert.deepEqual(got.map(p => p.fighter), fighters.map(f => f.id));
    for (const p of got) {
      assert.equal(pickProblem(p, own), null, `${slug} ${JSON.stringify(p)}`);
      if (p.main) assert.ok(balance(p.main as number, p.extras!, points, p.pay, own.levels[p.fighter]) >= 0);
      assert.ok((p.pay?.levels ?? 0) <= 3 && (p.pay?.stocks ?? 0) <= 1);
      if (none(p)) assert.deepEqual(p, { fighter: p.fighter, main: null });
    }
    assert.ok(got.some(p => !none(p)), `${slug} chooses something`);
  }
});

test('the characters differ: who gets traits, which, and what is given up', () => {
  const by = (slug: string) => chooseTraits(slug, fighters, [], [], o()), has = (slug: string) => by(slug).filter(p => !none(p));
  assert.equal(new Set(CHARACTERS.map(c => JSON.stringify(by(c.slug)))).size, CHARACTERS.length);
  assert.ok(has('gambler').some(p => p.pay?.stocks) && !has('loyalist').some(p => p.pay?.stocks));
  assert.deepEqual([by('grandmother').findIndex(p => !none(p)) > 0, none(by('star')[0]!)], [true, false], 'one feeds the weakest, one shows the best');
  assert.ok(has('loyalist').length > has('gambler').length);
});

test('the same again next week, until something changes', () => {
  for (const slug of slugs) {
    const first = chooseTraits(slug, fighters, [], [], o()), held = first.filter(p => !none(p));
    assert.deepEqual(chooseTraits(slug, fighters, [], [], o()), first);
    // Once played, a new main trait is a copy of its own.
    const copies = Object.fromEntries(held.map((p, i) => [`c${i}`, p.main as number])), played = first.map(p => (none(p) ? p : { ...p, main: `c${held.indexOf(p)}` })), list = Object.keys(copies).map(id => ({ id })), own = o(season, false, { copies });
    assert.deepEqual(chooseTraits(slug, fighters, played, list, own), played);
    // The fighter with the first copy is traded for one as good: the others keep theirs, and the copy finds a new one.
    const gone = held[0]!.fighter, { level } = fighters.find(f => f.id === gone)!, now = [...fighters.filter(f => f.id !== gone), { id: 'new', level }], next = chooseTraits(slug, now, played.filter(p => p.fighter !== gone), list, { ...own, levels: { ...own.levels, new: level } });
    assert.deepEqual(next.filter(p => played.some(x => !none(x) && x.fighter === p.fighter)), played.filter(p => !none(p) && p.fighter !== gone));
    assert.equal(next.filter(p => !none(p)).length, held.length);
    assert.ok(next.some(p => p.main === 'c0'), `${slug} uses what it has`);
  }
});

test('a person’s choice in a seat a computer takes over stays, except what depends on teammates', () => {
  const main = chooseTraits('star', fighters, [], [], o())[0]!.main as number, free = { ...season, prices: { ...season.prices, [main]: 0 } }, own = o(free, true);
  const mine = { fighter: 'f7', main, extras: [] }, sick = { fighter: 'f6', main, extras: [CONTAGIOUS] }, got = chooseTraits('star', fighters, [mine, sick], [], own);
  assert.deepEqual(got[7], mine); assert.ok(!got[6]!.extras?.includes(CONTAGIOUS));
});
