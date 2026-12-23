import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { ULTIMATE_CHARACTERS } from '../../api/src/seed/ultimateCatalog';
import { Render } from '../components/art';
import { renderPath } from '../lib/art';

const file = (path: string) => new URL(`../public${path}`, import.meta.url);
const good = (path: string | null) => !!path && existsSync(file(path)) && readFileSync(file(path)).subarray(8, 12).toString() === 'WEBP';

test('every Ultimate fighter has a full-body picture, large and small, and none is left over', () => {
  const slugs = ULTIMATE_CHARACTERS.map(f => f[1]);
  assert.equal(slugs.length, 96);
  assert.deepEqual(slugs.filter(s => !good(renderPath({ slug: s, game: 'ultimate' })) || !good(renderPath({ slug: s, game: 'ultimate' }, true))), []);
  assert.equal(readdirSync(file('/art/ultimate/fighters')).length, slugs.length * 2);
});

test('the admin’s own picture wins, and other games have none', () => {
  const html = (f: Parameters<typeof Render>[0]['f']) => renderToStaticMarkup(<Render f={f} />);
  assert.match(html({ name: 'Mario', slug: 'mario', game: 'ultimate' }), /src="\/art\/ultimate\/fighters\/mario-s\.webp" alt="Mario"/);
  assert.match(html({ name: 'Mario', slug: 'mario', game: 'ultimate', picture_url: '/pictures/x' }), /src="\/pictures\/x"/);
  assert.equal(html({ name: 'Mario', slug: 'mario', game: 'melee' }), '');
  assert.equal(html({ name: 'Nobody', slug: 'nobody', game: 'melee' }), '');
});
