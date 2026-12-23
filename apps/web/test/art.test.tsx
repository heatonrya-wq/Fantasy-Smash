import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { ULTIMATE_CHARACTERS, ULTIMATE_ITEMS } from '../../api/src/seed/ultimateCatalog';
import { SUMMONS } from '../../api/src/seed/summons/ultimate';
import { Render, ThingLine } from '../components/art';
import { Things, ThingTips } from '../components/things';
import { renderPath, thingPath, whatItDoes, type ThingKind } from '../lib/art';
import { WHAT_IT_DOES } from '../lib/what-it-does';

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

const all: Array<[ThingKind, string, string[]]> = [['item', 'items', ULTIMATE_ITEMS.map(i => i[2])], ...(['pokemon', 'assist'] as const).map((kind): [ThingKind, string, string[]] => [kind, kind, SUMMONS.filter(s => s[1] === kind).map(s => s[3])])];

test('every Ultimate item, Pokémon and Assist Trophy says what it does in one or two short sentences, and none is left over', () => {
  for (const [kind, , names] of all) {
    assert.deepEqual(names.filter(n => !whatItDoes(kind, n, 'ultimate')), [], kind);
    assert.equal(Object.keys(WHAT_IT_DOES[kind]).length, names.length, kind);
    for (const [name, line] of Object.entries(WHAT_IT_DOES[kind])) assert.ok(/^[A-Z].*[.]$/.test(line) && line.length <= 125 && !/[—\d']/.test(line), `${name}: ${line}`);
  }
  assert.equal(whatItDoes('item', 'Hammer', 'melee'), null);
  assert.match(renderToStaticMarkup(<ThingTips kind="item" names={['Hammer']} game="ultimate" />), /<button[^>]*>Hammer<\/button>/);
});

test('every Ultimate item, Pokémon and Assist Trophy has a picture, large and small, and none is left over', () => {
  for (const [kind, folder, names] of all) {
    assert.deepEqual(names.filter(n => !good(thingPath(kind, n, 'ultimate')) || !good(thingPath(kind, n, 'ultimate', true))), [], kind);
    assert.equal(readdirSync(file(`/art/ultimate/${folder}`)).length, names.length * 2, kind);
  }
});

test('things show their picture and name, and only the name in a game without pictures', () => {
  assert.match(renderToStaticMarkup(<Things kind="item" names={["Lip's Stick"]} game="ultimate" />), /src="\/art\/ultimate\/items\/lips-stick\.webp" alt="Lip&#x27;s Stick".*<b>Lip&#x27;s Stick<\/b>/);
  assert.equal(renderToStaticMarkup(<Things kind="item" names={['Beam Sword']} game="melee" />), '<p><b>Beam Sword</b></p>');
  assert.equal(renderToStaticMarkup(<ThingLine kind="item" names={['Beam Sword', 'Hammer']} game="melee" />), 'Beam Sword · Hammer');
  assert.match(renderToStaticMarkup(<ThingLine kind="pokemon" names={['Mew (Riptide)']} game="ultimate" />), /pokemon\/mew-s\.webp/);
});
