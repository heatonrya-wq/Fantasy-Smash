import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

// next build can't find a .ts file by its .js name, which is how the API's files import each other. Types are gone before it looks.
// tsc and tsx find it, so only the build on Render would fail.
const web = resolve(import.meta.dirname, '..');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));
/** What a file imports or passes on as a value. */
const values = (file: string) => [...readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)([^;'"]*?)\s*from\s+['"]([^'"]+)['"]/gm)]
  .filter(([, names]) => !/^\{(\s*type\s[^,}]+,?)*\s*\}$/.test(names!)).map(m => m[2]!);

test('no API file the website uses imports a value by a .js name', () => {
  const shared = new Set(['app', 'components', 'lib'].flatMap(d => files(join(web, d))).flatMap(f => values(f).filter(v => v.includes('api/src/')).map(v => `${resolve(dirname(f), v)}.ts`)));
  assert.ok(shared.size > 5);
  assert.deepEqual([...shared].flatMap(f => values(f).filter(v => v.endsWith('.js')).map(v => `${f.replace(/^.*[\\/]/, '')} imports ${v}`)), []);
});
