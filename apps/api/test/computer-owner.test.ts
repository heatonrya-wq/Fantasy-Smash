// The plain rules of a computer owner (docs/manager-mode.md, Computer owners).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideTrades, decideWeek, type OwnView } from '../src/domain/computerOwner.js';

const f = (id: string, level: number, averagePoints: number | null = null) => ({ id, level, averagePoints, home: { id: `s${id}` } }), x = (id: string) => ({ id });
const view = (over: Partial<OwnView> = {}): OwnView => {
  const yours = { fighters: [f('a', 9), f('b', 3), f('c', 8), f('d', 4)], items: [x('i1'), x('i2'), x('i3')], pokemon: [], assists: [] }, theirs = { fighters: [f('p', 5), f('q', 9)], items: [x('j')], pokemon: [], assists: [] };
  return { now: new Date(1000), season: { week: 2, teamSize: 2, fightersLockAt: new Date(5000) }, you: { owner: 'me', teams: ['T', 'U'] }, plan: { version: 4, teams: [{ team: 'T', fighters: ['a', 'b'] }, { team: 'U', fighters: ['c', 'd'] }] }, yours,
    owners: [{ owner: 'me', owns: yours, stages: [{ stage: 'sb', won: 3, lost: 0 }] }, { owner: 'you', owns: theirs, stages: [{ stage: 'sq', won: 4, lost: 1 }, { stage: 'sp', won: 1, lost: 0 }] }],
    matches: [{ id: 'm1', version: 0, locked: false, can: ['songs', 'rival', 'protect'], team: 'T', against: { owner: 'you' } }, { id: 'm2', version: 0, locked: false, can: ['ban'], team: 'U', against: { owner: 'you' } }], trades: [], ...over };
};

test('even teams, things dealt around, and stages by record', () => {
  const w = decideWeek(view());
  assert.deepEqual(w.teams.map(t => [...(t as any).fighters].sort()), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(w.teams.map(t => t.items), [['i1', 'i3'], ['i2']]);
  assert.deepEqual(w.matches, [{ id: 'm1', team: 'T', version: 0, protect: 'sb' }, { id: 'm2', team: 'U', version: 0, ban: ['sq', 'sp'] }]);
  assert.deepEqual(decideWeek(view()), w, 'the same every time');
});

test('after the deadline its fighters stay where they are', () => {
  assert.ok(decideWeek(view({ now: new Date(6000) })).teams.every(t => !('fighters' in t)));
});

test('it takes what is worth at least as much', () => {
  const offer = (gives: string[], gets: string[]) => decideTrades(view({ trades: [{ id: 't', from: 'you', to: 'me', status: 'offered', gives, gets }] }))[0]!.accept;
  assert.deepEqual([offer(['q'], ['a']), offer(['q'], ['c']), offer(['p'], ['c']), offer(['p', 'j'], ['d']), offer([], ['i1']), offer(['j'], ['i1'])], [true, true, false, true, false, true]);
  // A main trait is worth something when it gives one away, and nothing when it gets one, however many and however good.
  const v = view(), traits = [{ id: 'k1', level: 99 }, { id: 'k2', level: 99 }], has = (o: OwnView, who: 'me' | 'you', t: typeof traits) => { const all = o.owners.find(x => x.owner === who)!; all.owns = { ...all.owns, traits: t }; if (who === 'me') o.yours = all.owns; return o; };
  const deal = (o: OwnView, gives: string[], gets: string[]) => decideTrades({ ...o, trades: [{ id: 't', from: 'you', to: 'me', status: 'offered', gives, gets }] })[0]!.accept;
  assert.deepEqual([deal(has(v, 'you', traits), ['p', 'k1', 'k2'], ['c']), deal(v, ['k1', 'k2'], ['i1']), deal(v, ['q', 'k1'], ['c']), deal(has(view(), 'me', traits), ['j'], ['k1'])], [false, false, true, false]);
  assert.deepEqual(decideTrades(view({ trades: [{ id: 't', from: 'me', to: 'you', status: 'offered', gives: [], gets: ['j'] }] })), [], 'its own offers are not its to answer');
});
