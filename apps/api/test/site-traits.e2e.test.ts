// Getting Old and Contagious through the weeks of a manager season (docs/negative-traits.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { CONTAGIOUS, GETTING_OLD, SPIRITS, traitName } from '../src/domain/spirits.js';
import points from '../src/domain/traitPoints.json' with { type: 'json' };
import { lockSettings } from '../src/services/matches.js';
import { answerTrade, offerTrade } from '../src/services/managerTrades.js';
import { lockWeek, secretsOf } from '../src/services/managerWeek.js';
import { saveWeek, weekView } from '../src/services/managerView.js';
import { fighter, setDetail } from '../src/services/queries.js';
import { jobSettings } from '../src/services/runner.js';
import { league } from './league.js';

test('a fighter grows old and stays so, also after a trade, and a teammate catches a trait for a week', { timeout: 300_000 }, async () => {
  points.off.length = 0;
  const L = await league(), pool = L.db.pool;
  try {
    const { id } = await L.edit('POST', '/seasons/new', { mode: 'manager', name: 'S', gameId: 'ultimate', owners: 3, squads: 2, teamSize: 2, regularWeeks: 6, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), join = async (who: string) => (await L.join(l.id, who, { teamName: who, inviteCode: l.invite_code })).id as string, ann = await join('ann'), bob = await join('bob');
    for (const [who, t] of [['ann', ann], ['bob', bob]] as const) await L.ok('PUT', `/v1/fantasy-teams/${t}/auto-pick`, who, { on: true });
    await L.ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const now = (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date, view = (o: string, week: number | null = null) => weekView(pool, o, week, now) as Promise<any>;
    const main = [...SPIRITS.values()].find(s => s.offered && s.role === 'primary' && !s.effect)!.id, GLASS = 10101;
    // What traits cost isn't tested here.
    await pool.query(`update seasons set config = jsonb_set(jsonb_set(config #- '{traitPoints,on}', '{traitPoints,startPoints}', '0'), array['traitPoints', 'prices', $2], '0') where id = $1`, [id, String(main)]);
    const w = await view(ann), [a, b, c, d] = w.yours.fighters.map((f: any) => f.id), [A, B] = w.you.teams;
    await saveWeek(pool, ann, { week: 1, version: 0, teams: [{ team: A, fighters: [a, b] }, { team: B, fighters: [c, d] }], traits: [{ fighter: a, main, extras: [GETTING_OLD, CONTAGIOUS, GLASS] }, { fighter: b, main, extras: [] }] }, now);
    assert.equal((await one(pool, 'select count(*)::int n from fighter_ages')).n, 0, 'until the week locks it can still be taken back');
    await tx(pool, x => lockWeek(x, l.id, 1, now));

    // What was caught shows to its owner, is played, and stays out of next week's plan.
    const after = await view(ann);
    assert.deepEqual(after.caught, { week: 1, traits: [{ fighter: b, trait: GLASS, name: traitName(GLASS), from: a }] });
    assert.deepEqual(after.plan.traits.find((p: any) => p.fighter === b).extras, []);
    const matchOf = async (fighterTeam: string, week: number) => (await one(pool, `select s.id from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = $2 and $3 in (s.home_team_id, s.away_team_id) order by s.scheduled_at limit 1`, [id, week, fighterTeam])).id as string;
    const portsOf = async (set: string) => Object.fromEntries(Object.values<any>((await jobSettings(pool, set)).ports).map(p => [p.fighterId, p]));
    assert.equal((await view(bob)).owners.find((o: any) => o.owner === ann).owns.fighters.find((f: any) => f.id === a).age, 6, 'everyone sees it once the week has locked');
    assert.equal((await view(bob, 1)).owners.find((o: any) => o.owner === ann).owns.fighters.find((f: any) => f.id === a).age, 3);
    assert.ok(!(await secretsOf(pool, ann, now)).spirits.includes(GETTING_OLD), 'so an AI owner may name it');
    const first = await matchOf(A, 1);
    await tx(pool, x => lockSettings(x, first, now));
    const ports = await portsOf(first);
    assert.deepEqual([ports[a].startPercent, ports[a].spirit.supports, ports[b].startPercent, ports[b].spirit.supports], [3, [GLASS], undefined, [GLASS]]);
    assert.equal((await setDetail(pool, first)).settings.traits[b].caught, GLASS);
    assert.equal((await fighter(pool, a)).age, 3);

    // It can't be dropped: a plan without it gets it back, and a fighter without traits still ages. Bob gets it with the fighter.
    const two = await saveWeek(pool, ann, { week: 2, version: 0, traits: [{ fighter: a, main, extras: [] }] }, now) as any;
    assert.deepEqual([two.plan.traits.find((p: any) => p.fighter === a).extras, two.yours.fighters.find((f: any) => f.id === a).age], [[GETTING_OLD], 6]);
    const his = (await view(bob)).yours.fighters[0].id, t = await tx(pool, x => offerTrade(x, ann, { to: bob, gives: [a], gets: [his] }, now));
    await tx(pool, x => answerTrade(x, bob, t.id, 'accept', now));
    const bobs = await view(bob), team = bobs.you.teams[0], mate = bobs.yours.fighters.find((f: any) => f.id !== a).id;
    await saveWeek(pool, bob, { week: 2, version: bobs.plan.version, teams: [{ team, fighters: [a, mate] }, { team: bobs.you.teams[1], fighters: [] }], traits: [{ fighter: a, main: null }] }, now);
    await tx(pool, x => lockWeek(x, l.id, 2, now));
    const second = await matchOf(team, 2);
    await tx(pool, x => lockSettings(x, second, now));
    assert.equal((await portsOf(second))[a].startPercent, 6);
    assert.deepEqual((await many(pool, 'select fighter_id, from_week from fighter_ages')), [{ fighter_id: a, from_week: 1 }]);
  } finally { await L.close(); }
});
