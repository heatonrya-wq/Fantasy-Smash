// A guided test season with three leagues, from the drafts to the champions. After every step, shares, vote results, locked settings,
// points, matchups and standings are worked out again here from the raw ballots, rosters and stat lines, and have to match.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { V1_WEIGHTS } from '../src/domain/scoring.js';
import { league } from './league.js';

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.02, `${what}: ${a} and ${b}`);
type Row = Record<string, any>;

async function start(weeks = 6, leagues: object[] = [{ name: 'Big', teams: 8, you: true }, { name: 'Small', teams: 4, you: true }, { name: 'Pair', teams: 2 }]) {
  const L = await league(), { id } = await L.edit('POST', '/seasons/guided', { name: 'Run', fromSeason: L.season.id, weeks, leagues });
  const T = `/seasons/${id}/test`, jump = (to: string, more = {}) => L.edit('POST', `${T}/jump`, { to, ...more });
  const steer = (b: object) => L.edit('POST', `${T}/steer`, b), guide = () => L.edit('GET', `${T}/guide`);
  const all = async (to: string) => { for (;;) if ((await jump(to)).done) return; };
  /** Steps until something is so, and checks everything after each step. */
  const until = async (is: (g: Row) => unknown, each?: () => Promise<void>) => { for (let i = 0; i < 2500; i++) { const g = await guide(); if (await is(g)) return g; await jump('next'); await each?.(); } throw new Error('never happened'); };
  return { L, id, T, jump, steer, guide, all, until };
}

const MATCH_VOTES = ['stage_protect', 'stage_ban', 'item_frequency']; // every choice does something, so these can't fail

/** The numbers of a guided season, worked out again without the app's own functions. */
function auditor(pool: any, season: string) {
  const open = new Map<string, Map<string, number>>(), counted = new Set<string>(), seen = { tie: 0, none: 0, yes: 0, no: 0, types: new Set<string>(), by: {} as Record<string, { pass: number; fail: number; tie: number }>, vetoed: 0, traded: 0, swaps: 0, drawn: { first: 0, other: 0 }, cpuTrades: 0, items: 0, claims: 0, matches: 0, weeks: 0, changed: 0 };
  const steered = async () => (await one(pool, 'select test_run from seasons where id = $1', [season])).test_run;
  return { seen, check: async () => {
    const run = await steered();
    // Shares when a vote opens: one for each fighter of that CPU team the owner has in any league, counted once.
    for (const w of await many(pool, `select id, cpu_team_id, status from vote_windows where season_id = $1`, [season])) {
      if (!open.has(w.id)) {
        const held = await many(pool, `select t.user_id, array_agg(r.fighter_id::text) f from roster_entries r join fantasy_teams t on t.id = r.fantasy_team_id join leagues l on l.id = t.league_id where l.season_id = $1 and r.released_at is null group by t.user_id`, [season]);
        const mates = (await many(pool, 'select fighter_id::text f from cpu_team_memberships where cpu_team_id = $1 and to_week is null', [w.cpu_team_id])).map(m => m.f);
        const want = new Map(held.map(h => [h.user_id, mates.filter(m => h.f.includes(m)).length] as const).filter(([, n]) => n > 0)), got = await many(pool, 'select * from vote_eligibility where window_id = $1 and shares > 0', [w.id]);
        assert.deepEqual(new Map(got.map(g => [g.user_id, g.shares])), new Map(got.map(g => [g.user_id, want.get(g.user_id)])), 'shares');
        assert.equal(got.length, want.size, 'everyone with a share can vote');
        open.set(w.id, want);
      }
      if (w.status === 'open' || counted.has(w.id)) continue;
      counted.add(w.id);
      for (const q of await many(pool, 'select * from vote_questions where window_id = $1', [w.id])) {
        const options = await many(pool, 'select id, value from vote_options where question_id = $1 order by position', [q.id]), ballots = await many(pool, 'select * from ballots where question_id = $1', [q.id]);
        if (!run.votes[q.id] && !run.shares[w.id]) for (const b of ballots) assert.equal(b.weight, open.get(w.id)!.get(b.user_id), 'a ballot weighs what the owner holds');
        const sums = options.map(o => ballots.filter(b => b.option_id === o.id).reduce((a, b) => a + b.weight, 0)), top = Math.max(...sums);
        if (!ballots.length) { assert.ok(!q.result.value, 'no votes, no result'); seen.none++; continue; }
        const at = options.findIndex(o => o.id === q.result.optionId);
        assert.equal(sums[at], top, 'the most shares win');
        seen.types.add(q.type);
        const tied = sums.filter(s => s === top).length > 1;
        assert.equal(!!q.result.tied, tied);
        if (tied) { seen.tie++; seen.drawn[at === sums.indexOf(top) ? 'first' : 'other']++; }
        // Yes-or-no votes and "stay put" or "no rival" list the choice that changes nothing first.
        (seen.by[q.type] ??= { pass: 0, fail: 0, tie: 0 })[tied ? 'tie' : sums[0] === top && !MATCH_VOTES.includes(q.type) ? 'fail' : 'pass']++;
        if (['cpu_trade_approve', 'item_roster'].includes(q.type)) q.result.value.approve ? seen.yes++ : seen.no++;
      }
    }
    // Locked matches use what was voted.
    for (const s of await many(pool, `select s.id, s.home_team_id, l.*, w.week_number week from sets s join set_locked_settings l on l.set_id = s.id join season_weeks w on w.id = s.week_id where s.season_id = $1`, [season])) {
      if (counted.has(`lock ${s.id}`)) continue;
      counted.add(`lock ${s.id}`);
      const vote = async (type: string) => (await one(pool, `select q.result from vote_questions q join vote_windows w on w.id = q.window_id where w.set_id = $1 and q.type = $2`, [s.id, type])).result;
      const [ban, keep, items] = [await vote('stage_ban'), await vote('stage_protect'), await vote('item_frequency')], stages: string[] = s.stage_pool.games['1'];
      if (ban.value && ban.value.stageId !== keep.value?.stageId) { const pooled = await many(pool, 'select stage_id, protected_through_week p from home_stage_pool_entries where cpu_team_id = $1 and from_week <= $2 and (to_week is null or to_week >= $2)', [s.home_team_id, s.week]); if (pooled.length > 1 && !(pooled.find(x => x.stage_id === ban.value.stageId)?.p >= s.week)) assert.ok(!stages.includes(ban.value.stageId), 'a banned stage is out'); }
      if (keep.value) assert.ok(stages.includes(keep.value.stageId), 'a protected stage stays in');
      if (items.value) assert.equal(s.item_frequency, items.value.frequency);
    }
    // Points for a match: each game's stat lines times the season's weights, averaged, plus the bonus for winning the match.
    const weights: Record<string, number> = { ...V1_WEIGHTS, ...(await one(pool, `select r.weights from seasons s join scoring_rulesets r on coalesce(r.id::text = s.config->>'scoringRulesetId', r.game_id = s.game_id or r.game_id is null) where s.id = $1 order by r.version desc limit 1`, [season])).weights };
    for (const s of await many(pool, `select id, winner_team_id from sets where season_id = $1 and status = 'complete'`, [season])) {
      if (counted.has(s.id)) continue;
      counted.add(s.id); seen.matches++;
      const lines = await many(pool, `select l.*, p.cpu_team_id from game_stat_lines l join match_games g on g.id = l.game_id join game_participants p on p.game_id = g.id and p.fighter_id = l.fighter_id where g.set_id = $1`, [s.id]), saved = await many(pool, 'select * from fighter_set_points where set_id = $1', [s.id]);
      assert.equal(saved.length, 4);
      for (const f of saved) {
        const mine = lines.filter(l => l.fighter_id === f.fighter_id), w = weights, v = (l: Row) => w.game_win * +l.game_win + w.ko * l.kos + w.ko_assist * l.ko_assists + w.stock_lost * l.stocks_lost + w.sd * l.sds + w.team_kill * l.team_kills + w.stock_remaining * l.stocks_remaining + w.damage_per_100 * l.damage_dealt / 100 + w.partner_damage_per_100 * l.damage_to_partner / 100
          + w.spike_ko * l.spike_kos + w.item_ko * l.item_kos + w.shutout * +l.extras.shutout + w.comeback * +l.extras.comeback + w.last_standing * +l.last_standing;
        near(f.avg_game_points, mine.reduce((a, l) => a + v(l), 0) / mine.length, 'points a game');
        near(f.total, f.avg_game_points + f.set_win_bonus, 'points for the match');
        assert.equal(f.set_win_bonus > 0, mine[0]!.cpu_team_id === s.winner_team_id, 'only winners get the bonus');
      }
    }
    // Finished weeks: starters' points decide the matchups, and the matchups decide the standings.
    for (const l of await many(pool, 'select * from leagues where season_id = $1', [season])) {
      const teams = await many(pool, 'select id from fantasy_teams where league_id = $1', [l.id]), games = await many(pool, 'select * from fantasy_matchups where league_id = $1 and home_points is not null order by week_number', [l.id]);
      for (const g of games) {
        if (counted.has(g.id)) continue;
        counted.add(g.id); seen.weeks++;
        for (const [team, points] of [[g.home_team_id, g.home_points], [g.away_team_id, g.away_points]]) {
          const { p, n } = await one(pool, `select coalesce(sum(x.total), 0) p, count(distinct u.fighter_id)::int n from lineup_slots u left join (select p.fighter_id, p.total from fighter_set_points p join sets s on s.id = p.set_id join season_weeks w on w.id = s.week_id where s.season_id = $3 and w.week_number = $2) x on x.fighter_id = u.fighter_id where u.fantasy_team_id = $1 and u.week_number = $2 and u.slot = 'starter'`, [team, g.week_number, season]);
          near(points, p, 'matchup points'); assert.equal(n, l.starters);
        }
      }
      const through = Math.max(0, ...games.filter(g => g.kind === 'regular').map(g => g.week_number));
      for (const r of through ? await many(pool, 'select * from fantasy_standings where league_id = $1 and week_number = $2', [l.id, through]) : []) {
        const mine = games.filter(g => g.kind === 'regular' && [g.home_team_id, g.away_team_id].includes(r.fantasy_team_id)), my = (g: Row) => (g.home_team_id === r.fantasy_team_id ? g.home_points : g.away_points), other = (g: Row) => (g.home_team_id === r.fantasy_team_id ? g.away_points : g.home_points);
        assert.deepEqual([r.wins, r.losses, r.ties], [mine.filter(g => my(g) > other(g)).length, mine.filter(g => my(g) < other(g)).length, mine.filter(g => my(g) === other(g)).length]);
        near(r.points_for, mine.reduce((a, g) => a + my(g), 0), 'points for');
      }
      // Nobody owns a fighter twice in a league, and drafted rosters stay the same size.
      const held = await many(pool, 'select fantasy_team_id t, fighter_id f from roster_entries where league_id = $1 and released_at is null', [l.id]);
      assert.equal(new Set(held.map(h => h.f)).size, held.length);
      if (!['forming', 'drafting'].includes(l.status)) for (const t of teams) assert.equal(held.filter(h => h.t === t.id).length, l.roster_size);
    }
    // Every CPU team keeps two fighters, also for next week.
    for (const t of await many(pool, `select count(*)::int n from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1 and m.to_week is null group by t.id`, [season])) assert.equal(t.n, 2);
    const count = async (sql: string) => (await one(pool, `select count(*)::int n ${sql}`, [season])).n as number, trades = 'from owner_trades o join leagues l on l.id = o.league_id where l.season_id = $1 and o.status =';
    seen.traded = await count(`${trades} 'completed'`); seen.vetoed = await count(`${trades} 'vetoed'`);
    seen.cpuTrades = await count(`from cpu_trades where season_id = $1 and status = 'completed'`); seen.swaps = await count(`from blind_swap_rounds where season_id = $1 and status = 'executed'`);
    seen.items = await count(`from vote_questions q join vote_windows w on w.id = q.window_id where w.season_id = $1 and q.result->>'outcome' = 'completed'`); seen.claims = await count(`from waiver_claims c join leagues l on l.id = c.league_id where l.season_id = $1 and c.status = 'won'`);
  } };
}

test('the guide explains each step, and votes, shares and matches can be steered', { timeout: 400_000 }, async () => {
  const R = await start(), { L, id, jump, steer, guide, until } = R, pool = L.db.pool, A = auditor(pool, id);
  try {
    let g = await guide();
    assert.deepEqual(g.leagues.map((l: Row) => [l.name, l.teams.length, l.teams.some((t: Row) => t.you)]), [['Big', 8, true], ['Small', 4, true], ['Pair', 2, false]]);
    assert.ok(g.owners.some((o: Row) => o.teams.length > 1), 'some owners are in two leagues');
    assert.match(g.next.text, /Draft starts in Big/);
    await jump('next');
    g = await guide();
    assert.match(g.log.at(-1).text, /draft started in Big/);
    // The clock can run without reaching the next event, and a test owner only picks when it's their turn.
    const before = +new Date(g.now);
    await jump('wait', { seconds: 2 });
    assert.equal(+new Date((await guide()).now), before + 2000);
    await jump('wait', { seconds: 86_000 });
    assert.equal(+new Date((await guide()).now), before + 2000, 'it stops short of the next event');
    g = await until(x => x.you.pick);
    const mine = g.you.pick.id, free = (await L.ok('GET', `/v1/leagues/${mine}/free-agents`, 'boss'))[0];
    await L.ok('POST', `/v1/leagues/${mine}/draft/picks`, 'boss', { fighterId: free.id });
    await jump('next');
    assert.ok((await guide()).log.some((e: Row) => e.text.includes(`Your team took ${free.name}`)), 'what I do on the site is told too');
    await R.all('season');
    await A.check();
    g = await guide();
    assert.equal(g.phase, 'regular');
    assert.equal(g.log.filter((e: Row) => e.kind === 'votes_open').length, 1);

    // The weekly votes: exact shares, ties, nobody voting, one owner's shares, and giving a vote back.
    const ask = (v: Row, type: string) => v.questions.find((q: Row) => q.type === type);
    let [a, b, c] = g.votes as Row[];
    const swap = ask(a!, 'blind_swap_entry');
    await steer({ questionId: swap.id, totals: { [swap.options[1].id]: 7, [swap.options[0].id]: 3 } });
    await steer({ questionId: ask(b!, 'rival').id, result: 'tie' });
    await steer({ questionId: ask(b!, 'blind_swap_entry').id, totals: { [ask(b!, 'blind_swap_entry').options[2].id]: 1 } });
    await steer({ questionId: ask(c!, 'blind_swap_entry').id, result: 'none' });
    const who = a!.owners[0];
    await steer({ windowId: c!.id, userId: who.id, shares: 9 });
    g = await guide();
    a = g.votes.find((v: Row) => v.id === a!.id);
    assert.deepEqual(ask(a!, 'blind_swap_entry').options.map((o: Row) => o.votes), [3, 7, 0]);
    assert.equal(g.votes.find((v: Row) => v.id === c!.id).owners.find((o: Row) => o.id === who.id).shares, 9);
    const refuse = async (body: object, code: string) => assert.equal((await L.call('POST', `/admin/seasons/${id}/test/steer`, 'boss', body)).b.error, code);
    await refuse({ questionId: swap.id, totals: { [swap.options[0].id]: -1 } }, 'bad_split');
    await refuse({ setId: g.matches[0].id, winner: 'nobody' }, 'bad_winner');
    for (const who2 of [null, 'someone']) assert.equal((await L.call('POST', `/admin/seasons/${id}/test/steer`, who2, {})).b.error, 'admin_only');
    await L.refuse('GET', `/seasons/${L.season.id}/test/guide`, undefined, 'not_a_test_season');

    // A real person's ballot stays, and the rest is made up around it.
    const own = g.votes.find((v: Row) => v.owners.some((o: Row) => !o.test)), q = ask(own, 'rival'), my = own.owners.find((o: Row) => !o.test).shares;
    await L.ok('PUT', `/v1/vote-questions/${q.id}/ballot`, 'boss', { optionId: q.options[1].id });
    await refuse({ questionId: q.id, totals: { [q.options[1].id]: my - 1 } }, 'real_votes_stay');
    await steer({ questionId: q.id, totals: { [q.options[1].id]: my + 4, [q.options[0].id]: 2 } });
    assert.deepEqual(ask((await guide()).votes.find((v: Row) => v.id === own.id), 'rival').options.slice(0, 2).map((o: Row) => o.votes), [2, my + 4]);

    // Owners do as they're told: a trade offered to me, a claim, a weak lineup, and a new style.
    const bot = g.leagues[0].teams.find((t: Row) => !t.you && t.owner !== 'Dash'), me = g.leagues[0].teams.find((t: Row) => t.you);
    await steer({ do: 'trade', teamId: bot.id, toTeamId: me.id });
    await steer({ do: 'claim', teamId: bot.id });
    await steer({ do: 'weak_lineup', teamId: bot.id });
    await steer({ do: 'fighter', teamId: bot.id }).catch(() => {}); // only if they hold shares
    await refuse({ do: 'dance', teamId: bot.id }, 'bad_order');
    const owner = g.owners.find((o: Row) => o.name === bot.owner);
    await steer({ userId: owner.id, style: 'absent' });
    g = await guide();
    assert.equal(g.owners.find((o: Row) => o.id === owner.id).style, 'absent');
    assert.equal(g.you.offers, 1);
    const offer = g.trades.find((t: Row) => t.status === 'proposed');
    await L.ok('POST', `/v1/trades/${offer.id}/accept`, 'boss');

    // A match: forced votes, then a forced 2–1 win.
    const m = g.matches[0];
    await steer({ setId: m.id, winner: 'away' });
    g = await until(x => x.votes.some((v: Row) => v.setId === m.id), A.check);
    const ban = ask(g.votes.find((v: Row) => v.setId === m.id && ask(v, 'stage_ban')), 'stage_ban'), protect = ask(g.votes.find((v: Row) => v.setId === m.id && ask(v, 'stage_protect')), 'stage_protect');
    await steer({ questionId: ban.id, totals: { [ban.options[0].id]: 5 } });
    await steer({ questionId: protect.id, totals: { [protect.options[1].id]: 5 } });
    g = await until(x => !x.matches.some((y: Row) => y.id === m.id), A.check);
    const played = await one(pool, 'select * from sets where id = $1', [m.id]);
    assert.deepEqual([played.home_games_won, played.away_games_won], [1, 2]);
    assert.ok(g.log.some((e: Row) => e.kind === 'vote' && e.forced && e.text.includes('5 shares of 5')) && g.log.some((e: Row) => e.kind === 'match' && e.forced));
    g = await until(x => x.week === 2, A.check);
    assert.ok(g.log.some((e: Row) => e.kind === 'swap' && e.forced !== true && /Blind swap:/.test(e.text)), 'two teams threw someone in, so the swap ran');
    for (const l of ['Big', 'Small', 'Pair']) assert.ok(g.log.some((e: Row) => e.kind === 'matchup' && e.text.startsWith(`${l}:`)));
  } finally { await L.close(); }
});

test('a whole guided season with three leagues adds up at every step', { timeout: 900_000 }, async () => {
  const R = await start(+(process.env.WEEKS ?? 4)), { L, id, guide, until, steer } = R, pool = L.db.pool, A = auditor(pool, id);
  try {
    const real = async () => JSON.stringify([await many(pool, 'select * from seasons where id = $1', [L.season.id]), await many(pool, 'select * from sets where season_id = $1 order by id', [L.season.id]), await many(pool, 'select * from item_ownerships where season_id = $1 order by id', [L.season.id])]), was = await real();
    const said: Row[] = [];
    let last = 0;
    // Every kind of weekly vote passes, fails and ties at least once. Ties on match votes happen by themselves.
    const due = ['blind_swap_entry', 'rival', 'item_roster'].flatMap(type => ['tie', 'pass', 'fail'].map(how => ({ type, how })));
    const force = async () => {
      if (!due.length) return;
      const asked = (await guide()).votes.flatMap((v: Row) => v.questions).filter((q: Row) => !q.steered);
      for (const d of [...due]) {
        const k = asked.findIndex((q: Row) => q.type === d.type);
        if (k < 0) continue;
        const [q] = asked.splice(k, 1);
        await steer(d.how === 'tie' ? { questionId: q.id, result: 'tie' } : { questionId: q.id, totals: { [q.options[d.how === 'pass' ? 1 : 0].id]: 4 } });
        due.splice(due.indexOf(d), 1);
      }
    };
    const each = async () => { await A.check(); await force(); for (const e of await many(pool, 'select * from test_log where season_id = $1 and id > $2 order by id', [id, last])) { said.push(e); last = e.id; } };
    await until(x => x.phase === 'regular', each);
    // One approval, one refusal and one tie are certain. Everything else is up to the owners.
    for (const how of ['yes', 'no', 'tie']) {
      const g = await until(x => x.votes.some((v: Row) => v.questions.some((q: Row) => q.type === 'cpu_trade_approve' && !q.steered)), each), prompts = g.votes.flatMap((v: Row) => v.questions).filter((q: Row) => q.type === 'cpu_trade_approve' && !q.steered);
      const trade = await one(pool, 'select * from cpu_trades where approval_a_question_id = $1 or approval_b_question_id = $1', [prompts[0].id]);
      for (const qid of [trade.approval_a_question_id, trade.approval_b_question_id]) { const q = prompts.find((p: Row) => p.id === qid); await steer(how !== 'tie' ? { questionId: qid, totals: { [q.options[how === 'yes' ? 1 : 0].id]: 9 } } : { questionId: qid, result: 'tie' }); }
      await until(async () => (await one(pool, 'select status from cpu_trades where id = $1', [trade.id])).status !== 'proposed', each);
      if (how === 'tie') {
        const [a, b] = await Promise.all([trade.approval_a_question_id, trade.approval_b_question_id].map(x => one(pool, 'select result from vote_questions where id = $1', [x])));
        if (!a.result.value.approve || !b.result.value.approve) assert.equal((await one(pool, 'select status from cpu_trades where id = $1', [trade.id])).status, 'rejected', 'both teams must approve');
      }
      if (how === 'no') assert.equal((await one(pool, 'select status from cpu_trades where id = $1', [trade.id])).status, 'rejected', 'no means no');
    }
    // Nobody votes on a match, and a league stops a trade.
    let g = await until(x => x.votes.some((v: Row) => v.setId), each);
    for (const v of g.votes.filter((v: Row) => v.setId)) for (const q of v.questions) await steer({ questionId: q.id, result: 'none' });
    for (let n = 0; n < 60; n++) {
      const [x, y] = (await guide()).leagues[0].teams.filter((t: Row) => !t.you && t.owner !== 'Dash');
      if ((await L.call('POST', `/admin/seasons/${id}/test/steer`, 'boss', { do: 'trade', teamId: x.id, toTeamId: y.id })).s < 300) {
        const { id: tradeId } = await one(pool, `select o.id from owner_trades o where o.proposer_id = $1 and o.status = 'proposed' order by proposed_at desc limit 1`, [x.id]);
        await steer({ do: 'accept', tradeId }); await steer({ do: 'veto', tradeId });
        break;
      }
      await R.jump('next'); await each();
    }
    await until(x => x.phase === 'complete', each);
    g = await guide();
    assert.equal(g.left, 0);
    assert.ok(g.leagues.every((l: Row) => l.status === 'complete'));
    assert.equal((await one(pool, 'select count(*)::int n from notifications where read_at is null')).n, 0, 'the inbox badge stays for real seasons');
    assert.equal(said.filter(e => e.kind === 'champion').length, 4, 'three leagues and the CPU teams');
    for (const e of said) assert.ok(!/undefined|null|NaN|\[object/.test(`${e.text} ${e.why ?? ''}`), e.text);
    assert.ok(A.seen.tie && A.seen.none && A.seen.yes && A.seen.no && A.seen.vetoed && A.seen.cpuTrades && A.seen.swaps && A.seen.types.size === 8, JSON.stringify({ ...A.seen, types: [...A.seen.types] }));
    for (const [type, n] of Object.entries(A.seen.by)) assert.ok(n.pass && n.tie && (n.fail || MATCH_VOTES.includes(type)), `${type}: ${JSON.stringify(n)}`);
    assert.ok(A.seen.drawn.first && A.seen.drawn.other, 'ties go either way');
    assert.equal(await real(), was, 'the real season is untouched');
    console.log('kinds seen', JSON.stringify({ ...A.seen, types: [...A.seen.types], lines: said.length }));
    if (process.env.STORY) for (const e of said) console.log(`${new Date(e.at).toISOString().slice(0, 16)} [${e.kind}] ${e.text} — ${e.why ?? ''}`);
  } finally { await L.close(); }
});
