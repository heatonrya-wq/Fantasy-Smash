// Swaps of fighters between an owner's own teams: how they are counted, what chance may do, and how a computer keeps to them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideWeek, type OwnView } from '../src/domain/computerOwner.js';
import { teamSwaps, type Sides } from '../src/domain/managerRules.js';
import { rng } from '../src/domain/odds.js';
import { emptyTeam, fillPlan, withTeams, type Plan } from '../src/domain/weekPlan.js';

const sides = (...teams: string[]): Sides => Object.fromEntries(teams.map((t, i) => ['ABCD'[i]!, [...t]])), was = sides('abc', 'def', 'ghi');

test('swaps are counted from last week’s teams', () => {
  const n = (...teams: string[]) => teamSwaps(was, sides(...teams));
  assert.equal(n('cab', 'def', 'ghi'), 0, 'the order in a team is nothing');
  assert.equal(n('dbc', 'aef', 'ghi'), 1);
  assert.equal(n('dbc', 'gef', 'ahi'), 2, 'three in a round');
  assert.equal(n('dec', 'abf', 'ghi'), 2);
  assert.equal(n('dbc', 'aei', 'ghf'), 2);
  assert.equal(n('def', 'abc', 'ghi'), 3);
  assert.equal(n('xbc', 'def', 'ghi'), 0, 'a new fighter in the place of one who left');
  assert.equal(n('dbc', 'xef', 'ghi'), 1, 'the new one goes elsewhere, so one has moved');
  assert.equal(n('dbc', 'gef', 'xhi'), 2);
  assert.equal(n('bc', 'aef', 'ghi'), 1, 'and an empty place');
  assert.equal(teamSwaps({}, was), 0);
});

test('chance makes no extra swap', () => {
  const plan = (t: Sides): Plan => ({ leftOut: [], teams: Object.fromEntries(Object.entries(t).map(([id, fighters]) => [id, { ...emptyTeam(), fighters }])) });
  const owned = (ids: string) => ({ fighters: [...ids], items: [], pokemon: [], assists: [] });
  for (let seed = 1; seed < 60; seed++) for (const [now, ids, most] of [[sides('', '', ''), 'abcdefghi', 0], [sides('c', 'aef', 'ghi'), 'abcdefghi', 1], [sides('dbc', 'ef', 'gh'), 'abcdefghi', 2], [sides('bc', 'ef', 'gh'), 'xbcyefghz', 0]] as const) {
    const full = Object.fromEntries(Object.entries(fillPlan(plan(now), owned(ids), 3, rng(seed), {}, was).teams).map(([t, p]) => [t, p.fighters]));
    assert.ok(Object.values(full).every(f => f.length === 3)); assert.ok(teamSwaps(was, full) <= most, JSON.stringify(full));
  }
  const back = withTeams(plan(sides('def', 'xbc', 'ghi')), was, [...'xbcdefghi'], 3).teams;
  assert.deepEqual([back.A!.fighters, back.B!.fighters], [['b', 'c'], ['d', 'e', 'f']], 'too many: last week’s teams, and the new one waits for a place');
});

test('a computer gets to its teams two swaps at a time', () => {
  const things = { items: [], pokemon: [], assists: [] }, ids = [...'abcdefghi'], fighters = ids.map((id, i) => ({ id, level: 9 - i, averagePoints: null, home: null }));
  const view = (before: Sides, most: number, limited = true) => ({ now: new Date(0), season: { week: 2, teamSize: 3, fightersLockAt: null }, you: { owner: 'me', teams: ['A', 'B', 'C'] }, plan: { version: 0, teams: [], ...(limited ? { swaps: { most, before } } : {}) },
    yours: { fighters, ...things }, owners: [{ owner: 'me', owns: { fighters, ...things }, stages: [] }], matches: [], trades: [] }) as unknown as OwnView;
  const teams = (v: OwnView) => Object.fromEntries(decideWeek(v).teams.map((t: any) => [t.team, t.fighters as string[]])) as Sides, want = teams(view({}, 0, false));
  let now = was, weeks = 0;
  for (; teamSwaps(want, now) > 0; weeks++) { const next = teams(view(now, 2)); assert.ok(weeks < 5); assert.ok(teamSwaps(now, next) <= 2); assert.deepEqual(Object.values(next).flat().sort(), ids); now = next; }
  assert.ok(weeks > 0);
  assert.equal(teamSwaps(was, teams(view(was, 0))), 0, 'none allowed, none made');
  const traded = teams(view(sides('xbc', 'def', 'ghi'), 0)); // x left and a came
  assert.ok(traded.A!.includes('a'));
});
