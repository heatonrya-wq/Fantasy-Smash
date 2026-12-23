// Dealing items by what they do (docs/manager-mode.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dealKinds, itemKind } from '../src/domain/itemKinds.js';
import * as catalog from '../src/seed/catalog.js';
import { BRAWL_ITEMS } from '../src/seed/brawlCatalog.js';
import { REMIX_ITEMS } from '../src/seed/remixCatalog.js';
import { SMASH4_ITEMS } from '../src/seed/sm4shCatalog.js';
import { ULTIMATE_ITEMS } from '../src/seed/ultimateCatalog.js';
import { rng } from '../src/domain/odds.js';

test('every owner gets as many things as the others, and nearly as many of each kind', () => {
  const rand = rng(3), lists = [REMIX_ITEMS, BRAWL_ITEMS, SMASH4_ITEMS, ULTIMATE_ITEMS].map(l => (l as Array<[unknown, string, ...unknown[]]>).map(i => ({ slug: String(i[1]) })));
  for (const list of lists) for (let owners = 2; owners <= 12; owners++) for (const each of [1, 2, 4, 8]) {
    if (each * owners > list.length) continue;
    const names = Array.from({ length: owners }, (_, i) => `o${i}`), dealt = dealKinds(list.map(t => ({ t, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.t), names, each);
    assert.equal(new Set(dealt.map(d => d.thing.slug)).size, each * owners, 'nothing twice');
    for (const o of names) assert.equal(dealt.filter(d => d.owner === o).length, each);
    for (const kind of new Set(list.map(t => itemKind(t.slug)))) {
      const n = names.map(o => dealt.filter(d => d.owner === o && itemKind(d.thing.slug) === kind).length);
      assert.ok(Math.max(...n) - Math.min(...n) <= 2, `${owners} owners, ${each} each, ${kind}: ${n}`);
    }
  }
});

test('nearly every item has a kind', () => {
  const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const all = [...catalog.MELEE_ITEMS.map(i => slug(i[1])), ...[REMIX_ITEMS, BRAWL_ITEMS, SMASH4_ITEMS, ULTIMATE_ITEMS].flatMap(l => (l as Array<[unknown, string, ...unknown[]]>).map(i => String(i[1])))];
  const without = [...new Set(all.filter(s => itemKind(s) === 'other'))].sort();
  assert.deepEqual(without.filter(s => !/^(poke?-?ball|pok-ball|master-ball|assist-trophy|smash-ball)$/.test(s)), []);
});
