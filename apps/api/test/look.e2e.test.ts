// The site's name, logo, colors, menu and home page, set by an admin.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorProblem, HOME_PARTS, MENU, STANDARD_COLORS } from '../src/domain/look.js';
import { siteChanges } from '../src/services/tools.js';
import { league } from './league.js';

test('colors that are hard to read are refused', () => {
  assert.equal(colorProblem({}), null);
  assert.equal(colorProblem({ accent: '#7df9ff', background: '#12001f', panel: '#2a1040' }), null);
  assert.match(colorProblem({ background: '#ffffff' })!, /background/);
  assert.match(colorProblem({ panel: '#c0c0c0' })!, /boxes/);
  assert.match(colorProblem({ accent: '#101010' })!, /accent/);
});

test('an admin sets the look, and an empty one resets it', { timeout: 120_000 }, async () => {
  const L = await league(), { db, edit, refuse } = L;
  const look = () => L.ok('GET', '/v1/look', null);
  try {
    assert.deepEqual(await look(), {});
    // The form sends everything, so what is still standard isn't saved.
    const standard = { name: 'Fantasy Smash', description: '', logoUrl: '', ...STANDARD_COLORS, labels: MENU, hidden: [], home: Object.keys(HOME_PARTS) };
    await edit('PUT', '/look', standard);
    assert.deepEqual(await look(), {});
    const mine = { ...standard, name: '  Brawl   House ', accent: '#7DF9FF', logoUrl: 'https://example.com/logo.png', labels: { ...MENU, '/votes': 'Ballots', '/leagues': ' ' }, hidden: ['/playoffs'], home: ['leaders', 'mine'] };
    await edit('PUT', '/look', mine);
    assert.deepEqual(await look(), { name: 'Brawl House', accent: '#7df9ff', logoUrl: 'https://example.com/logo.png', labels: { '/votes': 'Ballots' }, hidden: ['/playoffs'], home: ['leaders', 'mine'] });
    for (const [change, code] of [
      [{ name: 'x'.repeat(31) }, 'bad_name'], [{ name: 5 }, 'bad_setting'], [{ logoUrl: 'javascript:alert(1)' }, 'bad_logo'], [{ accent: 'red;}' }, 'bad_color'], [{ background: '#ffffff' }, 'hard_to_read'],
      [{ labels: { '/admin': 'Hi' } }, 'bad_setting'], [{ hidden: ['/leagues'] }, 'bad_setting'], [{ hidden: ['/about', '/about'] }, 'bad_setting'], [{ home: [] }, 'empty_home'], [{ home: ['news'] }, 'bad_setting'],
    ] as const) await refuse('PUT', '/look', { ...mine, ...change }, code);
    assert.equal((await look()).name, 'Brawl House', 'a refused change saves nothing');
    await edit('PUT', '/look', {});
    assert.deepEqual(await look(), {});
    assert.equal((await siteChanges(db.pool)).filter(c => c.action === 'site.look').length, 2, 'saving the same look again is no change');
  } finally { await L.close(); }
});
