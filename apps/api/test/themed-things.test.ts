// The items, Pokémon and Assist Trophies picked for each of Ultimate's teams (seed/themes.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRINGS, SUMMONS } from '../src/seed/summons/index.js';
import { THEMES, THINGS } from '../src/seed/themes.js';
import { ULTIMATE_ALWAYS_ON_ITEMS, ULTIMATE_ITEMS } from '../src/seed/ultimateCatalog.js';
import { defaultSummons, outOfPool } from '../src/services/summons.js';

test('every team has two items, a Pokémon and an Assist Trophy, and none is given twice', () => {
  const picks = THINGS.ultimate!, all = Object.values(picks), summons = defaultSummons('ultimate')!;
  assert.deepEqual(Object.keys(picks).sort(), THEMES.ultimate![0]!.map(t => t.shortName).sort());
  const items = all.flatMap(p => p[0].split(' ')), pokemon = all.map(p => `pokemon-${p[1]}`), assists = all.map(p => `assist-${p[2]}`);
  assert.ok(all.every(p => p[0].split(' ').length === 2));
  for (const l of [items, pokemon, assists]) assert.equal(new Set(l).size, l.length);
  const nobodys = [...ULTIMATE_ALWAYS_ON_ITEMS, ...outOfPool({ summons })], ownable = ULTIMATE_ITEMS.map(i => i[1]).filter(s => !nobodys.includes(s));
  assert.deepEqual(items.filter(s => !ownable.includes(s)), []);
  assert.deepEqual([...pokemon, ...assists].filter(s => !SUMMONS.ultimate!.some(x => x[2] === s)), []);
  assert.deepEqual(assists.filter(s => s in BRINGS.ultimate!), [], 'none that leaves items');
  console.log('spare:', ownable.filter(s => !items.includes(s)).join(', '));
});
