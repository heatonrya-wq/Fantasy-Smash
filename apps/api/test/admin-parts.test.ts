import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADMIN_PARTS, allows, partOf, partOfAction } from '../src/domain/adminParts.js';

test('each admin route belongs to the part of the menu it is on', () => {
  for (const [method, path, part] of [
    ['PATCH', '/admin/fighters/:id', 'teams'], ['PATCH', '/admin/cpu-teams/:id', 'teams'], ['PATCH', '/admin/seasons/:id/levels', 'teams'],
    ['POST', '/admin/sets/:id/result', 'matches'], ['POST', '/admin/runners/:id/orders', 'matches'], ['PUT', '/admin/video', 'matches'], ['POST', '/admin/seasons/:id/run/start', 'matches'],
    ['PATCH', '/admin/leagues/:id', 'season'], ['PATCH', '/admin/seasons/:id', 'season'], ['POST', '/admin/seasons/:id/test/jump', 'season'],
    ['PATCH', '/admin/users/:id', 'site'], ['PUT', '/admin/look', 'site'], ['PUT', '/admin/announcement', 'site'],
    ['GET', '/admin/users', null], ['PUT', '/admin/pictures', null], ['GET', '/v1/live', null],
  ] as const) assert.equal(partOf(method, path), part, path);
  // Any route added later belongs to some part.
  const routes = [...readFileSync(new URL('../src/app.ts', import.meta.url), 'utf8').matchAll(/(post|put|patch|delete)', ?['`](\/admin\/[^'`]+)|app\.(post|put|patch|delete)\(['`](\/admin\/[^'`]+)/g)].map(m => [m[1] ?? m[3], m[2] ?? m[4]] as [string, string]);
  assert.ok(routes.length > 40);
  for (const [method, path] of routes) if (path !== '/admin/pictures') assert.ok(ADMIN_PARTS.includes(partOf(method.toUpperCase(), path)!), path);
});

test('undoing a change needs the part the change belongs to', () => {
  assert.deepEqual(['fighter.level', 'team.edit', 'set.result', 'vote.time', 'league.points', 'season.rules', 'user.edit', 'anything'].map(partOfAction),
    ['teams', 'teams', 'matches', 'matches', 'season', 'season', 'site', 'season']);
  assert.ok(allows(null, 'site') && allows(['matches'], null) && allows(['matches'], 'matches') && !allows(['matches'], 'site'));
});
