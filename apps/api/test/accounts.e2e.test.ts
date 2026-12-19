// B.7 accounts: Clerk session tokens, email verification, profiles, private leagues and the admin role.
// Tokens are signed with a throwaway key, so Clerk's own verification runs without a Clerk account. Only the profile lookup is faked.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { clerkAuth, type Profile } from '../src/auth.js';
import { many, one } from '../src/db.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

const SITE = 'https://smash.test';
const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const keys = pair(), otherKeys = pair();
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(sub: string, claims: object = {}, key = keys.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const text = `${b64({ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' })}.${b64({ sub, azp: SITE, iss: 'https://clerk.smash.test', sid: 'sess_1', iat: now, nbf: now - 10, exp: now + 60, ...claims })}`;
  return `${text}.${createSign('RSA-SHA256').update(text).sign(key).toString('base64url')}`;
}

test('accounts sign in with Clerk', { timeout: 60_000 }, async () => {
  const db = await freshDb();
  const profiles: Record<string, Profile> = {};
  let lookups = 0;
  const person = (id: string, emailVerified = true) => { profiles[id] = { emailVerified, phoneVerified: false, displayName: id, avatarUrl: 'https://img.clerk.com/x' }; return id; };
  const auth = { ...clerkAuth({ secretKey: 'sk_test_unused', jwtKey: keys.publicKey, authorizedParties: [SITE] }), profile: async (s: string) => { lookups++; return profiles[s]!; } };
  const app = buildApp({ pool: db.pool, now: () => new Date('2026-11-10T12:00:00Z'), auth, adminToken: 'adm' });
  const call = async (method: string, url: string, bearer: string | null, payload?: any, headers: Record<string, string> = {}): Promise<{ s: number; b: any }> => {
    const r = await app.inject({ method: method as any, url, headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...headers }, payload });
    return { s: r.statusCode, b: JSON.parse(r.body) };
  };
  try {
    const ann = person('user_ann'), bob = person('user_bob'), cat = person('user_cat', false);

    // Signed out, forged, expired, for another site, from no site, garbage, or the test-only header.
    assert.deepEqual([(await call('GET', '/v1/me', null)).s, (await call('GET', '/v1/me', null)).b.error], [401, 'sign_in_required']);
    const past = Math.floor(Date.now() / 1000) - 60;
    const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${token(ann).split('.')[1]}.`;
    for (const bad of [token(ann, {}, otherKeys.privateKey), token(ann, { exp: past }), token(ann, { azp: 'https://evil.test' }), token(ann, { azp: undefined }), unsigned, 'garbage']) {
      const r = await call('GET', '/v1/me', bad);
      assert.deepEqual([r.s, r.b.error], [401, 'session_expired']);
    }
    assert.equal((await call('GET', '/v1/me', null, undefined, { 'x-user-handle': 'ann' })).s, 501);
    assert.equal((await one(db.pool, 'select count(*)::int n from users')).n, 0, 'refused visitors leave no account behind');

    // The first visit creates one account, even when two pages load at once. Clerk is asked only then.
    const first = await Promise.all([call('GET', '/v1/me', token(ann)), call('GET', '/v1/me', token(ann))]);
    assert.deepEqual(first.map(r => r.s), [200, 200]);
    assert.equal(first[0]!.b.id, first[1]!.b.id);
    assert.match(first[0]!.b.handle, /^player_[0-9a-f]{8}$/);
    assert.deepEqual([first[0]!.b.displayName, first[0]!.b.isAdmin], ['user_ann', false]);
    const asked = lookups;
    await call('GET', '/v1/me', token(ann));
    assert.equal(lookups, asked);

    // No verified email, no access, until it is verified.
    assert.deepEqual([(await call('GET', '/v1/me', token(cat))).s, (await call('GET', '/v1/me', token(cat))).b.error], [403, 'email_not_verified']);
    assert.equal((await call('GET', '/v1/leagues', token(cat))).s, 200, 'public pages still work');
    profiles[cat]!.emailVerified = true;
    assert.equal((await call('GET', '/v1/me', token(cat))).s, 200);

    // Profiles.
    const edit = (who: string, change: object) => call('PATCH', '/v1/me', token(who), change);
    assert.equal((await edit(ann, { handle: 'Ann_1', displayName: ' Ann ' })).s, 200);
    const me = (await call('GET', '/v1/me', token(ann))).b;
    assert.deepEqual([me.handle, me.displayName, me.avatarUrl], ['Ann_1', 'Ann', 'https://img.clerk.com/x']);
    for (const [change, error] of [[{ handle: 'ab' }, 'bad_handle'], [{ handle: 'has space' }, 'bad_handle'], [{ handle: 7 }, 'bad_handle'], [{ displayName: '  ' }, 'bad_display_name'],
      [{ displayName: 'x'.repeat(41) }, 'bad_display_name'], [{ avatarUrl: 'javascript:alert(1)' }, 'bad_avatar']] as const) assert.equal((await edit(ann, change)).b.error, error);
    assert.equal((await edit(bob, { handle: 'ANN_1' })).b.error, 'handle_taken');
    await edit(ann, { isAdmin: true, is_admin: true, email_verified: false });
    assert.equal((await call('GET', '/v1/me', token(ann))).b.isAdmin, false, 'nobody can promote themselves');

    // Admins: made with the token, then signed in. Nobody else gets in.
    const admin = { 'x-admin-token': 'adm' };
    const create = (bearer: string | null, number: number, headers = {}) => call('POST', '/admin/seasons', bearer, { gameId: 'melee', number, name: `S${number}`, startsOn: '2026-11-18' }, headers);
    for (const r of [await create(null, 1), await create(token(ann), 1), await create(null, 1, { 'x-admin-token': 'wrong' })]) assert.deepEqual([r.s, r.b.error], [403, 'admin_only']);
    assert.equal((await call('POST', '/admin/users/Ann_1/admin', token(ann))).s, 403);
    assert.equal((await call('POST', '/admin/users/nobody/admin', null, {}, admin)).s, 404);
    assert.deepEqual((await call('POST', '/admin/users/ann_1/admin', null, {}, admin)).b, { handle: 'Ann_1', is_admin: true });
    const season = await create(token(ann), 1);
    assert.equal(season.s, 200);
    assert.equal((await create(token(bob), 2)).s, 403);
    assert.equal((await call('POST', '/admin/users/cat/admin', token(ann))).b.error, 'admin_token_required');
    assert.equal((await create(token(ann, { exp: past }), 2)).s, 401, 'an expired admin session is refused');

    // Private leagues open for members only.
    await call('POST', `/admin/seasons/${season.b.id}/setup`, token(ann), { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } });
    const league = (await call('POST', '/v1/leagues', token(bob), { seasonId: season.b.id, name: 'Secret', visibility: 'private', maxTeams: 4, teamName: 'Bobs' })).b;
    assert.equal((await call('GET', `/v1/leagues/${league.id}`, token(bob))).s, 200);
    for (const t of [null, token(cat), token(ann)]) assert.equal((await call('GET', `/v1/leagues/${league.id}`, t)).s, 403);

    // The role can be taken away, and suspended accounts are shut out.
    await call('POST', '/admin/users/Ann_1/admin', null, { isAdmin: false }, admin);
    assert.equal((await create(token(ann), 3)).s, 403);
    await db.pool.query(`update users set status = 'suspended' where auth_subject = $1`, [bob]);
    assert.equal((await call('GET', '/v1/me', token(bob))).b.error, 'account_suspended');
    assert.equal((await many(db.pool, 'select 1 from users')).length, 3);
  } finally {
    await app.close();
    await db.drop();
  }
});
