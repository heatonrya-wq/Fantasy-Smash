import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { effectText, SPIRITS } from '../../api/src/domain/spiritCatalog';
import { Menu } from '../components/menu';
import { MobileNav } from '../components/mobile-nav';
import { SpiritTable } from '../components/spirit-table';
import { spiritRows } from '../lib/spirits';

const rows = spiritRows(SPIRITS.values(), true);

test('the page has every spirit on offer as a trait, with what each does in plain words', () => {
  assert.deepEqual([rows.length, rows.filter(r => r.negative && r.price! < 0).length], [[...SPIRITS.values()].filter(s => s.offered).length + 9, 9]);
  for (const s of SPIRITS.values()) if (s.offered && s.effect) assert.doesNotMatch(effectText(s)!, /[↑↓]|Equipped/, `${s.name}: ${s.effect}`);
  assert.equal(effectText({ effect: 'Ore Club Equipped' }), 'Begins with an Ore Club');
  assert.equal(effectText({ effect: 'Unira Equipped' }), 'Begins with a Unira');
  const html = renderToStaticMarkup(<SpiritTable rows={rows} />);
  assert.match(html, /<td>Lone Lamplighter<span[^>]*>.*?<\/span><\/td><td><span class="type-sign neutral"><svg.*?<\/svg>Neutral<\/span><\/td><td class="n">\d+<\/td><td class="n col-wide">2,480–6,200<\/td>/);
  assert.match(html, /<td>Spare Jump<\/td><td>Extra<\/td><td class="n">\d+<\/td><td class="n col-wide">–<\/td>/);
  assert.match(html, /<td>Lead Shoes<\/td><td>Negative<\/td><td class="n">Gives \d+<\/td>/);
  assert.equal(new Set(rows.map(r => r.name.toLowerCase())).size, rows.length);
  // People see our own names only: never a spirit character's, nor the game's words for spirits.
  const names = new Set([...SPIRITS.values()].map(s => s.name.toLowerCase()));
  for (const r of rows) assert.ok(r.name && !names.has(r.name.toLowerCase()), r.name);
  assert.doesNotMatch(html, /spirit|primar|support|Galeem|Ho-Oh/i);
});

test('prices that aren’t final stay off the page', () => {
  const early = spiritRows(SPIRITS.values(), false), html = renderToStaticMarkup(<SpiritTable rows={early} />);
  assert.deepEqual([early.length, early.filter(r => r.negative).length, early.every(r => r.price === null)], [rows.length, 9, true]);
  assert.match(html, /<td>Lead Shoes<\/td><td>Negative<\/td><td class="n col-wide">–/);
  assert.doesNotMatch(html, /Points|Gives/);
});

test('the menus have Traits only when the season’s game does', () => {
  const both = (spirits: boolean) => renderToStaticMarkup(<PathnameContext.Provider value="/"><Menu spirits={spirits} /><MobileNav teamHref={null} live={false} showVotes={false} pending={0} unread={0} spirits={spirits} /></PathnameContext.Provider>);
  assert.equal(both(true).match(/href="\/traits"/g)?.length, 2);
  assert.doesNotMatch(both(false), /\/traits/);
});
