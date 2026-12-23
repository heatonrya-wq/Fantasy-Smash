import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { STANDARD_COLORS, type Look } from '../../api/src/domain/look';
import { LookForm } from '../components/admin-look';
import { BrandName, LookProvider } from '../components/look';
import { Menu } from '../components/menu';
import { MobileNav } from '../components/mobile-nav';
import { colorsOf } from '../lib/look';

const show = (look: Look) => renderToStaticMarkup(<PathnameContext.Provider value="/"><LookProvider look={look}><p><BrandName /></p><Menu showVotes /><MobileNav teamHref={null} live={false} showVotes pending={0} unread={0} /></LookProvider></PathnameContext.Provider>);

test('without a look, everything stays standard', () => {
  assert.equal(colorsOf({}), undefined);
  assert.match(show({}), /<p>FANTASY <strong>SMASH<\/strong><\/p>/);
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  for (const color of Object.values(STANDARD_COLORS)) assert.ok(css.slice(0, 900).includes(color), color);
});

test('the name, menu words and hidden links apply to both menus', () => {
  const html = show({ name: 'Brawl House League', labels: { '/fighters': 'Roster' }, hidden: ['/playoffs', '/schedule', '/votes'] });
  assert.match(html, /<p>BRAWL HOUSE <strong>LEAGUE<\/strong><\/p>/);
  assert.equal(html.match(/>Roster</g)?.length, 2);
  assert.doesNotMatch(html, /Fighters|Playoffs|Schedule|My Votes/);
  assert.match(show({ name: 'Smashers' }), /<p><strong>SMASHERS<\/strong><\/p>/);
});

test('the form warns about colors that are hard to read', () => {
  const form = (look: Look) => renderToStaticMarkup(<AppRouterContext.Provider value={{ refresh() {} } as never}><LookForm look={look} /></AppRouterContext.Provider>);
  assert.doesNotMatch(form({}), /role="alert"|Reset everything/);
  assert.match(form({ background: '#eeeeee' }), /role="alert".*too light/);
  assert.match(form({ home: ['leaders'] }), /Show My week/);
});

test('every color a look sets is used by the style sheets', () => {
  const css = ['app/globals.css', 'app/messages.css', 'app/navigation.css', 'app/mobile.css'].map(f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('');
  const set = Object.keys(colorsOf({ accent: '#7df9ff', background: '#14001f', panel: '#2a1040' })!);
  assert.ok(set.length > 15);
  for (const name of set) assert.ok(css.includes(`var(${name}`), name);
});
