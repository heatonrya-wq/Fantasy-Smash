import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameLineup, movedOn, playsAllGames, TEAM_SIZES } from '../src/services/matches.js';

test('a trio sends its pairs in turn: AB, BC, CA, then again', () => {
  const trio = ['a', 'b', 'c'];
  assert.deepEqual([1, 2, 3, 4, 5].map(g => gameLineup(trio, g).join('')), ['ab', 'bc', 'ca', 'ab', 'bc']);
  assert.deepEqual(gameLineup(['x', 'y'], 2), ['x', 'y']); // a pair plays every game
});

test('trio clubs play all three regular-season games, and playoffs stop at a winner', () => {
  assert.equal(playsAllGames('regular', ['a', 'b', 'c'], ['d', 'e', 'f']), true);
  assert.equal(playsAllGames('playoff', ['a', 'b', 'c'], ['d', 'e', 'f']), false);
  assert.equal(playsAllGames('regular', ['a', 'b'], ['c', 'd']), false);
});

test('the Remix catalog matches the runner: 39 fighters, stages and items with internal IDs', async () => {
  const { REMIX_CHARACTERS, REMIX_STAGES, REMIX_ITEMS } = await import('../src/seed/remixCatalog.js');
  assert.equal(REMIX_CHARACTERS.length, 39);
  assert.deepEqual(REMIX_CHARACTERS.find(c => c[1] === 'lanky-kong')?.[0], 0x4C);
  assert.ok(REMIX_STAGES.some(s => s[0] === 0x31 && s[2] === 'Battlefield'));
  assert.ok(REMIX_ITEMS.some(i => i[0] === 0x39 && i[2] === 'Stopwatch'));
  assert.ok(!REMIX_ITEMS.some(i => i[0] < 4)); // containers are never listed
});

test('the Brawl catalog matches the runner: 39 fighters, all 41 stages and the item bits', async () => {
  const { BRAWL_CHARACTERS, BRAWL_STAGES, BRAWL_ITEMS, BRAWL_ALWAYS_ON_ITEMS } = await import('../src/seed/brawlCatalog.js');
  assert.equal(BRAWL_CHARACTERS.length, 39);
  assert.equal(BRAWL_CHARACTERS.find(c => c[1] === 'zero-suit-samus')?.[0], 0x04);
  assert.equal(BRAWL_CHARACTERS.find(c => c[1] === 'charizard')?.[0], 0x1E); // the solo Pokémon, never the Trainer's
  assert.equal(BRAWL_STAGES.length, 41);
  assert.ok(BRAWL_STAGES.some(s => s[0] === 0x21 && s[2] === 'Smashville'));
  assert.equal(BRAWL_ITEMS.length, 48);
  assert.ok(!BRAWL_ITEMS.some(i => i[0] === 60 || i[0] < 15)); // never containers, CDs, trophies or stickers
  assert.deepEqual(BRAWL_ALWAYS_ON_ITEMS, ['smash-ball']);
  assert.equal(BRAWL_ITEMS.find(i => i[1] === 'smash-ball')?.[0], 63);
});

test('the Ultimate catalog matches the runner: 96 fighters with ten Miis, 115 stages and the item kinds', async () => {
  const { ULTIMATE_CHARACTERS, ULTIMATE_STAGES, ULTIMATE_ITEMS, ULTIMATE_MII_BUILDS, ULTIMATE_ALWAYS_ON_ITEMS } = await import('../src/seed/ultimateCatalog.js');
  assert.equal(ULTIMATE_CHARACTERS.length, 96);
  assert.equal(ULTIMATE_CHARACTERS.length / 3, 32);
  assert.equal(ULTIMATE_CHARACTERS.find(c => c[1] === 'squirtle')?.[0], 0x24); // the Trainer's Squirtle, PZENIGAME
  assert.deepEqual(['pyra', 'mythra'].map(s => ULTIMATE_CHARACTERS.find(c => c[1] === s)?.[0]), [0x5A, 0x5B]);
  assert.equal(ULTIMATE_MII_BUILDS.length, 10);
  for (const [id, kind, specials] of ULTIMATE_MII_BUILDS) {
    assert.ok(ULTIMATE_CHARACTERS.some(c => c[0] === id));
    assert.ok([0x48, 0x49, 0x4A].includes(kind));
    assert.match(specials, /^[123]{4}$/);
  }
  assert.equal(ULTIMATE_STAGES.length, 115);
  assert.equal(ULTIMATE_ITEMS.find(i => i[1] === 'smash-ball')?.[0], 104);
  assert.ok(!ULTIMATE_ITEMS.some(i => i[0] >= 1 && i[0] <= 5)); // never containers
  assert.deepEqual(ULTIMATE_ALWAYS_ON_ITEMS, ['smash-ball']);
});

test('night slots after midnight land on the next morning, and a Sunday night’s stay in its week', async () => {
  const { slotPlace, datedGame } = await import('../src/domain/schedule.js');
  assert.deepEqual(slotPlace(2, '23:30'), { day: 2, time: '23:30' });
  assert.deepEqual(slotPlace(2, '24:30'), { day: 3, time: '00:30' });
  assert.deepEqual(slotPlace(6, '25:00'), { day: 0, time: '01:00' }); // Monday morning, the end of the Sunday night before
  assert.deepEqual(slotPlace(6, '25:00', false), { day: 7, time: '01:00' });
  // Week 1 of a season starting Wednesday, January 6, 2027: Monday January 4 is day 0.
  assert.deepEqual(datedGame('2027-01-06', { week: 1, day: 2, slot: 1 }, ['23:30', '24:00']), { week: 1, day: 2, slot: 1, date: '2027-01-07', time_et: '00:00' });
  assert.equal(datedGame('2027-01-06', { week: 2, day: 6, slot: 1 }, ['23:30', '24:00']).date, '2027-01-11');
});

test('the Smash 4 catalog matches the runner: 39 fighters, 40 stages and the game\'s item IDs', async () => {
  const { SMASH4_CHARACTERS, SMASH4_STAGES, SMASH4_ITEMS, SMASH4_ALWAYS_ON_ITEMS } = await import('../src/seed/sm4shCatalog.js');
  assert.equal(SMASH4_CHARACTERS.length, 39);
  assert.equal(SMASH4_CHARACTERS.find(c => c[1] === 'mario')?.[0], 3);
  assert.ok(!SMASH4_CHARACTERS.some(c => c[0] <= 2)); // no Miis
  assert.equal(SMASH4_STAGES.length, 40);
  assert.ok(SMASH4_STAGES.some(s => s[0] === 1 && s[2] === 'Battlefield'));
  assert.equal(SMASH4_ITEMS.length, 70);
  assert.ok(!SMASH4_ITEMS.some(i => [2, 3, 4, 6].includes(i[0]))); // no containers
  assert.deepEqual(SMASH4_ALWAYS_ON_ITEMS, ['smash-ball']);
  assert.equal(SMASH4_ITEMS.find(i => i[1] === 'smash-ball')?.[0], 102);
});

test('playing time is even for every size, in every game and every match length', () => {
  const most: Record<string, number> = { ssb64: 2, 'smash-remix': 2, melee: 2, brawl: 2, 'project-m': 2, 'smash4-3ds': 2, smash4: 4, ultimate: 4 };
  for (const [game, atOnce] of Object.entries(most)) for (let size = 1; size <= TEAM_SIZES[1]; size++) for (const games of [1, 3, 5, 7]) {
    const team = [...'abcdef'].slice(0, size), lineup = { who: 'turns', playAll: true, atOnce }, what = `${game}, ${size} fighters, ${games} games`, season = team.map(() => 0);
    for (let match = 0; match < size; match++) {
      const order = movedOn(team, match), played = Array.from({ length: games }, (_, i) => gameLineup(order, i + 1, lineup)), turns = team.map(f => played.flat().filter(x => x === f).length);
      assert.ok(played.every(p => p.length === Math.min(size, atOnce) && new Set(p).size === p.length), what);
      assert.ok(Math.max(...turns) - Math.min(...turns) <= 1, `${what}: ${turns} in one match`);
      if (games * atOnce >= size) assert.ok(Math.min(...turns) >= 1, `${what}: everyone plays`);
      turns.forEach((n, i) => { season[i]! += n; });
    }
    assert.equal(new Set(season).size, 1, `${what}: ${season} over ${size} matches`);
  }
});

test('teams of any size send everyone within a best of three, and take equal turns', () => {
  for (let size = 3; size <= TEAM_SIZES[1]; size++) {
    const team = 'abcdef'.slice(0, size).split(''), pairs = (games: number) => Array.from({ length: games }, (_, i) => gameLineup(team, i + 1));
    assert.ok(pairs(200).every(p => p.length === 2 && p[0] !== p[1] && p.every(f => team.includes(f))));
    assert.equal(new Set(pairs(3).flat()).size, size, `${size} fighters`);
    const turns = team.map(f => pairs(size * 30).flat().filter(x => x === f).length);
    assert.equal(new Set(turns).size, 1, `${size}: ${turns}`);
  }
  // With up to four at once, a team of four or fewer all play, and a bigger one rests different fighters each game.
  const four = { who: 'turns', playAll: true, atOnce: 4 };
  for (let size = 1; size <= 4; size++) assert.equal(gameLineup([...'abcd'].slice(0, size), 2, four).length, size);
  assert.deepEqual([1, 2, 3].map(g => gameLineup([...'abcdef'], g, four).join('')), ['cdef', 'abef', 'abcd']);
  assert.deepEqual([1, 2, 5, 6].map(g => gameLineup([...'abcde'], g, four).join('')), ['bcde', 'acde', 'abcd', 'bcde']);
  assert.deepEqual(gameLineup([...'abcde'], 2, { ...four, who: 'first' }), [...'abcd']);
  assert.deepEqual([playsAllGames('regular', [...'abc'], [...'def'], four), playsAllGames('regular', [...'abcde'], [...'fghij'], four)], [false, true]);
  assert.deepEqual(gameLineup(['a', 'b', 'c', 'd'], 2, { who: 'first', playAll: true }), ['a', 'b']);
  assert.equal(playsAllGames('regular', ['a', 'b', 'c'], ['d', 'e', 'f'], { who: 'first', playAll: true }), false);
  assert.equal(playsAllGames('regular', ['a', 'b', 'c'], ['d', 'e', 'f'], { who: 'turns', playAll: false }), false);
});
