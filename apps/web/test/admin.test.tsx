import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';

// Node cannot import the components' style sheets.
register('data:text/javascript,' + encodeURIComponent("export const load = (url, context, next) => url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context);"));

const season = (id: string, name: string, phase: string, test = false) => ({ id, name, phase, test });
const seasons = [season('s2', 'Season 2', 'preseason'), season('b1', 'Brawl Season 1', 'preseason'), season('new', 'Season 3', 'setup'),
  season('t1', 'Smash 4 show test (test 1)', 'regular', true), season('s1', 'Season 1', 'complete')];
const teams = [{ id: 'a', name: 'Arwing Aces' }, { id: 'm', name: 'Mushroom Crew' }];
const fighter = (id: string, name: string, teamId: string, level: number) => ({ id, name, character: name, characterId: id, slug: name.toLowerCase(), teamId, level, nickname: null, pictureUrl: null, played: id === 'fox' });

test('the admin center has one menu and one season list', async () => {
  const { ADMIN_PAGES } = await import('../lib/admin-pages'), { AdminFrame } = await import('../components/admin-frame'), { FighterList } = await import('../components/admin-forms');
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} } as never;
  const fighters = [fighter('falco', 'Falco', 'a', 8), fighter('fox', 'Fox', 'a', 6), fighter('mario', 'Mario', 'm', 7), fighter('luigi', 'Luigi', 'm', 7)] as never;
  const data = { fighters, characters: [{ id: 'falco', name: 'Falco' }, { id: 'fox', name: 'Fox' }], teams, limits: { level: [5, 9] } } as never;
  const html = renderToStaticMarkup(<AppRouterContext.Provider value={router}><AdminFrame page="" seasonId="s2" seasons={seasons}><FighterList fighters={fighters} data={data} /></AdminFrame></AppRouterContext.Provider>);
  if (process.env.PREVIEW) writeFileSync(process.env.PREVIEW, html);
  const menu = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
  assert.equal(menu.match(/<a /g)?.length, ADMIN_PAGES.reduce((n, [, pages]) => n + pages.length, 0));
  assert.match(menu, /aria-current="page"[^>]*>Fighters</);
  assert.match(html, /<optgroup label="Hidden"><option value="\/admin\?season=new">Season 3</);
  assert.match(html, /<optgroup label="Test seasons"><option value="\/admin\?season=t1">/);
  assert.equal(html.match(/>Edit</g)?.length, 4);
  assert.doesNotMatch(html, /Swap teams with/); // only after Edit
  assert.doesNotMatch(renderToStaticMarkup(<AppRouterContext.Provider value={router}><AdminFrame page="people" seasonId="s2" seasons={seasons}>x</AdminFrame></AppRouterContext.Provider>), /<span>Season<\/span>/);
});

// Next.js throws when a server page calls a function from a 'use client' file. That once broke every admin page, and types don't show it.
test('server pages take only components from browser files', () => {
  const app = fileURLToPath(new URL('../app', import.meta.url)), browser = (file: string) => /^\s*['"]use client['"]/.test(readFileSync(file, 'utf8'));
  const wrong: string[] = [];
  let checked = 0;
  for (const name of readdirSync(app, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f))) {
    const file = join(app, name);
    if (browser(file)) continue;
    for (const [, names, from] of readFileSync(file, 'utf8').matchAll(/^import \{([^}]+)\} from '(\.[^']+)'/gm)) {
      const base = resolve(dirname(file), from!), target = [`${base}.tsx`, `${base}.ts`].find(f => existsSync(f));
      if (!target || !browser(target)) continue;
      checked++;
      for (const n of names!.split(',').map(x => x.trim()).filter(Boolean)) if (!/^(type |[A-Z][a-z])/.test(n)) wrong.push(`${name}: ${n}`);
    }
  }
  assert.ok(checked > 10);
  assert.deepEqual(wrong, []);
});

test('a limited admin sees only their own pages', async () => {
  const { canOpen, pagesFor } = await import('../lib/admin-pages');
  assert.deepEqual(pagesFor(['matches', 'site']).map(([label]) => label), ['Matches', 'Site']);
  assert.equal(pagesFor(null).length, 4);
  assert.deepEqual(['', 'runner', 'leagues', 'people'].map(p => canOpen(['matches'], p)), [false, true, false, false]);
});

test('people: the owner is protected and parts show for other admins', async () => {
  const { People } = await import('../components/admin-tools');
  const row = (handle: string, more: object) => ({ id: handle, handle, displayName: handle, status: 'active' as const, isAdmin: true, muted: false, createdAt: '2026-12-01T00:00:00Z', ...more });
  const users = [row('ryan', { isOwner: true }), row('friend', { adminParts: ['matches'] }), row('player', { isAdmin: false })];
  const html = (me: string, more: object) => renderToStaticMarkup(<AppRouterContext.Provider value={{ refresh() {}, push() {} } as never}><People users={users} changes={[]} me={me} query="" seasonId="s" {...more} /></AppRouterContext.Provider>);
  const owner = html('ryan', { owner: true }), limited = html('friend', { parts: ['matches'] });
  assert.equal(owner.match(/Can change/g)?.length, 1);
  assert.match(owner, /Make owner/);
  assert.doesNotMatch(limited, /Make owner|Make admin|Remove admin|Can change/);
  assert.match(limited, /<input disabled=""[^>]*aria-label="Handle of ryan"/);
});
