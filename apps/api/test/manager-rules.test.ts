// The sizes a manager season can have, and who meets whom (docs/manager-mode.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { managerSeeds, conferenceOf, divisionOf, managerCalendarIssues, managerIssues, managerMostPerWeek, managerPairs, placesFor } from '../src/domain/managerRules.js';
import { rng } from '../src/domain/odds.js';

/** The table in docs/manager-mode.md: the most teams each owner can have, for 2 to 12 owners. */
const TABLE: Array<[characters: number, size: number, most: number[]]> = [
  [12, 1, [4, 4, 3, 2, 2, 1, 1, 1, 1, 1, 1]], [12, 2, [3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0]],
  [26, 1, [4, 4, 4, 4, 4, 3, 3, 2, 2, 2, 2]], [26, 2, [4, 4, 3, 2, 2, 1, 1, 1, 1, 1, 1]],
  [39, 2, [4, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1]], [39, 3, [4, 4, 3, 2, 2, 1, 1, 1, 1, 1, 1]],
  [96, 2, [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]], [96, 3, [4, 4, 4, 4, 4, 4, 4, 3, 3, 2, 2]],
];

test('every size in the table works, and nothing bigger', () => {
  for (const [characters, size, most] of TABLE) for (let owners = 2; owners <= 12; owners++) {
    const ok = [1, 2, 3, 4].filter(squads => !managerIssues({ owners, squads, size, characters, atOnce: 3, singlesReady: true }).length);
    const want = [1, 2, 3, 4].filter(n => n <= most[owners - 2]! && owners * n >= 4);
    assert.deepEqual(ok, want, `${characters} fighters, ${size} a side, ${owners} owners`);
  }
});

test('the rest is refused with a reason', () => {
  const base = { owners: 8, squads: 4, size: 3, characters: 96, atOnce: 3, singlesReady: true }, code = (x: object) => managerIssues({ ...base, ...x })[0]?.code;
  assert.equal(code({}), undefined);
  assert.equal(code({ owners: 1 }), 'bad_owner_count');
  assert.equal(code({ owners: 13 }), 'bad_owner_count');
  assert.equal(code({ squads: 5 }), 'bad_squad_count');
  assert.equal(code({ squads: 1.5 }), 'bad_squad_count');
  assert.equal(code({ atOnce: 2 }), 'bad_team_size');
  assert.equal(code({ size: 0 }), 'bad_team_size');
  assert.equal(code({ size: 1, singlesReady: false }), 'singles_not_ready');
  assert.equal(code({ owners: 3, squads: 1 }), 'season_too_small');
  assert.equal(code({ characters: 95 }), 'too_few_characters');
  assert.equal(code({ places: 9 }), 'bad_places');
  assert.deepEqual([2, 3, 4, 7, 8, 11, 12].map(placesFor), [2, 2, 4, 4, 6, 6, 8]);
  const week = { regularWeeks: 12, matchDays: [0, 1], slotTimesEt: ['19:00'], matchesPerWeek: 2 };
  assert.equal(managerCalendarIssues({ owners: 8, squads: 4 }, week)[0]?.code, 'schedule_does_not_fit');
  assert.equal(managerCalendarIssues({ owners: 2, squads: 2 }, { ...week, matchesPerWeek: 4 })[0]?.code, 'bad_matches_per_week');
});

test('an owner never meets themselves, whatever the size', () => {
  const rand = rng(7), again: string[] = [];
  for (let owners = 2; owners <= 12; owners++) for (let squads = 1; squads <= 4; squads++) {
    if (owners * squads < 4) continue;
    const grid = { owners, squads }, teams = owners * squads, sides = Array.from({ length: teams }, (_, t) => divisionOf(grid, t));
    if (squads > 1) for (let d = 0; d < squads; d++) assert.equal(sides.filter(x => x === d).length, owners);
    assert.equal(new Set(sides.map(d => conferenceOf(grid, d))).size, squads === 1 && owners < 4 ? 1 : squads === 3 ? 3 : 2);
    for (let per = 2; per <= Math.min(6, managerMostPerWeek(grid)); per += 2) {
      const weeks = managerPairs(grid, 12, per, rand), met = new Map<string, number>(), at = `${owners} x ${squads}, ${per} a week`;
      for (const week of weeks) {
        const home = Array(teams).fill(0), away = Array(teams).fill(0), pairs = new Set<string>();
        for (const [h, a] of week) {
          assert.notEqual(h % owners, a % owners, at);
          home[h]++; away[a]++;
          const k = [h, a].sort((x, y) => x - y).join(); pairs.add(k); met.set(k, (met.get(k) ?? 0) + 1);
        }
        assert.ok(home.every(n => n === per / 2) && away.every(n => n === per / 2), at);
        if (pairs.size < week.length) again.push(at);
      }
      if (squads > 1 && per === 2 && owners > 2) {
        const mean = (inside: boolean) => { let sum = 0, n = 0; for (let a = 0; a < teams; a++) for (let b = a + 1; b < teams; b++) if (a % owners !== b % owners && (sides[a] === sides[b]) === inside) { sum += met.get(`${a},${b}`) ?? 0; n++; } return sum / n; };
        assert.ok(mean(true) >= mean(false), `rivals meet most: ${at}, ${mean(true)} and ${mean(false)}`);
      }
    }
  }
  assert.deepEqual([...new Set(again)], [], 'nobody meets the same team twice in a week');
});

test('each owner sends their best team to the playoffs, division winners first', () => {
  const rows = [['a1', 1], ['a2', 1], ['b1', 2], ['c1', 1], ['b2', 2], ['d1', 3], ['c2', 1]].map(([id, divisionRank]) => ({ id: id as string, divisionRank: divisionRank as number }));
  const owner = (id: string) => id[0];
  assert.deepEqual(managerSeeds(rows, owner, 4), ['a1', 'c1', 'b1', 'd1']);
  assert.deepEqual(managerSeeds(rows, owner, 2), ['a1', 'c1']);
});
