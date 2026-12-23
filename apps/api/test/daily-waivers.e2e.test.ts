import test from 'node:test';
import assert from 'node:assert/strict';
import { league } from './league.js';
import { many, one } from '../src/db.js';
import { claimsDue, lineup, lockedFighters } from '../src/services/fantasy.js';
import { tick } from '../src/services/tick.js';

const HOUR = 3_600_000;

test('claims can run every day: who has played waits, and a new fighter takes the released one’s place', { timeout: 150000 }, async () => {
  const L = await league();
  const { ok, db: { pool }, season } = L;
  try {
    assert.equal((await claimsDue(pool, new Date('2027-01-08T14:59:00Z'), 10)).toISOString(), '2027-01-07T15:00:00.000Z', '9:59 AM in New York: yesterday’s');
    assert.equal((await claimsDue(pool, new Date('2027-07-08T14:00:00Z'), 10)).toISOString(), '2027-07-08T14:00:00.000Z', 'summer time');

    const { id } = await ok('POST', '/v1/leagues', 'boss', { seasonId: season.id, name: 'Daily', visibility: 'public', maxTeams: 4, teamName: 'Alpha' }), base = `/v1/leagues/${id}`;
    const owners = ['boss', 'beta', 'gamma', 'delta'];
    for (const o of owners.slice(1)) await ok('POST', `${base}/join`, o, { teamName: o });
    const mine = Object.fromEntries(await Promise.all(owners.map(async o => [o, (await ok('GET', `${base}/transactions`, o)).mine])));
    let draft = await ok('POST', `${base}/draft/start`, 'boss');
    while (draft.status === 'live') draft = await ok('POST', `${base}/draft/picks`, owners.find(o => mine[o] === draft.onTheClock.fantasy_team_id)!, {});
    await L.edit('PATCH', `/seasons/${season.id}/settings`, { 'fantasy.waivers': 'day', 'fantasy.waiverHour': 10, 'fantasy.vetoes': 1 });
    const board = await ok('GET', `${base}/transactions`, 'boss');
    assert.equal(board.claimHour, 10);
    assert.equal(board.vetoesNeeded, 1);

    // The morning after the week's first match night: some fighters have played and some haven't.
    const { at } = await one(pool, `select min(scheduled_at) at from sets where season_id = $1`, [season.id]);
    const morning = new Date(+at + 12 * HOUR);
    L.setNow(morning);
    const locked = await lockedFighters(pool, season.id, 1, morning), free = (await ok('GET', `${base}/free-agents`, 'boss')).map((f: any) => f.id as string);
    const roster = async (o: string) => (await many(pool, 'select fighter_id from roster_entries where fantasy_team_id = $1 and released_at is null', [mine[o]])).map(r => r.fighter_id as string);
    const lines: Record<string, { starters: string[]; bench: string[] }> = Object.fromEntries(await Promise.all(owners.map(async o => [o, await lineup(pool, mine[o]!, 1)]))), add = free.find((f: string) => !locked.has(f))!;
    const owner = owners.find(o => lines[o]!.starters.some((f: string) => !locked.has(f)) && lines[o]!.bench.length)!, drop = lines[owner]!.starters.find((f: string) => !locked.has(f))!;
    const other = owners.find(o => o !== owner && lines[o]!.starters.some((f: string) => locked.has(f)))!, played = lines[other]!.starters.find((f: string) => locked.has(f))!;
    await ok('POST', `${base}/waiver-claims`, owner, { add, drop });
    await ok('POST', `${base}/waiver-claims`, other, { add: free.find((f: string) => !locked.has(f) && f !== add), drop: played });

    const due = +await claimsDue(pool, morning, 10) + 24 * HOUR + 60_000;
    await pool.query(`update sets set scheduled_at = $2::timestamptz + interval '1 day' where season_id = $1 and scheduled_at > $3 and scheduled_at < $2::timestamptz + interval '1 day'`, [season.id, new Date(due), morning]);
    await tick(pool, new Date(+morning + 60_000));
    assert.ok((await roster(owner)).includes(drop), 'claims wait for their hour');
    await tick(pool, new Date(due));
    assert.ok((await roster(owner)).includes(add));
    assert.ok(!(await roster(owner)).includes(drop));
    const now = await lineup(pool, mine[owner]!, 1);
    assert.deepEqual([...now.starters].sort(), lines[owner]!.starters.map((f: string) => (f === drop ? add : f)).sort(), 'nobody moves up from the bench');
    assert.ok((await roster(other)).includes(played), 'a fighter who has played stays until the week ends');
    assert.equal((await one(pool, `select status from waiver_claims where drop_fighter_id = $1`, [played])).status, 'pending');
  } finally { await L.close(); }
});
