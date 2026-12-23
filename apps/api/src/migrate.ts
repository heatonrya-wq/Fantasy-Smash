import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { createPool } from './db.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../db/migrations');

// Deadlock, lock timeout, serialization failure: the running site was in the way, so the same file can work a moment later.
const BUSY = ['40P01', '55P03', '40001'];
const TRIES = 10;

/** One transaction, tried again when the site's previous version, still running during an update, holds the same tables. */
async function attempt<T>(pool: pg.Pool, what: string, log: (line: string) => void, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      // One process migrates at a time. Waiting here blocks nobody else.
      await c.query(`set local lock_timeout = '60s'`);
      await c.query(`select pg_advisory_xact_lock(hashtext('schema_migrations'))`);
      // While a migration waits for a table, every page that reads it waits behind it. So it gives up soon and lets them through.
      await c.query(`set local lock_timeout = '3s'`);
      const r = await fn(c);
      await c.query('commit');
      return r;
    } catch (e) {
      await c.query('rollback').catch(() => {});
      if (n === TRIES || !BUSY.includes((e as { code?: string }).code ?? '')) throw new Error(`${what} failed: ${(e as Error).message}`, { cause: e });
      log(`${what} was blocked (try ${n} of ${TRIES}): ${(e as Error).message}`);
    } finally {
      c.release();
    }
    await new Promise(r => setTimeout(r, Math.min(500 * n, 3000)));
  }
}

export async function migrate(pool: pg.Pool, log: (line: string) => void = console.log, dir = DIR) {
  const made = (await pool.query(`select to_regclass('schema_migrations') t`)).rows[0].t;
  if (!made) await attempt(pool, 'schema_migrations', log, c => c.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())'));
  const done = new Set((await pool.query('select name from schema_migrations')).rows.map(r => r.name));
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const applied = await attempt(pool, `migration ${f}`, log, async c => {
      // Another process may have applied it since the list was read.
      if ((await c.query('select 1 from schema_migrations where name = $1', [f])).rowCount) return false;
      await c.query(readFileSync(join(dir, f), 'utf8'));
      await c.query('insert into schema_migrations (name) values ($1)', [f]);
      return true;
    });
    if (applied) log(`applied ${f}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pool = createPool();
  migrate(pool).then(() => pool.end()).catch(e => { console.error(e); process.exit(1); });
}
