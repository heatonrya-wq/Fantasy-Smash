import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { Mark } from '../components/ui';
import { FACES, facePath } from '../lib/faces';

const folder = new URL('../public/faces/', import.meta.url);
const fighters = (file: string) => [...readFileSync(new URL(`../../api/src/seed/${file}.ts`, import.meta.url), 'utf8').match(/CHARACTERS[^=]*=\s*(\[[\s\S]*?\n\]);/)![1]!.matchAll(/\[\s*\d+,\s*['"]([^'"]+)/g)].map(m => m[1]!);

test('the lists match the picture folders', () => {
  assert.deepEqual(Object.keys(FACES).sort(), readdirSync(folder).sort());
  for (const [game, list] of Object.entries(FACES)) assert.deepEqual([...list].sort(), readdirSync(new URL(`${game}/`, folder)).map(f => f.slice(0, -4)).sort(), game);
});

test('every fighter shows a picture from their own game, except the ones known to be missing', () => {
  const own: Array<[string, string, string]> = [['catalog', 'melee', 'melee'], ['brawlCatalog', 'brawl', 'brawl'], ['sm4shCatalog', 'smash4', 'smash4'], ['sm4sh3dsCatalog', 'smash4-3ds', 'smash4'], ['ultimateCatalog', 'ultimate', 'ultimate']];
  const wrong = own.flatMap(([file, game, from]) => fighters(file).filter(f => facePath(f, game) !== `/faces/${from}/${f}.png`));
  assert.deepEqual(wrong.sort(), ['cuphead-mii-gunner', 'doom-slayer-mii-gunner']);
  for (const [file, game] of [['remixCatalog', 'smash-remix'], ['ssb64Catalog', 'ssb64'], ['projectMCatalog', 'project-m']] as const) for (const f of fighters(file)) assert.ok(facePath(f, game), `${game} ${f}`);
});

test('a fighter without a picture gets no icon', () => {
  assert.match(renderToStaticMarkup(<Mark slug="mario" game="ultimate" />), /src="\/faces\/ultimate\/mario\.png"/);
  assert.equal(renderToStaticMarkup(<Mark slug="cuphead-mii-gunner" game="ultimate" />), '');
});
