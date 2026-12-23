// Admins who can change only some parts, and the owner nobody else can change.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './helpers.js';
import { league } from './league.js';

test('a limited admin changes only their parts, and nobody but the owner changes the owner', { timeout: 120_000 }, async () => {
  const L = await league(), { ok, call, edit, refuse } = L;
  try {
    const id = async (handle: string) => (await ok('GET', '/v1/me', handle)).id as string;
    const boss = await id('boss'), helper = await id('helper'), partner = await id('partner'), player = await id('player');
    assert.deepEqual((({ isOwner, adminParts }) => [isOwner, adminParts])(await ok('GET', '/v1/me', 'boss')), [true, null]);
    await edit('PATCH', `/users/${partner}`, { isAdmin: true });
    await refuse('PATCH', `/users/${helper}`, { isAdmin: true, adminParts: ['nothing'] }, 'bad_setting');
    await edit('PATCH', `/users/${helper}`, { isAdmin: true, adminParts: ['site', 'matches'] });
    const as = async (who: string, method: string, url: string, b?: any) => { const r = await call(method, `/admin${url}`, who, b); return r.s < 300 ? 'ok' : r.b.error; };

    // Reading is open; changing is limited to matches and the site.
    assert.equal(await as('helper', 'GET', `/seasons/${L.season.id}/editor`), 'ok');
    assert.equal(await as('helper', 'PUT', '/announcement', { text: 'Hello' }), 'ok');
    assert.equal(await as('helper', 'PATCH', `/seasons/${L.season.id}`, { name: 'Mine' }), 'not_your_part');
    assert.equal(await as('helper', 'PATCH', `/%73easons/${L.season.id}`, { name: 'Mine' }), 'not_your_part');
    // Undoing someone's level change is part of Teams.
    const fighter = (await L.view()).fighters?.[0]?.id ?? (await L.db.pool.query('select id from fighters limit 1')).rows[0].id;
    const level = (await L.db.pool.query('select level from fighters where id = $1', [fighter])).rows[0].level;
    await edit('PATCH', `/fighters/${fighter}`, { level: level === 5 ? 6 : 5 });
    assert.equal(await as('helper', 'POST', `/changes/${(await L.lastChange()).id}/undo`, {}), 'not_your_part');

    // People: a limited admin can look after players, never other admins or their own rights.
    assert.equal(await as('helper', 'PATCH', `/users/${player}`, { muted: true }), 'ok');
    assert.equal(await as('helper', 'PATCH', `/users/${player}`, { isAdmin: true }), 'full_admin_only');
    assert.equal(await as('helper', 'PATCH', `/users/${partner}`, { status: 'suspended' }), 'full_admin_only');
    assert.equal(await as('helper', 'PATCH', `/users/${helper}`, { adminParts: null }), 'not_yourself');

    // The owner.
    for (const change of [{ status: 'suspended' }, { isAdmin: false }, { handle: 'gone' }]) assert.equal(await as('partner', 'PATCH', `/users/${boss}`, change), 'owner_only');
    assert.equal(await as('partner', 'PATCH', `/users/${partner}`, { isOwner: true }), 'owner_only');
    assert.equal(await as('boss', 'PATCH', `/users/${helper}`, { isOwner: true }), 'ok');
    assert.deepEqual((await L.db.pool.query('select handle, admin_parts, is_admin from users where is_owner')).rows, [{ handle: 'helper', admin_parts: null, is_admin: true }]);
    assert.equal(await as('boss', 'PATCH', `/users/${helper}`, { status: 'suspended' }), 'owner_only');
    assert.equal(await as('helper', 'PATCH', `/users/${boss}`, { isAdmin: false }), 'ok');
    assert.equal(await as('boss', 'PUT', '/announcement', { text: '' }), 'admin_only');
  } finally { await L.close(); }
});

test('on a site that already has admins, only a lone one becomes the owner', { timeout: 120_000 }, async () => {
  const db = await freshDb(), q = async (s: string) => (await db.pool.query(s)).rows;
  try {
    await q(`insert into users (auth_subject, handle, display_name, is_admin, created_at) values ('test:1','bot','b',true,'2026-01-01'),('u1','first','f',true,'2026-02-01'),('u2','second','s',false,'2026-03-01'),('u3','player','p',false,'2026-01-02')`);
    const migrate = async () => { await q('drop index one_owner; alter table users drop column is_owner, drop column admin_parts'); await q(readFileSync(new URL('../../../db/migrations/034_admin_parts.sql', import.meta.url), 'utf8')); };
    await migrate();
    assert.deepEqual(await q('select handle, admin_parts from users where is_owner'), [{ handle: 'first', admin_parts: null }]);
    await q(`update users set is_admin = true where handle = 'second'`);
    await migrate();
    assert.deepEqual(await q('select handle from users where is_owner'), []);
    await assert.rejects(q(`update users set admin_parts = '{}' where handle = 'second'`));
  } finally { await db.drop(); }
});
