import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openSeasons, seasonMenu } from '../lib/season-choice';
import type { SeasonListing } from '../lib/types';

const s = (id: string, game_id: string, starts_on: string, phase: SeasonListing['phase'], more: Partial<SeasonListing> = {}): SeasonListing => ({ id, game_id, number: 1, name: id, phase, starts_on, ...more });
const ids = (list: SeasonListing[]) => openSeasons(list).map(x => x.id);

test('two open seasons of one game are both listed, soonest first', () => {
  assert.deepEqual(ids([s('Ultimate 1', 'ultimate', '2027-01-06', 'drafting'), s('Test Ultimate', 'ultimate', '2026-12-30', 'drafting')]), ['Test Ultimate', 'Ultimate 1']);
});

test('the season being played shows first, and a paused one after those still to start', () => {
  const list = [s('Melee 2', 'melee', '2027-01-06', 'drafting'), s('Brawl 1', 'brawl', '2027-01-06', 'drafting'), s('Remix 1', 'smash-remix', '2026-12-02', 'regular'), s('Melee 1', 'melee', '2026-11-18', 'regular', { paused: true })];
  assert.deepEqual(ids(list), ['Remix 1', 'Melee 2', 'Brawl 1', 'Melee 1']);
});

test('ended seasons stay out while their game has another, and hidden ones always', () => {
  const list = [s('Hidden', 'brawl', '2027-02-03', 'setup'), s('Melee 2', 'melee', '2027-01-06', 'drafting'), s('Melee 1', 'melee', '2026-11-18', 'complete'), s('Brawl 2', 'brawl', '2026-10-07', 'complete'), s('Brawl 1', 'brawl', '2026-06-03', 'complete')];
  assert.deepEqual(ids(list), ['Melee 2', 'Brawl 2']);
  assert.deepEqual(seasonMenu(list, 'Hidden').map(x => x.id), ['Hidden', 'Melee 2', 'Brawl 2']); // an admin is looking at it
});

test('test seasons are marked, last, and never the one shown first', () => {
  const list = [s('Trial', 'melee', '2026-12-23', 'regular', { test: true }), s('Melee 2', 'melee', '2027-01-06', 'drafting')];
  assert.deepEqual(ids(list), ['Melee 2']);
  assert.deepEqual(seasonMenu(list, 'Melee 2').map(x => x.name), ['Melee 2', 'Trial (test)']);
});
