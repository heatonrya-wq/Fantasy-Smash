// Limits on what one visitor can ask of the API, and who may vote.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { PER_MINUTE, webKey } from '../src/limits.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('one visitor cannot use up the server', { timeout: 120_000 }, async () => {
  const db = await freshDb(), key = webKey('secret');
  const app = buildApp({ pool: db.pool, devAuth: true, adminToken: 'adm', webKey: key });
  const ask = (headers: Record<string, string>, method = 'GET', url = '/v1/games', payload?: any) => app.inject({ method: method as any, url, headers, payload });
  const times = async (n: number, work: () => Promise<{ statusCode: number }>) => { const all = []; for (let i = 0; i < n; i++) all.push((await work()).statusCode); return all.filter(s => s === 429).length; };
  const from = (ip: string) => ({ 'cf-connecting-ip': ip });
  try {
    assert.equal(await times(PER_MINUTE.all, () => ask(from('203.0.113.1'))), 0);
    const refused = await ask(from('203.0.113.1'));
    assert.deepEqual([refused.statusCode, refused.json().error], [429, 'too_many_requests']);
    assert.equal((await ask(from('203.0.113.2'))).statusCode, 200, 'others are not affected');
    assert.equal((await ask(from('203.0.113.1'), 'GET', '/health')).statusCode, 200, 'health checks are never refused');
    assert.equal((await ask({ ...from('203.0.113.1'), 'x-web-key': 'wrong', 'x-visitor': '203.0.113.9' })).statusCode, 429, 'only the website can name a visitor');

    // All of the website's requests come from one address, and each visitor has their own limit.
    const site = (visitor: string) => ({ ...from('198.51.100.1'), 'x-web-key': key, 'x-visitor': visitor });
    assert.equal(await times(PER_MINUTE.all + 5, () => ask(site('203.0.113.3'))), 5);
    assert.equal((await ask(site('203.0.113.4'))).statusCode, 200);
    assert.equal((await ask(from('198.51.100.1'))).statusCode, 200);

    // Addresses in one home's IPv6 range count together. Programs on this computer have no limit.
    assert.equal(await times(PER_MINUTE.joins, () => ask(from('2001:db8:1:2::5'), 'POST', '/v1/leagues/join-by-code', { inviteCode: 'x' })), 0);
    assert.equal((await ask(from('2001:0db8:1:2:9:9:9:9'), 'POST', '/v1/leagues/join-by-code', { inviteCode: 'y' })).statusCode, 429);
    assert.notEqual((await ask(from('2001:db8:1:3::5'), 'POST', '/v1/leagues/join-by-code', { inviteCode: 'y' })).statusCode, 429);
    assert.equal(await times(PER_MINUTE.all + 5, () => ask({})), 0);

    // Large uploads are refused, and a recording's token is checked before it is read.
    const big = { body: 'x'.repeat(100_000) };
    const tooBig = await ask({ 'x-user-handle': 'ann' }, 'PATCH', '/v1/me', big);
    assert.deepEqual([tooBig.statusCode, tooBig.json().error], [413, 'too_large']);
    assert.notEqual((await ask({ 'x-admin-token': 'adm' }, 'POST', '/admin/tick', big)).statusCode, 413);
    const replay = (token: string, bytes: number) => ask({ authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' }, 'POST', '/runner/jobs/00000000-0000-0000-0000-000000000000/games/1/replay', Buffer.alloc(bytes));
    assert.equal((await replay('nobody', 21 * 1024 * 1024)).statusCode, 401);
    const { token } = (await ask({ 'x-admin-token': 'adm' }, 'POST', '/admin/runners/connection')).json();
    assert.equal((await replay(token, 5 * 1024 * 1024)).statusCode, 404, 'a real recording gets through to the job lookup');
    assert.equal((await replay(token, 21 * 1024 * 1024)).statusCode, 413);
    assert.equal((await app.inject({ method: 'PATCH', url: '/v1/me', headers: { 'content-type': 'application/json' }, payload: '{bad' })).statusCode, 400);

    // Live streams.
    const address = await app.listen({ port: 0, host: '127.0.0.1' }), stop = new AbortController();
    const watch = (ip: string) => fetch(`${address}/v1/live/stream`, { headers: from(ip), signal: stop.signal }).then(r => r.status);
    const open = await Promise.all(Array.from({ length: 20 }, () => watch('203.0.113.20')));
    assert.deepEqual([open.every(s => s === 200), await watch('203.0.113.20'), await watch('203.0.113.21')], [true, 429, 200]);
    stop.abort();
  } finally {
    await app.close();
    await db.drop();
  }
});

test('an owner with a verified email can vote without a phone number', { timeout: 60_000 }, async () => {
  const db = await freshDb();
  const app = buildApp({ pool: db.pool, devAuth: true, adminToken: 'adm', now: () => new Date('2026-11-10T12:00:00Z') });
  const call = async (method: string, url: string, headers: Record<string, string>, payload: any = {}) => (await app.inject({ method: method as any, url, headers, payload })).json();
  try {
    const admin = { 'x-admin-token': 'adm' }, ann = { 'x-user-handle': 'ann' };
    const season = await call('POST', '/admin/seasons', admin, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' });
    await call('POST', `/admin/seasons/${season.id}/setup`, admin, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } });
    const league = await call('POST', '/v1/leagues', ann, { seasonId: season.id, name: 'L', visibility: 'public', maxTeams: 2, teamName: 'A' });
    const team = await one(db.pool, 'select id from fantasy_teams where league_id = $1', [league.id]);
    const fighter = await one(db.pool, 'select id from fighters where season_id = $1 limit 1', [season.id]);
    await db.pool.query(`insert into roster_entries (league_id, fantasy_team_id, fighter_id, acquired_via, acquired_at) values ($1,$2,$3,'draft',now())`, [league.id, team.id, fighter.id]);
    const shares = () => many(db.pool, 'select shares from user_team_shares');
    await db.pool.query('update users set phone_verified = false');
    assert.deepEqual(await shares(), [{ shares: 1 }]);
    await db.pool.query('update users set email_verified = false');
    assert.deepEqual(await shares(), []);
  } finally {
    await app.close();
    await db.drop();
  }
});
