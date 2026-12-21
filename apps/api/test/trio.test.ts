import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameLineup, playsAllGames } from '../src/services/matches.js';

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
