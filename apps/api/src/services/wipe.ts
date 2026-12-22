// Deletes one row with everything that belongs to it, such as a whole season or a fantasy league. The database's own foreign keys say
// what belongs to it, so a table added later is covered without a change here.

import { many, type Db } from '../db.js';

const KEEP = ['audit_log']; // stays, but no longer points at what was deleted
const NEVER = ['users', 'runners', 'presets', 'site_settings', 'games', 'characters', 'stages', 'items'];

interface Link { child: string; column: string; parent: string; key: string; columns: number }

export async function wipe(db: Db, table: 'seasons' | 'leagues', id: string) {
  // A link the database empties by itself (on delete set null), such as a week's headline match, doesn't make a row belong to the other.
  const links = await many<Link>(db, `select c.conrelid::regclass::text child, a.attname "column", c.confrelid::regclass::text parent, k.attname key, array_length(c.conkey, 1) columns
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] join pg_attribute k on k.attrelid = c.confrelid and k.attnum = c.confkey[1]
    where c.contype = 'f' and c.connamespace = current_schema()::regnamespace and c.conrelid <> c.confrelid and c.confdeltype <> 'n'`);
  // Everything below the table, each one after all of its own parents.
  const below = new Set([table as string]);
  for (const t of below) for (const l of links) if (l.parent === t && !KEEP.includes(l.child)) below.add(l.child);
  const wrong = [...below].find(t => NEVER.includes(t)) ?? links.find(l => below.has(l.parent) && l.columns !== 1)?.child;
  if (wrong) throw new Error(`${table} can't be deleted while ${wrong} depends on it`);
  const order: string[] = [];
  while (order.length < below.size) {
    const next = [...below].find(t => !order.includes(t) && links.every(l => l.child !== t || !below.has(l.parent) || order.includes(l.parent)));
    if (!next) throw new Error('tables that point at each other');
    order.push(next);
  }

  await db.query('create temp table if not exists doomed (tbl text, col text, val text) on commit drop');
  await db.query('truncate doomed');
  const belongs = (t: string) => t === table ? 'id = $1::uuid' : links.filter(l => l.child === t && below.has(l.parent))
    .map(l => `"${l.column}"::text in (select val from doomed where tbl = '${l.parent}' and col = '${l.key}')`).join(' or ');
  const args = (t: string) => (t === table ? [id] : []);
  for (const t of order) for (const key of new Set(links.filter(l => l.parent === t).map(l => l.key))) {
    await db.query(`insert into doomed select '${t}', '${key}', "${key}"::text from ${t} where ${belongs(t)}`, args(t));
  }
  // Inbox lines about its leagues would link to nothing.
  await db.query(`delete from notifications where data->>'leagueId' in (select val from doomed where tbl = 'leagues' and col = 'id')`);
  for (const l of links.filter(l => KEEP.includes(l.child) && below.has(l.parent))) {
    await db.query(`update ${l.child} set "${l.column}" = null where "${l.column}"::text in (select val from doomed where tbl = '${l.parent}' and col = '${l.key}')`);
  }
  for (const t of [...order].reverse()) await db.query(`delete from ${t} where ${belongs(t)}`, args(t));
}
