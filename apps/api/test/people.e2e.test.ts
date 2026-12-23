// The people an admin can page through, and what admins did to the match PCs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findUsers, siteChanges } from '../src/services/tools.js';
import { league } from './league.js';

test('people come 50 at a time, and changes to match PCs are listed', { timeout: 120_000 }, async () => {
  const L = await league(), { db } = L;
  try {
    await db.pool.query(`insert into users (auth_provider, auth_subject, handle, display_name) select 'clerk', 'many-' || n, 'many_' || n, 'Many ' || n from generate_series(1, 120) n`);
    const pages = await Promise.all([1, 2, 3, 4].map(p => findUsers(db.pool, 'many_', p)));
    assert.deepEqual(pages.map(p => [p.users.length, p.more]), [[50, true], [50, true], [20, false], [0, false]]);
    assert.equal(new Set(pages.flatMap(p => p.users.map(u => u.id))).size, 120);
    for (const odd of [0, -1, 1.5, NaN, 1e12]) assert.equal((await findUsers(db.pool, 'many_', odd)).users[0]!.id, pages[0]!.users[0]!.id);
    const { rows: [pc] } = await db.pool.query(`insert into runners (name, token_hash) values ('Den PC', 'x') returning id`);
    await db.pool.query(`insert into audit_log (action, entity, entity_id, before, after) values ('pc.order', 'runner', $1, '{}', '{"kind":"stop"}')`, [pc.id]);
    assert.deepEqual((await siteChanges(db.pool)).filter(c => c.action === 'pc.order').map(c => [c.target, c.after.kind]), [['Den PC', 'stop']]);
  } finally { await L.close(); }
});
