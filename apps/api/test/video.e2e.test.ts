// The unlisted video (B.26): everyone may know there is one and how late it is, but only people in a league get its ID.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { one } from '../src/db.js';
import { league } from './league.js';

test('only league members get the video', { timeout: 120_000 }, async () => {
  const L = await league();
  const { ok, call, db, run } = L;
  const ID = 'abc-DEF_123';
  const watch = (who: string | null) => call('GET', '/v1/live/video', who);
  try {
    const duo = await ok('POST', '/v1/leagues', 'boss', { seasonId: L.season.id, name: 'Duo', visibility: 'public', maxTeams: 2, teamName: 'One' });
    assert.equal((await ok('GET', '/v1/live', null)).video, null);
    assert.equal((await ok('GET', '/v1/live/video', 'boss')).id, null);

    assert.equal((await call('POST', '/runner/video', null, { videoId: ID, delay: 20 })).s, 401);
    for (const bad of [{ videoId: 'short', delay: 5 }, { videoId: `${ID}"><`, delay: 5 }, { videoId: ID, delay: -1 }, { videoId: ID, delay: 1.5 }, { videoId: ID, delay: 999 }])
      assert.equal((await call('POST', '/runner/video', null, bad, run)).s, 400, JSON.stringify(bad));
    await ok('POST', '/runner/video', null, { videoId: ID, delay: 20 }, run);

    const open = await call('GET', '/v1/live', null);
    assert.equal(open.b.video.delay, 20);
    assert.ok(!JSON.stringify(open.b).includes(ID), 'the open page must not give the video away');
    assert.equal((await watch(null)).s, 401);
    const stranger = await watch('kenji');
    assert.deepEqual([stranger.s, stranger.b.error], [403, 'not_in_a_league']);
    assert.equal((await watch('boss')).b.id, ID); // an admin
    await ok('POST', `/v1/leagues/${duo.id}/join`, 'kenji', { teamName: 'Two' });
    assert.equal((await watch('kenji')).b.id, ID);

    // It is kept through a restart, and a video nobody ended does not stay for ever.
    assert.equal((await one(db.pool, `select value from site_settings where key = 'video'`)).value.id, ID);
    const { at } = (await one(db.pool, `select value from site_settings where key = 'video'`)).value;
    await L.tickAt(Date.parse(at) + 13 * 60 * 60_000);
    assert.equal((await ok('GET', '/v1/live', null)).video, null);
    assert.equal((await watch('kenji')).b.id, null);

    await ok('POST', '/runner/video', null, { videoId: ID, delay: 0 }, run);
    assert.equal((await ok('GET', '/v1/live', null)).video.delay, 0);
    await ok('POST', '/runner/video', null, { videoId: null }, run);
    assert.equal((await ok('GET', '/v1/live', null)).video, null);
  } finally {
    await L.close();
  }
});
