// The characters of AI owners: they decide by their numbers, remember deeds, and can't be talked into giving things away (docs/ai-owners.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { after, CHARACTERS, faded, NEUTRAL, tooUneven, wants, type Character, type Feeling } from '../src/domain/aiCharacters.js';
import { decideOffers, decideTrades, decideWeek, WORTH, type Mind, type OwnView } from '../src/domain/computerOwner.js';
import { rng } from '../src/domain/odds.js';

const who = (slug: string) => CHARACTERS.find(c => c.slug === slug)!;
const mind = (slug: string, over: Partial<Mind> = {}): Mind => ({ character: who(slug), feelings: new Map(), rand: rng(1), ...over });
const f = (id: string, level: number, averagePoints: number | null = 10) => ({ id, level, averagePoints, home: { id: `s${id}` } });
const view = (over: Partial<OwnView> = {}): OwnView => {
  const none = { pokemon: [], assists: [] }, yours = { fighters: [f('a', 9), f('b', 8), f('c', 7), f('d', 6), f('e', 5), f('g', 4)], items: ['1', '2', '3', '4', '5', '6'].map(id => ({ id })), ...none }, theirs = { fighters: [f('p', 9), f('q', 7, 20), f('r', 5)], items: [{ id: 'j' }], ...none };
  return { now: new Date(1000), season: { week: 2, teamSize: 2, fightersLockAt: new Date(5000) }, you: { owner: 'me', teams: ['T', 'U', 'V'] }, plan: { version: 0, teams: [] }, yours,
    owners: [{ owner: 'me', owns: yours, stages: [] }, { owner: 'you', teams: [{ team: 'X' }], owns: theirs, stages: [] }], matches: [{ id: 'm', version: 0, locked: false, can: ['itemFrequency', 'rival'], team: 'T', against: { owner: 'you' } }], trades: [], ...over };
};
const offer = (gives: string[], gets: string[]) => view({ trades: [{ id: 't', from: 'you', to: 'me', status: 'offered', gives, gets }] });

test('two characters plan the same week differently, as their numbers say', () => {
  const [jinx, reef] = ['gambler', 'loyalist'].map(s => decideWeek(view(), mind(s))) as [any, any], levels = (w: any) => w.teams.map((t: any) => t.fighters.reduce((n: number, id: string) => n + view().yours.fighters.find(x => x.id === id)!.level, 0));
  assert.deepEqual(levels(jinx), [17, 13, 9]);
  assert.deepEqual(levels(reef), [13, 13, 13]);
  assert.deepEqual([jinx.teams.map((t: any) => t.items.length), jinx.matches[0].itemFrequency], [[6, 0, 0], 'high']);
  assert.ok(Math.max(...reef.teams.map((t: any) => t.items.length)) <= 4 && reef.matches[0].itemFrequency !== 'high');
  for (const c of CHARACTERS) { const w = decideWeek(view(), mind(c.slug)); assert.deepEqual([w.teams.flatMap((t: any) => t.fighters).sort().join(''), w.teams.flatMap(t => t.items).length], ['abcdeg', 6], c.name); }
  assert.equal(decideWeek(view(), mind('detective', { feelings: new Map([['you', { trust: 0, grudge: 30 }]]) })).matches[0]!.rival, 'X');
});

test('deeds change what it wants, weeks wear them off, and friendship can’t be milked', () => {
  const shark = who('shark'), hurt = after(after(NEUTRAL, 'lowball'), 'knocked_out');
  assert.deepEqual(hurt, { trust: -8, grudge: 33 });
  assert.ok(Math.abs(wants(shark, hurt) - (0.25 + 0.008 + 0.11)) < 1e-9);
  assert.equal(wants(who('gambler'), { trust: 100, grudge: 0 }), 0);
  assert.deepEqual([faded(hurt, who('grandmother').forgive), faded(hurt, 1)], [hurt, { trust: -0, grudge: 0 }]);
  let f0: Feeling = NEUTRAL; for (let i = 0; i < 30; i++) f0 = after(f0, 'fair_trade');
  assert.deepEqual(f0, { trust: 100, grudge: 0 });
});

test('trades: a floor for everyone, things it clings to, and its margin', () => {
  assert.deepEqual([tooUneven(115, 100), tooUneven(116, 100), tooUneven(100, 100, { gives: 200, gets: 150 }), tooUneven(5, 0)], [false, true, true, true]);
  const takes = (slug: string, v: OwnView, over: Partial<Mind> = {}) => decideTrades(v, mind(slug, over))[0]!.accept;
  assert.deepEqual([takes('gambler', offer(['p'], ['e'])), takes('gambler', offer(['r'], ['b']))], [true, false]);
  assert.equal(takes('hoarder', offer(['p'], ['d'])), false, 'she clings');
  assert.equal(takes('loyalist', offer(['p'], ['g']), { never: new Set(['g']) }), false, 'he never trades his first picks');
  assert.equal(takes('shark', offer(['q'], ['e'])), true); assert.equal(takes('shark', offer(['r'], ['e'])), false, 'even is not enough for him');
  for (const c of CHARACTERS) for (const o of decideOffers(view(), mind(c.slug))) {
    const level = (id: string) => [...view().yours.fighters, ...view().owners[1]!.owns.fighters].find(x => x.id === id)!;
    const value = (id: string) => level(id).level * WORTH.level + level(id).averagePoints!;
    assert.ok(o.gives.length === 1 && o.gets.length === 1 && !tooUneven(value(o.gives[0]!), value(o.gets[0]!)), c.name);
  }
  assert.deepEqual(decideOffers(view({ now: new Date(9000) }), mind('shark')), [], 'not after the deadline');
});

test('over 200 seasons of computers every character closes trades, and none wins more than twice its share', () => {
  const wins = new Map(CHARACTERS.map(c => [c.slug, 0])), traded = new Map(CHARACTERS.map(c => [c.slug, 0]));
  for (let n = 0; n < 200; n++) {
    const rand = rng(1000 + n), fighters = Array.from({ length: 64 }, (_, i) => ({ ...f(`f${i}`, 1 + Math.floor(rand() * 9), null), skill: rand() * 6 }));
    const owners = CHARACTERS.map(c => ({ c, id: c.slug, fighters: [] as typeof fighters, items: Array.from({ length: 4 }, (_, i) => ({ id: `${c.slug}${i}` })), feelings: new Map<string, Feeling>(), wins: 0, points: 0 }));
    const order = owners.map(o => ({ o, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.o), free = [...fighters].sort((a, b) => b.level - a.level);
    for (let r = 0; r < 8; r++) for (const o of r % 2 ? [...order].reverse() : order) o.fighters.push(free.shift()!);
    const see = (me: (typeof owners)[number], trades: OwnView['trades'] = []): OwnView => { const own = (o: typeof me) => ({ fighters: o.fighters, items: o.items, pokemon: [], assists: [] }); return { now: new Date(0), season: { week: 1, teamSize: 2, fightersLockAt: null }, you: { owner: me.id, teams: [0, 1, 2, 3].map(i => `${me.id}:${i}`) }, plan: { version: 0, teams: [] }, yours: own(me), owners: owners.map(o => ({ owner: o.id, owns: own(o), stages: [] })), matches: [], trades }; };
    for (let week = 0; week < 10; week++) {
      const minds = new Map(owners.map(o => [o.id, { character: o.c as Character, feelings: o.feelings, rand }]));
      const plans = new Map(owners.map(o => [o.id, decideWeek(see(o), minds.get(o.id)).teams as Array<{ fighters: string[]; items: string[] }>])), by = new Map(fighters.map(x => [x.id, x]));
      const power = (t: { fighters: string[]; items: string[] }) => t.fighters.reduce((s, id) => s + by.get(id)!.level + by.get(id)!.skill, 0) + Math.min(3, t.items.length) * 0.5;
      for (const [i, a] of owners.entries()) for (const b of owners.slice(i + 1)) for (let t = 0; t < 4; t++) {
        const x = power(plans.get(a.id)![t]!), y = power(plans.get(b.id)![(t + week) % 4]!), won = rand() < 1 / (1 + Math.exp((y - x) / 4)) ? a : b;
        won.wins++;
      }
      for (const x of fighters) x.averagePoints = Math.round((x.level + x.skill + rand() * 4) * 10) / 10;
      for (const o of owners) {
        for (const [i, d] of decideOffers(see(o), minds.get(o.id)!).entries()) {
          const to = owners.find(z => z.id === d.to)!, a = o.fighters.findIndex(z => z.id === d.gives[0]), b = to.fighters.findIndex(z => z.id === d.gets[0]);
          if (a < 0 || b < 0) continue;
          const yes = decideTrades(see(to, [{ id: `${i}`, from: o.id, to: to.id, status: 'offered', gives: d.gives, gets: d.gets }]), minds.get(to.id))[0]!.accept;
          o.feelings.set(to.id, after(o.feelings.get(to.id) ?? NEUTRAL, yes ? 'fair_trade' : 'refused'));
          if (yes) { [o.fighters[a], to.fighters[b]] = [to.fighters[b]!, o.fighters[a]!]; for (const z of [o, to]) traded.set(z.id, traded.get(z.id)! + 1); }
        }
        for (const [k, v] of o.feelings) o.feelings.set(k, faded(v, o.c.forgive));
      }
    }
    const top = [...owners].sort((a, b) => b.wins - a.wins)[0]!;
    wins.set(top.id, wins.get(top.id)! + 1);
  }
  console.log(JSON.stringify([Object.fromEntries(wins), Object.fromEntries(traded)]));
  for (const [slug, n] of traded) assert.ok(n >= 100, `${slug} closed only ${n} trades in 200 seasons`);
  for (const [slug, n] of wins) assert.ok(n <= 2 * 200 / CHARACTERS.length, `${slug} won ${n} of 200`);
});
