// YouTube lives: one per night however often the PC asks, moved and removed with the schedule, and never a word about videos the site doesn't know.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { titleOf } from '../src/services/youtube.js';
import { league, MINUTE } from './league.js';

const HOUR = 60 * MINUTE;

test('titles fit YouTube and say the season, week and matchup', () => {
  const s = { season_id: 'a', season: 'Season 2', game: 'Melee', week: 3, kind: 'regular', home: 'Lava <Lords>', away: 'Riptide' };
  assert.equal(titleOf([s]), 'Melee Season 2, week 3: Riptide at Lava Lords');
  assert.equal(titleOf([s, s]), 'Melee Season 2, week 3');
  assert.equal(titleOf([{ ...s, season: 'Smash Remix Season 1', game: 'Smash Remix', kind: 'playoff' }, { ...s, season_id: 'b' }]), 'Smash Remix Season 1, playoffs + Melee Season 2, week 3');
  assert.equal(titleOf([{ ...s, season: 'x'.repeat(200) }]).length, 100);
});

test('a match night gets one live, which follows the schedule', { timeout: 300_000 }, async () => {
  const L = await league(), { ok, call, edit, run, setNow } = L, pool = L.db.pool;
  const ask = async (done: object[] = [], more = {}) => (await ok('POST', '/runner/youtube', null, { connected: true, channel: 'Ryan', done, ...more }, run)).work;
  const made = (w: any, video: string) => ({ id: w.id, video, title: w.title, startsAt: w.startsAt });
  const lives = () => many(pool, `select * from youtube_lives order by created_at, starts_at`);
  try {
    const sets = await many(pool, `select * from sets where season_id = $1 order by scheduled_at limit 12`, [L.season.id]), t0: Date = sets[0].scheduled_at;
    const night = sets.filter(s => +s.scheduled_at - +t0 < 6 * HOUR), next = sets.find(s => !night.includes(s))!;
    assert.equal(night.length, 2);

    assert.equal((await call('POST', '/runner/youtube', null, {})).s, 401);
    assert.equal((await call('PUT', '/admin/youtube', 'kenji', { on: true, hoursBefore: 5 })).s, 403);
    for (const bad of [{ on: true, hoursBefore: 0 }, { on: true, hoursBefore: 337 }, { on: 1, hoursBefore: 5 }, {}]) assert.equal((await call('PUT', '/admin/youtube', 'boss', bad)).s, 400);
    await edit('PUT', '/youtube', { on: true, hoursBefore: 6 });

    setNow(new Date(+t0 - 7 * HOUR));
    assert.deepEqual(await ask(), [], 'too early');
    setNow(new Date(+t0 - 5 * HOUR));
    assert.deepEqual(await ask([], { connected: false }), [], 'not signed in');
    assert.deepEqual(await ask([], { problem: 'signed out' }), []);
    const [w, ...more] = await ask();
    assert.deepEqual([more.length, w.do, w.startsAt, w.title], [0, 'create', t0.toISOString(), 'Melee S1, week 1']);
    assert.deepEqual(await ask(), [], 'already being made');

    // It fails, says so to admins, and is tried again later.
    await ask([{ id: w.id, error: 'YouTube’s daily limit is used up' }]);
    let view = (await edit('GET', '/runners/connection')).youtube;
    assert.deepEqual([view.nights[0].error, view.nights[0].video, view.pcs], ['YouTube’s daily limit is used up', null, []]); // a runner without a priority isn't a match PC
    setNow(new Date(+t0 - 5 * HOUR + 11 * MINUTE));
    const again = await ask();
    assert.deepEqual([again.length, again[0].id], [1, w.id]);
    assert.deepEqual(await ask([made(again[0], 'aaaaaaaaaaa')]), []);
    view = (await edit('GET', '/runners/connection')).youtube;
    assert.deepEqual([view.nights[0].video, view.nights[0].error], ['aaaaaaaaaaa', null]);
    assert.equal((await ok('GET', '/v1/live', null)).video, null, 'not on the site before the show');

    // Moved an hour later: the same live, changed. Then to another day.
    for (const hours of [1, 48]) {
      await pool.query(`update sets set scheduled_at = scheduled_at + make_interval(hours => $2) where id = any($1)`, [night.map(s => s.id), hours]);
      const [u] = await ask();
      assert.deepEqual([u.do, u.id, u.video], ['update', w.id, 'aaaaaaaaaaa']);
      assert.deepEqual(await ask([made(u, 'aaaaaaaaaaa')]), []);
    }
    await pool.query(`update sets set scheduled_at = scheduled_at - interval '49 hours' where id = any($1)`, [night.map(s => s.id)]);
    await ask([made((await ask())[0], 'aaaaaaaaaaa')]);

    // The show takes that live. After a restart it gets the same one, and a new one only once YouTube has ended it.
    setNow(new Date(+t0 - 5 * MINUTE));
    const show = (b = {}) => ok('POST', '/runner/youtube/show', null, { kind: 'night', ...b }, run);
    let on = await show();
    assert.deepEqual([on.live.id, on.live.video], [w.id, 'aaaaaaaaaaa']);
    await ask([{ id: w.id, state: 'live' }]);
    assert.equal((await show()).live.id, w.id);
    await ok('POST', '/runner/video', null, { videoId: null }, run); // stopped at once
    assert.deepEqual(await ask(), [], 'another PC may carry on');
    assert.equal((await show()).live.state, 'live');
    await edit('PUT', '/video', { link: 'https://youtu.be/hhhhhhhhhhh', delay: 5 });
    assert.equal((await show()).live, null, 'a pasted link stays');
    await edit('PUT', '/video', { link: null, delay: 0 });
    on = await show({ over: w.id });
    assert.notEqual(on.live.id, w.id);
    assert.deepEqual((await show()).busy, true);
    await ask([{ ...made(on.live, 'bbbbbbbbbbb'), state: 'live' }]);
    await ok('POST', '/runner/video', null, { videoId: null }, run);
    setNow(new Date(+t0 - 1 * MINUTE));
    const [end] = await ask();
    assert.deepEqual([end.do, end.video], ['end', 'bbbbbbbbbbb']);
    await ask([{ id: end.id, state: 'ended' }]);

    // A cancelled night takes its own live away.
    setNow(new Date(+next.scheduled_at - 2 * HOUR));
    const [n] = await ask();
    assert.equal(n.do, 'create');
    await ask([made(n, 'ccccccccccc')]);
    await pool.query(`update sets set status = 'void' where scheduled_at < $1`, [new Date(+next.scheduled_at + 6 * HOUR)]);
    const [gone, ...others] = await ask();
    assert.deepEqual([others.length, gone.do, gone.video], [0, 'remove', 'ccccccccccc']);
    await ask([{ id: gone.id, state: 'removed' }]);
    assert.deepEqual((await lives()).map(l => l.state), ['ended', 'ended', 'removed']);
  } finally { await L.close(); }
});

test('a streamed test season gets a live of its own', { timeout: 300_000 }, async () => {
  const L = await league(), { ok, call, run } = L, pool = L.db.pool;
  const show = () => call('POST', '/runner/youtube/show', null, { kind: 'test', season: L.season.id }, run);
  try {
    assert.equal((await show()).b.error, 'no_show', 'not a test season');
    await pool.query('update seasons set test_now = $1 where id = $2', [L.at(), L.season.id]);
    assert.deepEqual((await ok('POST', '/runner/youtube', null, { connected: true }, run)).work, [], 'never by itself');
    const { live } = (await show()).b;
    assert.deepEqual([live.kind, live.title, live.startsAt], ['test', 'Test: Melee S1, week 1', L.at().toISOString()]);
    await ok('POST', '/runner/youtube', null, { connected: true, done: [{ id: live.id, video: 'ttttttttttt', title: live.title, startsAt: live.startsAt, state: 'live' }] }, run);
    assert.equal((await show()).b.live.video, 'ttttttttttt', 'the same after a restart');
    await ok('POST', `/admin/seasons/${L.season.id}/delete`, 'boss', { name: 'S1' });
    assert.equal((await one(pool, 'select season_id from youtube_lives')).season_id, null);
  } finally { await L.close(); }
});
