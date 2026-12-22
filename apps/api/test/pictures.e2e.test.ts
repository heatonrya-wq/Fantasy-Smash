// Pictures admins upload for teams and fighters.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { one } from '../src/db.js';
import { MAX_PICTURE } from '../src/services/pictures.js';
import { league } from './league.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('an admin uploads a logo and a fighter picture', async () => {
  const L = await league(), { db, edit, refuse, view, lastChange } = L, app = buildApp({ pool: db.pool, devAuth: true });
  const bytes = { 'content-type': 'application/octet-stream' }, upload = (b: Buffer, as = 'boss') => L.call('POST', '/admin/pictures', as, b, bytes);
  try {
    assert.equal((await upload(PNG, 'someone')).b.error, 'admin_only');
    assert.equal((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'))).b.error, 'not_a_picture');
    assert.equal((await upload(Buffer.concat([PNG, Buffer.alloc(MAX_PICTURE)]))).b.error, 'picture_too_big');
    const { url } = (await upload(PNG)).b;
    assert.match(url, /^\/pictures\/[0-9a-f-]{36}$/);
    assert.equal((await upload(PNG)).b.url, url); // the same picture is kept once

    const got = await app.inject({ method: 'GET', url: `/v1${url}` });
    assert.deepEqual([got.statusCode, got.headers['content-type'], got.headers['x-content-type-options']], [200, 'image/png', 'nosniff']);
    assert.ok(got.rawPayload.equals(PNG));
    assert.equal((await app.inject({ method: 'GET', url: '/v1/pictures/00000000-0000-4000-8000-000000000000' })).statusCode, 404);

    const data = await view(), team = data.teams[0], fighter = data.fighters[0];
    await edit('PATCH', `/cpu-teams/${team.id}`, { logoUrl: url });
    await edit('PATCH', `/fighters/${fighter.id}`, { pictureUrl: url });
    assert.equal((await one(db.pool, 'select picture_url from fighters where id = $1', [fighter.id])).picture_url, url);
    await edit('POST', `/changes/${(await lastChange()).id}/undo`);
    assert.equal((await one(db.pool, 'select picture_url from fighters where id = $1', [fighter.id])).picture_url, null);
    assert.equal((await view()).teams.find((t: any) => t.id === team.id).logoUrl, url);
    for (const bad of ['/pictures/../admin', '/other/x.png', 'http://x.test/a.png', 'javascript:alert(1)']) await refuse('PATCH', `/cpu-teams/${team.id}`, { logoUrl: bad }, 'bad_logo');
  } finally { await app.close(); await L.close(); }
});
