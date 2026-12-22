import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { league } from './league.js';
import { many, one } from '../src/db.js';

const VIDEO = 'abcdefghijk';

test('admins run a match PC from the website', async () => {
  const l = await league();
  try {
    const pair = async (name: string) => {
      const { id, token } = await l.edit('POST', '/runners/connection', { name }), headers = { authorization: `Bearer ${token}`, 'x-match-session': randomUUID() };
      return { id, headers, ask: (body: object = { state: { on: false } }) => l.ok('POST', '/runner/orders', null, body, headers) };
    };
    const a = await pair('Main PC'), later = (ms: number) => l.setNow(new Date(+l.at() + ms));
    const give = (body: object) => l.edit('POST', `/runners/${a.id}/orders`, body), pcs = async () => (await l.edit('GET', '/runners/connection')).computers;

    await l.refuse('POST', `/runners/${a.id}/orders`, { kind: 'stop' }, 'pc_not_listening');
    assert.deepEqual((await a.ask()).orders, []);
    assert.equal((await pcs())[0].listening, true);
    assert.equal((await l.call('POST', `/admin/runners/${a.id}/orders`, 'visitor', { kind: 'stop' })).s, 403);

    // Orders arrive once, oldest first, and the PC says what came of them.
    await give({ kind: 'league', screen: 'A', stream: true });
    await give({ kind: 'stop', now: true });
    const { orders } = await a.ask();
    assert.deepEqual(orders.map((o: any) => [o.kind, o.data]), [['league', { screen: 'A', stream: true, record: false }], ['stop', { now: true }]]);
    assert.deepEqual((await a.ask({ state: {}, done: [{ id: orders[0].id }, { id: orders[1].id, error: 'Nothing is on' }] })).orders, []);
    assert.deepEqual((await pcs())[0].orders.map((o: any) => [o.kind, o.status, o.error, o.by]), [['stop', 'failed', 'Nothing is on', 'boss'], ['league', 'done', null, 'boss']]);

    // An old click never reaches the PC.
    await give({ kind: 'league', screen: 'A' });
    later(121_000);
    assert.deepEqual((await a.ask()).orders, []);
    assert.equal((await pcs())[0].orders[0].status, 'expired');

    for (const bad of [{ kind: 'format' }, { kind: 'constructor' }, { kind: 'league' }, { kind: 'league', screen: 'hidden', stream: true }, { kind: 'league', screen: 'offscreen' }, { kind: 'settings' }, { kind: 'settings', musicVolume: 2 }, { kind: 'settings', loudness: { chess: 1 } }])
      await l.refuse('POST', `/runners/${a.id}/orders`, bad, 'bad_order');
    await l.refuse('POST', `/runners/${a.id}/orders`, { kind: 'settings', video: 'https://example.com/watch?v=abcdefghijk' }, 'bad_video');

    // The stream key reaches the PC once and is saved nowhere.
    const key = 'abcd-efgh-ijkl-mnop';
    await give({ kind: 'settings', key, delay: 20, video: `https://www.youtube.com/live/${VIDEO}?feature=share` });
    const kept = JSON.stringify([await many(l.db.pool, 'select * from pc_orders'), await many(l.db.pool, 'select * from audit_log'), await l.edit('GET', '/runners/connection')]);
    assert.ok(!kept.includes(key));
    assert.deepEqual((await a.ask()).orders[0].data, { key, delay: 20, video: VIDEO });
    await give({ kind: 'settings', key });
    await l.restart();
    assert.deepEqual((await a.ask()).orders[0].data, { keyLost: true });

    // The live page's video can be fixed and cleared without the PC.
    await l.edit('PUT', '/video', { link: `https://youtu.be/${VIDEO}`, delay: 12 });
    assert.deepEqual((await l.edit('GET', '/runners/connection')).video, { id: VIDEO, delay: 12 });
    await l.edit('PUT', '/video', { link: null });
    assert.equal((await l.edit('GET', '/runners/connection')).video, null);
  } finally { await l.close(); }
});

test('a stuck match goes back in the queue and a PC can be renamed and disconnected', async () => {
  const l = await league();
  try {
    const first = await one(l.db.pool, 'select id from sets order by scheduled_at limit 1');
    await l.refuse('POST', `/sets/${first.id}/retry`, {}, 'not_waiting_to_play');
    await l.lockAt(first.id);
    const { id, token } = await l.edit('POST', '/runners/connection', { name: 'Main PC' }), session = randomUUID(), headers = { authorization: `Bearer ${token}`, 'x-match-session': session };
    const post = (path: string, body: object = {}) => l.ok('POST', `/runner/${path}`, null, body, headers);
    await post('lease', { session });
    const job = await post('jobs/claim');
    assert.equal(job.set.id, first.id);
    await l.refuse('POST', `/sets/${first.id}/retry`, {}, 'pc_still_playing');
    await l.edit('POST', `/sets/${first.id}/retry`, { takeBack: true });
    assert.deepEqual(await one(l.db.pool, 'select status, runner_id from runner_jobs where id = $1', [job.job.id]), { status: 'queued', runner_id: null });
    assert.equal((await post('jobs/claim')).job.id, job.job.id);

    await l.edit('PATCH', `/runners/${id}`, { name: 'Living room' });
    await l.edit('DELETE', `/runners/${id}`);
    assert.equal((await l.call('POST', '/runner/lease', null, { session }, headers)).s, 401);
    assert.equal((await one(l.db.pool, 'select status from runner_jobs where id = $1', [job.job.id])).status, 'queued');
    assert.deepEqual((await l.edit('GET', '/runners/connection')).computers, []);
    await l.edit('POST', '/runners/connection', { name: 'Living room' }); // its name is free again
  } finally { await l.close(); }
});

test('nicknames can be as long as the form allows', async () => {
  const l = await league();
  try {
    const f = (await l.view()).fighters[0];
    await l.edit('PATCH', `/fighters/${f.id}`, { nickname: 'x'.repeat(40) });
    await l.refuse('PATCH', `/fighters/${f.id}`, { nickname: 'x'.repeat(41) }, 'bad_nickname');
  } finally { await l.close(); }
});
