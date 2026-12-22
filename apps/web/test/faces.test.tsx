import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { Mark } from '../components/ui';
import { FACES } from '../lib/faces';

test('every fighter picture in the folder is used, and a fighter without one gets no icon', () => {
  const files = readdirSync(new URL('../public/faces', import.meta.url)).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4));
  assert.deepEqual([...FACES].sort(), files.sort());
  assert.match(renderToStaticMarkup(<Mark slug="byleth" />), /src="\/faces\/byleth\.png"/);
  assert.equal(renderToStaticMarkup(<Mark slug="nobody" />), '');
});
