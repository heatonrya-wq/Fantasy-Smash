import { test } from 'node:test';
import assert from 'node:assert/strict';
import { league } from './league.js';
import { holidaysBetween } from '../src/domain/holidays.js';

test('each week has one headliner and only admins can change its billing', async () => {
  const l = await league();
  try {
    const path = `/seasons/${l.season.id}`;
    const url = path + '/weeks/1/headliner';
    const schedule = async (query = '') => l.ok('GET', '/v1' + path + '/schedule' + query, null);
    const first = async () => (await schedule('?week=1')).filter((s: any) => s.headliner);
    const sets = await schedule();
    for (const week of new Set(sets.map((s: any) => s.week))) {
      const matches = sets.filter((s: any) => s.week === week);
      const featured = matches.filter((s: any) => s.headliner);
      assert.equal(featured.length, 1);
      assert.equal(featured[0].scheduled_at, matches.at(-1).scheduled_at);
    }
    const pick = sets.find((s: any) => s.week === 1 && !s.headliner);
    const special = { setId: pick.id, title: '  Winter Classic  ', holiday: true };
    assert.equal((await l.call('PATCH', '/admin' + url, 'visitor', special)).b.error, 'admin_only');
    await l.refuse('PATCH',url,{...special, title:'x'.repeat(81)},'bad_headliner');
    await l.refuse('PATCH',url,{...special, setId:sets.find((s:any) => s.week === 2).id},'bad_headliner');
    await l.edit('PATCH',url,special);
    await l.restart();
    const featured = await first();
    assert.equal(featured.length,1);
    assert.equal(featured[0].id,pick.id);
    assert.deepEqual(featured[0].headliner,{title:'Winter Classic',holiday:true,automatic:false,primetime:false});
    assert.equal((await l.lastChange()).action,'week.headliner');
    const other = sets.find((s:any) => s.week === 1 && ![pick.home_team_id,pick.away_team_id].includes(s.home_team_id));
    assert.ok(!(await schedule('?week=1&team=' + other.home_team_id)).some((s:any) => s.headliner));
    await l.db.pool.query("update sets set status='void' where id=$1",[pick.id]);
    assert.equal((await first())[0].headliner.automatic,true);
    await l.edit('PATCH',url,{setId:null, title:'', holiday:false});
    assert.deepEqual((await first())[0].headliner,{title:'',holiday:false,automatic:true,primetime:false});
    await l.db.pool.query("update sets set status='postponed' where week_id=(select week_id from sets where id=$1)",[pick.id]);
    assert.equal((await first()).length,0);
  } finally { await l.close(); }
});

test('holidays land on the right dates', () => {
  const on = (from: string, to: string) => Object.fromEntries(holidaysBetween(from, to).map(h => [h.name, h.date]));
  const y = on('2026-01-01', '2026-12-31');
  assert.equal(y['Thanksgiving'], '2026-11-26'); assert.equal(y['Memorial Day'], '2026-05-25'); assert.equal(y['Labor Day'], '2026-09-07');
  assert.equal(y['Easter'], '2026-04-05'); assert.equal(y['Martin Luther King Jr. Day'], '2026-01-19');
  assert.deepEqual(on('2027-03-20', '2027-03-31'), { Easter: '2027-03-28' });
  assert.deepEqual(on('2026-12-31', '2027-01-01'), { 'New Year’s Eve': '2026-12-31', 'New Year’s Day': '2027-01-01' });
});

test('a holiday special gets a time of its own, on every page, and can be put back', async () => {
  const l = await league();
  try {
    const path = `/seasons/${l.season.id}`, sets = async () => l.ok('GET', `/v1${path}/schedule`, null), find = async (id: string) => (await sets()).find((s: any) => s.id === id);
    const thanks = (await l.view()).holidays.find((h: any) => h.name === 'Thanksgiving');
    assert.equal(thanks.date, '2026-11-26'); assert.ok(thanks.at);
    const url = `${path}/weeks/${thanks.week}/headliner`, week = (await sets()).filter((s: any) => s.week === thanks.week), [a, b] = week, usual = a.scheduled_at;
    const bill = { setId: a.id, title: 'Thanksgiving Special', holiday: true, primetimeAt: thanks.at };
    // The suggested time is an hour or more from everything else.
    assert.ok(week.every((s: any) => s.id === a.id || Math.abs(Date.parse(s.scheduled_at) - Date.parse(thanks.at)) >= 3_600_000));
    await l.refuse('PATCH', url, { ...bill, primetimeAt: new Date(Date.parse(b.scheduled_at) + 1_800_000).toISOString() }, 'slot_not_clear');
    await l.refuse('PATCH', url, { ...bill, primetimeAt: '2026-12-25T20:00:00Z' }, 'special_same_week');
    await l.refuse('PATCH', url, { ...bill, setId: null }, 'primetime_needs_match');
    await l.refuse('PATCH', url, { ...bill, primetimeAt: 'soon' }, 'bad_time');
    assert.equal((await find(a.id)).scheduled_at, usual);

    await l.edit('PATCH', url, bill);
    const moved = await find(a.id);
    assert.equal(Date.parse(moved.scheduled_at), Date.parse(thanks.at));
    assert.deepEqual(moved.headliner, { title: 'Thanksgiving Special', holiday: true, automatic: false, primetime: true });
    assert.deepEqual((await l.ok('GET', `/v1/sets/${a.id}`, null)).headliner, moved.headliner);
    // An older website doesn't send a time: the slot stays.
    await l.edit('PATCH', url, { setId: a.id, title: 'Turkey Bowl', holiday: true });
    assert.equal((await find(a.id)).headliner.primetime, true);
    // Another match takes the slot and the first goes back.
    await l.edit('PATCH', url, { ...bill, setId: b.id });
    assert.equal((await find(a.id)).scheduled_at, usual); assert.equal((await find(b.id)).headliner.primetime, true);
    await l.edit('PATCH', url, { ...bill, setId: b.id, primetimeAt: null });
    assert.equal((await find(b.id)).scheduled_at, b.scheduled_at); assert.equal((await find(b.id)).headliner.primetime, false);
    // Undoing the move in History ends primetime too.
    await l.edit('PATCH', url, bill);
    const move = (await l.edit('GET', `${path}/changes`)).find((c: any) => c.action === 'set.edit');
    await l.edit('POST', `/changes/${move.id}/undo`);
    assert.equal((await find(a.id)).scheduled_at, usual); assert.equal((await find(a.id)).headliner.primetime, false);
    // New match times leave it where it is.
    await l.edit('PATCH', url, bill);
    await l.db.pool.query("update seasons set phase='regular' where id=$1", [l.season.id]);
    await l.db.pool.query("update sets set status='void' where id=(select s.id from sets s join season_weeks w on w.id=s.week_id where w.season_id=$1 and w.week_number=1 limit 1)", [l.season.id]);
    await l.db.pool.query("update sets set status='complete' where id=(select s.id from sets s join season_weeks w on w.id=s.week_id where w.season_id=$1 and w.week_number=1 and s.status='scheduled' limit 1)", [l.season.id]);
    await l.edit('PATCH', `${path}/calendar`, { slotTimesEt: ['18:00', '18:30', '19:00'] });
    assert.equal(Date.parse((await find(a.id)).scheduled_at), Date.parse(thanks.at)); assert.notEqual((await find(b.id)).scheduled_at, b.scheduled_at);
    // On air, the stream and the live page name it.
    await l.db.pool.query("update sets set status='void' where scheduled_at < $1 and status='scheduled'", [thanks.at]); // nobody plays the earlier ones here
    await l.tickAt(Date.parse(thanks.at) - 5 * 60_000);
    const live = await l.ok('GET', '/v1/live', null);
    assert.equal(live.set.id, a.id); assert.equal(live.set.special, 'Thanksgiving Special');
  } finally { await l.close(); }
});
