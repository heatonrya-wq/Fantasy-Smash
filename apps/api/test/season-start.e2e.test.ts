// No match is before the date a season starts, and every match is still played (docs/season-rules.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { many, one } from '../src/db.js';
import { insertWeeks } from '../src/services/season.js';
import { tick } from '../src/services/tick.js';
import { league } from './league.js';

const datesOf = (pool: pg.Pool, id: string) => one(pool, `select to_char(starts_on, 'YYYY-MM-DD') starts, (select to_char(min(scheduled_at) at time zone 'America/New_York', 'YYYY-MM-DD HH24:MI') from sets where season_id = s.id) first,
  (select count(*)::int from sets where season_id = s.id) sets, (select to_char(min(starts_at) at time zone 'America/New_York', 'YYYY-MM-DD HH24:MI') from season_weeks where season_id = s.id) opens,
  (select count(*)::int from sets x join season_weeks w on w.id = x.week_id where x.season_id = s.id and not x.scheduled_at between w.starts_at and w.ends_at) outside from seasons s where id = $1`, [id]);

test('seasons start on their first match day', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, refuse } = L, pool = db.pool;
  const at = (id: string) => datesOf(pool, id);
  const january = { starts: '2027-01-04', first: '2027-01-04 00:00', sets: 384, opens: '2027-01-04 00:00', outside: 0 };
  try {
    // Ultimate plays every night, so a Wednesday start waits for Monday.
    const { id } = await edit('POST', '/seasons/new', { name: 'U', gameId: 'ultimate', startsOn: '2026-12-30' });
    assert.deepEqual(await at(id), january);

    // One made before this rule: stored as the Wednesday, with matches from Monday. It opens, other changes leave its dates, and a new date puts it right.
    await pool.query(`update seasons set starts_on = '2026-12-30' where id = $1`, [id]);
    await pool.query(`update season_weeks set starts_at = starts_at - interval '7 days', ends_at = ends_at - interval '7 days' where season_id = $1`, [id]);
    await pool.query(`update sets set scheduled_at = scheduled_at - interval '7 days' where season_id = $1`, [id]);
    await edit('PATCH', `/seasons/${id}/calendar`, { startsOn: '2026-12-30' });
    assert.equal((await at(id)).first, '2026-12-28 00:00');
    await edit('PATCH', `/seasons/${id}/calendar`, { startsOn: '2027-01-04' });
    assert.deepEqual(await at(id), january);
    await edit('PATCH', `/seasons/${id}/calendar`, { startsOn: '2026-12-28' });
    assert.deepEqual([(await at(id)).starts, (await at(id)).first], ['2026-12-28', '2026-12-28 00:00']);

    // Other match days: the schedule is new, and still not before the start.
    const melee = (await edit('POST', '/seasons/new', { name: 'M', gameId: 'melee', startsOn: '2027-01-07' })).id;
    assert.deepEqual([(await at(melee)).starts, (await at(melee)).first.slice(0, 10), (await at(melee)).opens], ['2027-01-13', '2027-01-13', '2027-01-11 00:00']);
    const sets = (await at(melee)).sets;
    await edit('PATCH', `/seasons/${melee}/calendar`, { matchDays: [0, 1, 2, 3, 4, 5, 6] });
    assert.deepEqual([(await at(melee)).starts, (await at(melee)).first.slice(0, 10), (await at(melee)).sets], ['2027-01-18', '2027-01-18', sets]);
    await refuse('PATCH', `/seasons/${melee}/calendar`, { startsOn: '2026-11-01' }, 'start_in_past');

    // Any day of the first week gives the same weeks.
    const weeks = () => many(pool, 'select week_number, starts_at, ends_at from season_weeks where season_id = $1 order by 1', [melee]), before = await weeks();
    await pool.query('delete from season_weeks where season_id = $1 and week_number > 12', [melee]);
    await insertWeeks(pool, melee, '2027-01-24', 12, before.length - 12);
    assert.deepEqual(await weeks(), before);

  } finally { await L.close(); }
});

test('manager seasons do too', { timeout: 180_000 }, async () => {
  const L = await league(), { db, edit } = L, pool = db.pool, at = (id: string) => datesOf(pool, id);
  try {
    // A manager season follows the same rule. Its first match is at midnight, so it begins when that match's votes open, before the week plans lock.
    const manager = (await edit('POST', '/seasons/new', { mode: 'manager', name: 'Man', gameId: 'ultimate', owners: 8, squads: 4, teamSize: 2, regularWeeks: 2, startsOn: '2026-12-30', test: true })).id;
    assert.deepEqual([(await at(manager)).starts, (await at(manager)).first, (await at(manager)).sets], ['2027-01-04', '2027-01-04 00:00', 64]);
    const phase = async (now: string) => { await tick(pool, new Date(now), () => {}, manager); return (await one(pool, 'select phase from seasons where id = $1', [manager])).phase; };
    assert.equal(await phase('2027-01-04T04:44:00Z'), 'drafting');
    assert.equal(await phase('2027-01-04T04:45:00Z'), 'regular');
  } finally { await L.close(); }
});
