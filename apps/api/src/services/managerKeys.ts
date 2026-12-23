// Keys that open /v1/manager/* for one owner, and nothing else. A key is shown once and never stored or logged.

import { createHash, randomBytes } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';

export const KEY = /^fsk_[A-Za-z0-9_-]{43}$/;
const PER_OWNER = 5, PER_MINUTE = 120;
const hashOf = (key: string) => createHash('sha256').update(key).digest('hex');

export const keysOf = (db: Db, ownerId: string) => many(db, `select id, name, last_four "lastFour", created_at "createdAt", last_used_at "lastUsedAt" from owner_keys where fantasy_team_id = $1 and revoked_at is null order by created_at`, [ownerId]);

export async function makeKey(db: Db, ownerId: string, name: unknown) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40) throw new HttpError(400, 'bad_name');
  await db.query('select 1 from fantasy_teams where id = $1 for update', [ownerId]);
  if ((await keysOf(db, ownerId)).length >= PER_OWNER) throw new HttpError(409, 'too_many_keys');
  const key = `fsk_${randomBytes(32).toString('base64url')}`;
  const row = await one(db, 'insert into owner_keys (fantasy_team_id, name, hash, last_four) values ($1,$2,$3,$4) returning id, name, last_four "lastFour"', [ownerId, name.trim(), hashOf(key), key.slice(-4)]);
  return { ...row, key };
}
export async function revokeKey(db: Db, ownerId: string, id: string) {
  const r = await db.query('update owner_keys set revoked_at = now() where id::text = $1 and fantasy_team_id = $2 and revoked_at is null', [id, ownerId]);
  if (!r.rowCount) throw new HttpError(404, 'not_found');
  return { revoked: true };
}

/** Finds whose key it is. Each API has its own counts, which start again every minute. */
export function keyring() {
  let started = Date.now(); const counts = new Map<string, number>();
  return async (db: Db, key: string): Promise<string> => {
    const k = KEY.test(key) ? await maybe(db, `select k.id, k.fantasy_team_id owner from owner_keys k join fantasy_teams t on t.id = k.fantasy_team_id join leagues l on l.id = t.league_id
      where k.hash = $1 and k.revoked_at is null and l.manager and (not t.computer or exists (select 1 from ai_owners a where a.fantasy_team_id = t.id and a.kind = 'claude'))`, [hashOf(key)]) : null;
    if (!k) throw new HttpError(401, 'bad_key');
    if (Date.now() - started >= 60_000) { counts.clear(); started = Date.now(); }
    const n = (counts.get(k.id) ?? 0) + 1;
    counts.set(k.id, n);
    if (n > PER_MINUTE) throw new HttpError(429, 'too_many_requests', 'too many requests; wait a minute');
    if (n === 1) await db.query('update owner_keys set last_used_at = now() where id = $1', [k.id]);
    return k.owner;
  };
}
