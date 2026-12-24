import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILE, text } from '../scripts/trait-page-tips';

test('the trait page of the match PC says the same as the site', () => {
  assert.ok(readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n') === text(), 'run "node --import tsx scripts/trait-page-tips.ts" in apps/web and commit tools/control/site_tips.json');
});
