// Migrations run while the site's previous version still uses the tables: they step aside, try again, and never run twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from '../src/migrate.js';
import { freshDb } from './helpers.js';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

test('a migration blocked by the running site is tried again', async () => {
  const db = await freshDb(), dir = mkdtempSync(join(tmpdir(), 'fs-migrate-'));
  const site = await db.pool.connect(), seen: string[] = [], log = (l: string) => { seen.push(l); };
  const add = (name: string, sql: string) => writeFileSync(join(dir, name), sql);
  const columns = async (t: string) => (await db.pool.query(`select count(*)::int n from information_schema.columns where table_name = $1`, [t])).rows[0].n;
  try {
    await db.pool.query('create table one (a int); create table two (a int)');

    // Lock timeout: the site holds a table for longer than the migration waits. Meanwhile others get through.
    add('901.sql', 'alter table one add b int; alter table two add b int');
    await site.query('begin'); await site.query('select * from two');
    const slow = migrate(db.pool, log, dir);
    await sleep(500);
    const asked = Date.now(); await db.pool.query('select * from one');
    assert.ok(Date.now() - asked < 6000, 'a page waits for one try at most');
    await sleep(3500);
    assert.equal(await columns('one'), 1, 'a try that failed leaves nothing behind');
    await site.query('commit'); await slow;
    assert.ok(seen.some(l => /901\.sql was blocked .*lock timeout/.test(l)), seen.join('\n'));
    assert.deepEqual([await columns('one'), await columns('two')], [2, 2]);

    // Deadlock: the migration has table one and wants two, the site has two and wants one.
    seen.length = 0; add('902.sql', 'alter table one add c int; alter table two add c int');
    await site.query('begin'); await site.query('select * from two');
    const stuck = migrate(db.pool, log, dir);
    while (!(await db.pool.query(`select 1 from pg_locks where not granted and relation = 'two'::regclass`)).rowCount) await sleep(20);
    await site.query('select * from one'); await site.query('commit'); await stuck;
    assert.ok(seen.some(l => /902\.sql was blocked .*deadlock/.test(l)), seen.join('\n'));
    assert.deepEqual([await columns('one'), await columns('two')], [3, 3]);

    // Two processes at once: the file runs once.
    seen.length = 0; add('903.sql', 'select pg_sleep(1); alter table one add d int');
    await Promise.all([migrate(db.pool, log, dir), migrate(db.pool, log, dir)]);
    assert.deepEqual(seen, ['applied 903.sql']);

    // Any other error stops at once.
    seen.length = 0; add('904.sql', 'alter table missing add d int');
    await assert.rejects(migrate(db.pool, log, dir), /migration 904\.sql failed: .*missing/);
    assert.deepEqual(seen, []);
  } finally {
    site.release(); await db.drop(); rmSync(dir, { recursive: true, force: true });
  }
});
