import pg from 'pg';

pg.types.setTypeParser(1700, v => parseFloat(v)); // numeric -> number
pg.types.setTypeParser(20, v => parseInt(v, 10)); // bigint -> number (counts)
pg.types.setTypeParser(1082, v => v); // date -> 'YYYY-MM-DD' string, no timezone shift

export type Db = pg.Pool | pg.PoolClient;

export function createPool(url = process.env.DATABASE_URL ?? 'postgres://app@localhost:5432/smash') {
  return new pg.Pool({ connectionString: url, max: 10 });
}

export async function tx<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Runs several reads against one moment of the database, so a write that lands between them can't mix old and new rows.
 * Given a client that is already in a transaction, it reads through that.
 */
export async function snapshot<T>(db: Db, fn: (c: Db) => Promise<T>): Promise<T> {
  if (!(db instanceof pg.Pool)) return fn(db);
  const c = await db.connect();
  try {
    await c.query('begin isolation level repeatable read read only');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

export async function one<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query(sql, params);
  if (r.rowCount !== 1) throw new HttpError(404, 'not_found', `expected one row, got ${r.rowCount}`);
  return r.rows[0];
}

export async function maybe<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T | null> {
  const r = await db.query(sql, params);
  return r.rows[0] ?? null;
}

export async function many<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows;
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}
/** A change that season rules refuse. Its message is written for the admin, so the site shows it as it is. */
export class RuleError extends HttpError {}
