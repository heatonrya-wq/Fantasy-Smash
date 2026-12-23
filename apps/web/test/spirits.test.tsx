import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { effectText, SPIRITS } from '../../api/src/domain/spiritCatalog';
import { Menu } from '../components/menu';
import { MobileNav } from '../components/mobile-nav';
import { SpiritTable } from '../components/spirit-table';
import { spiritRows } from '../lib/spirits';

const rows = spiritRows(SPIRITS.values());

test('the page has every spirit on offer, with what each does in plain words', () => {
  assert.deepEqual([rows.length, rows.filter(r => r.primary).length], [383, 251]);
  for (const s of SPIRITS.values()) if (s.offered && s.effect) assert.doesNotMatch(effectText(s)!, /[↑↓]|Equipped/, `${s.name}: ${s.effect}`);
  assert.equal(effectText({ effect: 'Ore Club Equipped' }), 'Begins with an Ore Club');
  assert.equal(effectText({ effect: 'Unira Equipped' }), 'Begins with a Unira');
  const html = renderToStaticMarkup(<SpiritTable rows={rows} />);
  assert.match(html, /<td>Galeem<span[^>]*>.*?<\/span><\/td><td>Neutral<\/td><td class="n">0<\/td><td class="n col-wide">2,480–6,200<\/td>/);
  assert.match(html, /<td>Ho-Oh<\/td><td>Support<\/td><td class="n">Takes 2<\/td><td class="n col-wide">–<\/td>/);
  assert.doesNotMatch(html, /<td>Claus</); // a stronger one does the same
});

test('the menus have Spirits only when the season’s game does', () => {
  const both = (spirits: boolean) => renderToStaticMarkup(<PathnameContext.Provider value="/"><Menu spirits={spirits} /><MobileNav teamHref={null} live={false} showVotes={false} pending={0} unread={0} spirits={spirits} /></PathnameContext.Provider>);
  assert.equal(both(true).match(/href="\/spirits"/g)?.length, 2);
  assert.doesNotMatch(both(false), /\/spirits/);
});
