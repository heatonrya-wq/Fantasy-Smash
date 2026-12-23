// The match-night show (1.12 to 1.16): the right screen at the right time, every number checked against the records, storylines
// that are true and never repeated, and an admin stepping through it in a test season.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, maybe, one } from '../src/db.js';
import { choose, gameLines, nightLines, pregameLines, type Candidate } from '../src/services/storylines.js';
import { migrate } from '../src/migrate.js';
import { league, MINUTE } from './league.js';

const et = (d: string | Date) => new Date(d).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });

const etClock = (d: Date) => new Date(d).toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' });

test('a night goes through every screen on time', { timeout: 300_000 }, async () => {
  const L = await league(), { db, ok, edit, tickAt, play, set } = L, pool = db.pool;
  const live = () => ok('GET', '/v1/live', null), screen = async () => (await live()).show?.screen ?? null;
  /** The first look at a screen with storylines, by more viewers at once than there are database connections. Everyone sees the lines that were saved. */
  const crowd = async (setId: string, part: string) => {
    const saved = () => many(pool, 'select stories from show_stories where set_id = $1 and part = $2', [setId, part]);
    assert.equal((await saved()).length, 0, `${part} has no lines yet`);
    const seen = await Promise.all(Array.from({ length: 25 }, live)), kept = await saved();
    assert.equal(kept.length, 1);
    for (const l of seen) assert.deepEqual(l.show.stories, kept[0].stories.map(({ kind, text }: any) => ({ kind, text })), part);
    return seen[0]!;
  };
  /** Moves the clock without playing, the way time passes while nothing is claimed. */
  const at = async (base: Date, minutes: number) => tickAt(+base + minutes * MINUTE);
  try {
    const first = await many(pool, `select * from sets where season_id = $1 order by scheduled_at limit 60`, [L.season.id]);
    assert.ok(first.every(s => ['7:00 PM', '7:30 PM', '8:00 PM'].includes(et(s.scheduled_at))), '30 minutes apart');
    const days = new Map<string, any[]>();
    for (const s of first) { const d = new Date(+s.scheduled_at - 5 * 3600_000).toISOString().slice(0, 10); days.set(d, [...(days.get(d) ?? []), s]); }
    const nights = [...days.values()], two = nights.find(n => n.length === 2)!, three = nights.find(n => n.length === 3)!;
    assert.equal(nights[0], two, 'the season opens with a two-match night');

    // Two matches, the first running long.
    const [a, b] = two, t0: Date = a.scheduled_at;
    await at(t0, -11);
    assert.equal(await screen(), null);
    assert.equal((await live()).state, 'next');
    await at(t0, -10);
    let l = await live();
    assert.equal(l.show.screen, 'opening');
    assert.deepEqual([l.show.tonight.map((m: any) => m.id), +new Date(l.show.until)], [[a.id, b.id], +t0]);
    assert.equal(l.show.standings.flatMap((c: any) => c.teams).length, 13);
    await at(t0, -5);
    l = await crowd(a.id, 'pregame');
    assert.equal(l.show.screen, 'pregame');
    assert.deepEqual([l.show.votes.open.length, l.show.votes.results.length], [3, 0]);
    assert.ok(!/total|votes":\d|tally/.test(JSON.stringify(l.show.votes)), 'no counts while the vote is open');
    assert.ok(l.show.stories.length >= 1 && l.show.stories.length <= 3);
    await at(t0, -2);
    l = await live();
    assert.deepEqual([l.show.screen, l.show.votes.open.length, l.show.votes.results.length], ['pregame', 0, 3]);
    assert.equal(l.game.stage, null);
    assert.ok(!/rng|stagePool|stage_pool/i.test(JSON.stringify(l)), 'nothing secret');
    const claimed = await ok('POST', '/runner/jobs/claim', null, {}, L.run);
    assert.equal(+new Date(claimed.set.startsAt), +t0, 'the first match starts on time');
    await at(t0, 0);
    await play(1);
    l = await crowd(a.id, 'game 1');
    assert.deepEqual([l.show.screen, l.state, l.games.length, l.show.stories.length], ['break', 'between', 1, 1]);
    const lines = await many(pool, 'select l.* from game_stat_lines l join match_games g on g.id = l.game_id where g.set_id = $1', [a.id]);
    for (const f of l.show.fighters) { const x = lines.find(y => y.fighter_id === f.id)!; assert.deepEqual([f.kos, f.falls], [x.kos, x.stocks_lost]); }
    assert.ok(l.show.fighters.every((f: any, i: number, all: any[]) => !i || all[i - 1].points >= f.points));
    // The same line stays up, also after the API starts again.
    const line = l.show.stories[0].text;
    await L.restart();
    assert.equal((await live()).show.stories[0].text, line);
    await ok('POST', `/runner/jobs/${claimed.job.id}/events`, null, { type: 'game_started', data: { game: 2, stageId: claimed.stagePoolByGame[2][0] } }, L.run);
    l = await live();
    assert.deepEqual([l.show.screen, l.state, l.game.number], ['game', 'playing', 2]);
    assert.ok(l.game.stage);
    // It runs five minutes into the next match's time.
    await at(t0, 35);
    await play();
    const done = await set(a.id);
    l = await live();
    assert.deepEqual([l.show.screen, l.state, l.set.id], ['postgame', 'final', a.id]);
    const official = await many(pool, 'select * from fighter_set_points where set_id = $1 order by total desc', [a.id]);
    assert.deepEqual(l.show.fighters.map((f: any) => f.points), official.map(o => o.total));
    for (const m of l.show.moves) { const won = (m.side === 'home') === (done.winner_team_id === done.home_team_id); assert.equal(m.record, won ? '1–0' : '0–1'); }
    const second = await ok('POST', '/runner/jobs/claim', null, {}, L.run);
    assert.equal(second.set.id, b.id);
    assert.equal(+new Date(second.set.startsAt), +done.completed_at + 210_000, 'the next match waits for the postgame and a short pregame');
    assert.equal(await screen(), 'postgame', 'the next match being ready does not cut it short');
    await at(t0, 35 + 2.5);
    l = await live();
    assert.deepEqual([l.show.screen, l.set.id], ['pregame', b.id]);
    await at(t0, 39);
    await play();
    const end = (await set(b.id)).completed_at;
    assert.equal(await screen(), 'postgame');
    await at(end, 2.5);
    l = await crowd(b.id, 'wrapup');
    assert.equal(l.show.screen, 'wrapup');
    assert.equal(l.show.tonight.filter((m: any) => m.status === 'complete').length, 2);
    const best = await many(pool, 'select total from fighter_set_points where set_id = any($1) order by total desc limit 3', [[a.id, b.id]]);
    assert.deepEqual(l.show.fighters.map((f: any) => f.points), best.map(x => x.total));
    assert.deepEqual([l.show.next.length, l.show.stories.length], [3, 1]);
    assert.ok(!/fantasy|owner|handle|league/i.test(JSON.stringify(l.show)), 'nothing about fantasy leagues');
    await at(end, 5.5);
    l = await live();
    assert.deepEqual([l.show, l.state], [null, 'next'], 'off until the next night');

    // Nothing is said twice in a night.
    const said = (await many(pool, 'select stories from show_stories where set_id = any($1)', [[a.id, b.id]])).flatMap(r => r.stories.map((s: any) => s.text));
    assert.equal(new Set(said).size, said.length);

    // Three matches, with the one in the middle cancelled.
    for (const n of nights.slice(1, nights.indexOf(three))) for (const s of n) { await L.lockAt(s.id); await play(); }
    const [x, y, z] = three, t1: Date = x.scheduled_at;
    await at(t1, -9);
    assert.equal(await screen(), 'opening');
    await at(t1, 0);
    await play();
    await edit('POST', `/sets/${y.id}/void`, {});
    await at(t1, 3);
    l = await live();
    assert.deepEqual([l.show.screen, l.set.id], ['pregame', z.id], 'it goes on to the match after it');
    assert.equal(l.show.until && et(l.show.until), '8:00 PM', 'which keeps its time');
    await at(t1, 60);
    await play();
    await at((await set(z.id)).completed_at, 3);
    l = await live();
    assert.deepEqual([l.show.screen, l.show.tonight.map((m: any) => m.status)], ['wrapup', ['complete', 'void', 'complete']]);
  } finally { await L.close(); }
});

test('storylines: changes first, limits kept, and every line true', { timeout: 400_000 }, async () => {
  const L = await league(), { db, edit, ok, call } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { name: 'Show test', fromSeason: L.season.id, test: true, regularWeeks: 6 }), T = `/seasons/${id}`;
    assert.equal((await call('GET', `/v1/live?season=${id}`, 'someone')).b.error, 'admin_only');
    assert.equal((await call('GET', `/v1/live?season=${L.season.id}`, 'boss')).b.error, 'not_a_test_season');
    const live = () => ok('GET', `/v1/live?season=${id}`, 'boss'), next = async () => {
      for (;;) { const r = await edit('POST', `${T}/test/jump`, { to: 'show' }); if (r.done) return r.happened.at(-1).text as string; }
    };

    // The first night, one part at a time.
    const order: string[] = [];
    for (let i = 0; i < 40 && order.at(-1) !== 'wrapup'; i++) { await next(); const l = await live(); order.push(l.show.screen); assert.equal(l.test.seasonId, id); if (l.show.screen === 'game') assert.ok(l.game.stage); }
    const shape = order.join(' ');
    assert.match(shape, /^opening( pregame( pregame)? game break game( break game)? postgame){2,3} wrapup$/, shape);
    assert.equal(await next(), 'The stream opens');
    assert.equal((await ok('GET', '/v1/live', null)).set.id, (await one(pool, 'select id from sets where season_id = $1 order by scheduled_at limit 1', [L.season.id])).id, 'everyone else still sees the real season');

    // A trade, an item swap, a blind swap and rivals, all from the weekly votes of week 1.
    const voters = ['v1', 'v2', 'v3'].map(v => v);
    const week = async () => { for (;;) { const r = await edit('POST', `${T}/test/jump`, { to: 'week' }); if (r.done) return; } };
    const sets = await many(pool, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 order by s.scheduled_at`, [id]);
    const w3 = sets.find(s => s.week_number === 3)!, teamA = w3.home_team_id, teamB = w3.away_team_id;
    const roster = async (t: string) => (await many(pool, 'select fighter_id from cpu_team_memberships where cpu_team_id = $1 and to_week is null order by fighter_id', [t])).map(r => r.fighter_id);
    const others = (await many(pool, 'select id from cpu_teams where season_id = $1 and id <> all($2) order by name', [id, [teamA, teamB]])).map(r => r.id), [c1, c2] = others;
    const win = async (t: string) => (await one(pool, `select id from vote_windows where cpu_team_id = $1 and cadence = 'weekly' order by opens_at desc limit 1`, [t])).id;
    const users = await Promise.all(voters.map(async v => { await ok('GET', '/v1/me', v); return (await one(pool, 'select id from users where handle = $1', [v])).id; }));
    /** Records a question and how three people voted, the way the vote page would have. */
    const ask = async (t: string, type: string, options: Array<[string, object]>, choice: number, params: object) => {
      const w = await win(t);
      for (const u of users) await pool.query('insert into vote_eligibility (window_id, user_id, shares) values ($1,$2,1) on conflict do nothing', [w, u]);
      const q = await one(pool, 'insert into vote_questions (window_id, type, prompt, params) values ($1,$2,$2,$3) returning id', [w, type, params]);
      const ids = [];
      for (const [i, [label, value]] of options.entries()) ids.push((await one(pool, 'insert into vote_options (question_id, label, value, position) values ($1,$2,$3,$4) returning id', [q.id, label, JSON.stringify(value), i])).id);
      for (const [i, u] of users.entries()) await pool.query('insert into ballots (question_id, user_id, option_id, weight) values ($1,$2,$3,1)', [q.id, u, ids[i === 0 ? (choice ? 0 : 1) : choice]]);
      return q.id as string;
    };
    const YES: Array<[string, object]> = [['Reject', { approve: false }], ['Approve', { approve: true }]];
    while ((await one(pool, `select count(*) n from vote_windows where season_id = $1 and cadence = 'weekly' and status = 'open'`, [id])).n === 0) await edit('POST', `${T}/test/jump`, { to: 'next' });
    const wk = (await one(pool, `select (params->>'week')::int w from vote_questions q join vote_windows v on v.id = q.window_id where v.season_id = $1 and v.cadence = 'weekly' order by v.opens_at desc limit 1`, [id])).w;
    const [a1] = await roster(teamA), [x1] = await roster(c1!);
    const qa = await ask(teamA, 'cpu_trade_approve', YES, 1, { week: wk }), qb = await ask(c1!, 'cpu_trade_approve', YES, 1, { week: wk });
    await pool.query(`insert into cpu_trades (season_id, team_a_id, team_b_id, fighter_a_id, fighter_b_id, approval_a_question_id, approval_b_question_id, status) values ($1,$2,$3,$4,$5,$6,$7,'proposed')`, [id, teamA, c1, a1, x1, qa, qb]);
    const own = await one(pool, 'select * from item_ownerships where cpu_team_id = $1 and to_week is null limit 1', [teamB]), free = await one(pool, `select i.id, i.name from items i where i.game_id = 'melee' and i.kind = 'item' and not exists (select 1 from item_ownerships o where o.item_id = i.id and o.season_id = $1 and o.to_week is null) limit 1`, [id]);
    await ask(teamB, 'item_roster', YES, 1, { week: wk, proposal: 'p1', primary: true, give: own.item_id, get: free.id, other: null, source: own.id, target: null });
    await pool.query('insert into rivalries (season_id, cpu_team_id, rival_team_id, declared_week) values ($1,$2,$3,$4)', [id, teamB, teamA, wk]);
    await week();
    assert.ok(!(await roster(teamA)).includes(a1), 'the trade went through');

    // Their next matches: what would be said, against separate counts.
    const names = new Map((await many(pool, `select f.id, c.name from fighters f join characters c on c.id = f.character_id where f.season_id = $1`, [id])).map(f => [f.id, f.name]));
    const teams = new Map((await many(pool, 'select id, name from cpu_teams where season_id = $1', [id])).map(t => [t.id, t.name]));
    const after = (t: string) => maybe(pool, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and $2 in (s.home_team_id, s.away_team_id) and s.status <> 'complete' order by s.scheduled_at limit 1`, [id, t]);
    const m1 = await after(teamA), all1 = await pregameLines(pool, m1), trade = all1.find(c => c.kind === 'Trade')!;
    const rival = [m1.home_team_id, m1.away_team_id].find(t => t !== teamA);
    if (rival !== c1) assert.equal(trade.text, `${teams.get(teamA)} sent ${names.get(a1)} to ${teams.get(c1)} for ${names.get(x1)} after week ${wk}. The fans’ vote was 67% yes. Tonight is the first match since.`);
    assert.equal(choose(all1, 3)[0]!.kind === 'Trade' || all1.filter(c => c.change).length > 1, true, 'changes come first');
    const m2 = await after(teamB), item = (await pregameLines(pool, m2)).find(c => c.kind === 'Item swap')!;
    assert.match(item.text, new RegExp(`picked up the ${free.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} from waivers\\. The fans’ vote was 67% yes\\. It’s in play for the first time tonight\\.`));
    const meet = await pregameLines(pool, { ...w3, ...(await one(pool, 'select * from sets where id = $1', [w3.id])) });
    assert.match(meet.find(c => c.kind === 'Rivals')!.text, /named .+ their rival in week \d+\. The feeling hasn’t been returned\./);

    // Runs, records, meetings and knockouts at the end of the season, counted again here.
    await week(); await week();
    const played = await many(pool, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and s.status = 'complete' order by s.scheduled_at`, [id]);
    const kinds = new Set<string>();
    for (const s of played.slice(-26)) {
      const said = await pregameLines(pool, s), before = played.filter(p => p.scheduled_at < s.scheduled_at), of = (t: string) => before.filter(p => [p.home_team_id, p.away_team_id].includes(t));
      for (const c of said) {
        kinds.add(c.kind);
        assert.ok(c.text.length <= 190 && !/undefined|null|NaN|A team|A fighter/.test(c.text), c.text);
        const t = c.team!, wins = of(t ?? '').map(p => p.winner_team_id === t);
        if (c.kind === 'On a roll' || c.kind === 'Losing run') { const n = +/(\d+) in a row/.exec(c.text)![1]!; assert.ok(wins.slice(-n).every(w => w === (c.kind === 'On a roll'))); assert.notEqual(wins.at(-n - 1), c.kind === 'On a roll'); }
        if (c.kind === 'At home') { const h = of(t).filter(p => p.home_team_id === t); assert.ok(c.text.includes(`${h.filter(p => p.winner_team_id === t).length}–${h.filter(p => p.winner_team_id !== t).length}`)); }
        if (c.kind === 'Grudge') {
          const [, k, v] = c.key.split(':'), { n } = await one(pool, `select count(*) n from stock_events e join match_games g on g.id = e.game_id join sets x on x.id = g.set_id where x.season_id = $1 and x.scheduled_at < $2 and killer_fighter_id = $3 and victim_fighter_id = $4 and not is_team_kill`, [id, s.scheduled_at, k, v]);
          assert.ok(c.text.includes(`${n} times`), c.text);
        }
        if (c.kind === 'Gravity') { const { n } = await one(pool, `select sum(l.sds)::int n from game_stat_lines l join match_games g on g.id = l.game_id join sets x on x.id = g.set_id where x.season_id = $1 and x.scheduled_at < $2 and l.fighter_id = $3`, [id, s.scheduled_at, c.key.split(':')[1]]); assert.ok(c.text.includes(`${n} times`), c.text); }
      }
      const picked = choose(said, 3);
      assert.ok(picked.length >= 1 && picked.length <= 3 && new Set(picked.map(p => p.key)).size === picked.length);
      for (let g = 1; g <= s.home_games_won + s.away_games_won; g++) for (const c of await gameLines(pool, s, g)) { kinds.add(c.kind); assert.ok(!/undefined|null|NaN/.test(c.text), c.text); }
      for (const c of await nightLines(pool, [s])) { kinds.add(c.kind); assert.ok(!/undefined|null|NaN/.test(c.text), c.text); }
    }
    console.log('kinds seen:', [...kinds].sort().join(', '));
  } finally { await L.close(); }
});

test('a whole season: the race is called right, and the playoffs can be stepped through', { timeout: 400_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { name: 'Race', fromSeason: L.season.id, test: true, regularWeeks: 12 }), T = `/seasons/${id}`;
    for (;;) { const r = await edit('POST', `${T}/test/jump`, { to: 'playoffs' }); if (r.done) break; }
    const bracket = new Set((await many(pool, 'select cpu_team_id from playoff_bracket_slots where season_id = $1 and round = 0', [id])).map(r => r.cpu_team_id));
    const sets = await many(pool, `select * from sets where season_id = $1 and kind = 'regular' order by scheduled_at`, [id]), kinds = new Set<string>();
    for (const s of sets.slice(-30)) {
      const before = sets.filter(p => p.scheduled_at < s.scheduled_at), winner = s.winner_team_id, loser = [s.home_team_id, s.away_team_id].find(t => t !== winner);
      // As it was before this match: the later ones haven't been played, or the race would look settled too early.
      const then = await pool.connect();
      let lines: Awaited<ReturnType<typeof pregameLines>>;
      try {
        await then.query('begin');
        await then.query(`update sets set status = 'scheduled' where season_id = $1 and kind = 'regular' and status = 'complete' and scheduled_at >= $2 and id <> $3`, [id, s.scheduled_at, s.id]);
        lines = await pregameLines(then, s);
      } finally { await then.query('rollback'); then.release(); }
      for (const c of lines) {
        kinds.add(c.kind);
        const [what, team] = c.key.split(':');
        // Whatever was said about the race has to agree with how the season ended.
        if (c.kind === 'Playoff race') { if (what === 'in' || what === 'win' && team === winner) assert.ok(bracket.has(team), c.text); if (what === 'out' || what === 'lose' && team === loser) assert.ok(!bracket.has(team), c.text); }
        if (c.kind === 'Head to head') {
          const met = before.filter(p => [p.home_team_id, p.away_team_id].sort().join() === [s.home_team_id, s.away_team_id].sort().join());
          if (/meetings/.test(c.text)) assert.ok(met.length > 1 && new Set(met.map(m => m.winner_team_id)).size === 1, c.text); else assert.equal(c.key, `met:${met.at(-1)!.id}`);
        }
        if (c.kind === 'Grudge') {
          const [, k, v] = c.key.split(':'), { n } = await one(pool, `select count(*) n from stock_events e join match_games g on g.id = e.game_id join sets x on x.id = g.set_id where x.season_id = $1 and x.scheduled_at < $2 and killer_fighter_id = $3 and victim_fighter_id = $4 and not is_team_kill`, [id, s.scheduled_at, k, v]);
          assert.ok(c.text.includes(`${n} times`), c.text);
        }
        if (c.kind === 'At home' || c.kind === 'On the road') { const h = before.filter(p => p[c.kind === 'At home' ? 'home_team_id' : 'away_team_id'] === team), w = h.filter(p => p.winner_team_id === team).length; assert.ok(c.text.includes(`${w}–${h.length - w}`), c.text); }
      }
      for (const c of await nightLines(pool, [s])) if (c.kind === 'Playoff race') assert.equal(bracket.has(/hopes ended/.test(c.text) ? loser : winner), !/hopes ended/.test(c.text), c.text);
    }
    console.log('kinds seen:', [...kinds].sort().join(', '));
    for (const k of ['Playoff race', 'Head to head', 'Grudge', 'At home', 'Standings']) assert.ok(kinds.has(k), `${k} comes up in a season`);

    let parts = 0, screens = new Set<string>();
    for (; parts < 250; parts++) {
      const r = await edit('POST', `${T}/test/jump`, { to: 'show' });
      if (r.done && !r.happened.length) break;
      const l = await ok('GET', `/v1/live?season=${id}`, 'boss');
      if (l.show) screens.add(l.show.screen);
      if (l.show?.screen === 'pregame') assert.equal(l.show.stories[0].kind, 'Playoffs');
    }
    assert.equal(screens.size, 6);
    assert.equal((await one(pool, 'select phase from seasons where id = $1', [id])).phase, 'complete', `the whole playoffs can be stepped through (${parts} parts)`);
    assert.match(JSON.stringify(await many(pool, `select stories from show_stories p join sets s on s.id = p.set_id where s.season_id = $1 and part = 'wrapup'`, [id])), /are the champions/);
  } finally { await L.close(); }
});

for (const practised of [false, true]) test(`the move to 30 minutes apart keeps every match, its order and anything an admin moved${practised ? ', after practice matches' : ''}`, { timeout: 60_000 }, async () => {
  const L = await league(), pool = L.db.pool;
  try {
    const all = () => many(pool, 'select id, week_id, home_team_id h, away_team_id a, scheduled_at t from sets where season_id = $1 and kind = \'regular\' order by scheduled_at, id', [L.season.id]);
    const wanted = await all();
    // Back to how the database was before this change.
    await pool.query(`delete from schema_migrations where name in ('013_match_night.sql', '015_practice_is_not_a_start.sql')`);
    await pool.query('drop table show_stories');
    await pool.query('alter table seasons drop column test_game');
    await pool.query(`update seasons set config = jsonb_set(config, '{slotTimesEt}', '["19:00","19:45","20:30"]')`);
    await pool.query(`update sets set scheduled_at = scheduled_at + case to_char(scheduled_at at time zone 'America/New_York', 'HH24:MI') when '19:30' then interval '15 minutes' when '20:00' then interval '30 minutes' else interval '0' end`);
    const old = await all(), slots = (rows: any[]) => [...new Set(rows.map(r => etClock(r.t)))].sort();
    assert.deepEqual(slots(old), ['19:00', '19:45', '20:30']);
    const moved = old.find(r => etClock(r.t) === '19:00')!, to = new Date(+moved.t + 90 * MINUTE);
    await L.edit('PATCH', `/sets/${moved.id}`, { scheduledAt: to.toISOString() });
    if (practised) await pool.query(`insert into sets (season_id, kind, home_team_id, away_team_id, best_of, scheduled_at, status) select season_id, 'exhibition', home_team_id, away_team_id, 3, scheduled_at, 'complete' from sets where id = $1`, [old[0].id]);
    await migrate(pool, () => {});
    const now = await all(), by = new Map(now.map(r => [r.id, r]));
    assert.equal(now.length, wanted.length);
    for (const w of wanted) assert.deepEqual(by.get(w.id), w.id === moved.id ? { ...w, t: to } : w);
    const busy = now.flatMap(r => [r.h, r.a].map(team => `${team} ${+r.t}`));
    assert.equal(new Set(busy).size, busy.length, 'no team plays twice at once');
    assert.deepEqual((await one(pool, 'select config from seasons where id = $1', [L.season.id])).config.slotTimesEt, ['19:00', '19:30', '20:00']);
  } finally { await L.close(); }
});

test('the rarer lines: blind swaps, old teams and partners, new levels and stages, and a quick game', { timeout: 120_000 }, async () => {
  const L = await league(), { edit } = L, pool = L.db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { name: 'Rare', fromSeason: L.season.id, test: true, regularWeeks: 6 });
    const next = (teams = '', args: string[] = []) => one(pool, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and s.status not in ('complete','cancelled') and s.kind = 'regular' ${teams} order by s.scheduled_at limit 1`, [id, ...args]);
    const line = async (s: any, kind: string) => (await pregameLines(pool, s)).find(c => c.kind === kind)?.text;
    assert.equal(await line(await next(), 'First match'), 'It’s the first match of the season for both teams.');
    for (let i = 0; i < 2; i++) for (;;) { const r = await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' }); if (r.done) break; }

    const name = async (f: string) => (await one(pool, 'select c.name from fighters f join characters c on c.id = f.character_id where f.id = $1', [f])).name;
    const team = async (x: string) => (await one(pool, 'select name from cpu_teams where id = $1', [x])).name;
    const pair = async (x: string) => (await many(pool, 'select fighter_id f from cpu_team_memberships where cpu_team_id = $1 and to_week is null order by 1', [x])).map(r => r.f as string);
    const s = await next(), wk = s.week_number, H = s.home_team_id, A = s.away_team_id;
    const X = (await one(pool, 'select id from cpu_teams where season_id = $1 and id <> all($2) order by name limit 1', [id, [H, A]])).id;
    const [h] = await pair(H), [a] = await pair(A), [x1, x2] = await pair(X);
    /** Two fighters change places at the end of last week. */
    const swap = async (f: string, from: string, g: string, to: string, via: string) => {
      await pool.query('update cpu_team_memberships set to_week = $2 where fighter_id = any($1) and to_week is null', [[f, g], wk - 1]);
      for (const [who, where] of [[f, to], [g, from]]) await pool.query('insert into cpu_team_memberships (cpu_team_id, fighter_id, from_week, joined_via) values ($1,$2,$3,$4)', [where, who, wk, via]);
    };
    await swap(h!, H, x1!, X, 'blind_swap');
    const round = (await one(pool, `insert into blind_swap_rounds (season_id, week_number, status) values ($1,$2,'executed') on conflict (season_id, week_number) do update set status = 'executed' returning id`, [id, wk - 1])).id;
    const q = (await one(pool, 'select q.id from vote_questions q join vote_windows w on w.id = q.window_id where w.season_id = $1 limit 1', [id])).id;
    await pool.query('insert into blind_swap_entries (round_id, cpu_team_id, fighter_id, entry_question_id, received_fighter_id) values ($1,$2,$3,$4,$5), ($1,$6,$5,$4,$3)', [round, H, h, q, x1, X]);
    assert.equal(await line(s, 'Blind swap'), `${await team(H)} threw ${await name(h!)} into the week ${wk - 1} blind swap and drew ${await name(x1!)}. No refunds.`);

    await swap(a!, A, x2!, X, 'trade'); // the other half of the old pair goes to tonight's other team
    assert.match((await line(s, 'Old partners'))!, new RegExp(`were partners until week ${wk - 1}\\. Tonight they’re on opposite sides\\.$`));
    const back = await next('and $2 in (s.home_team_id, s.away_team_id) and $3 in (s.home_team_id, s.away_team_id)', [X, H]).catch(() => null) ?? { ...s, away_team_id: X };
    assert.match((await line(back, 'Old team'))!, new RegExp(`played for .+ until week ${wk - 1}\\. Tonight .+ on the other side\\.$`));
    assert.equal(await line(back, 'Old partners'), undefined, 'one line about the same move');

    const stage = await one(pool, `select id, name from stages where game_id = 'melee' and not exists (select 1 from home_stage_pool_entries p where p.stage_id = stages.id and p.cpu_team_id = $1) limit 1`, [H]);
    await pool.query('insert into home_stage_pool_entries (cpu_team_id, stage_id, from_week) values ($1,$2,$3)', [H, stage.id, wk]);
    assert.match((await line(s, 'New stage'))!, new RegExp(`^${stage.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is new to ${await team(H)}.* home stages\\.$`));

    const { level } = await one(pool, 'select level from fighters where id = $1', [x1]), to = level === 9 ? 8 : level + 1;
    await edit('PATCH', `/fighters/${x1}`, { level: to });
    assert.match((await line(s, 'New level'))!, new RegExp(`now level ${to}, ${to > level ? 'up' : 'down'} from ${level}\\.$`));

    const done = await one(pool, `select * from sets where season_id = $1 and status = 'complete' order by scheduled_at limit 1`, [id]);
    await pool.query('update match_games set duration_frames = $2 where set_id = $1 and game_number = 1', [done.id, 125 * 60]);
    assert.equal((await gameLines(pool, done, 1)).find(c => c.kind === 'Quick one')?.text, 'That took 2:05. Blink and you missed it.');

    // The wrap-up says how close a match was from the order its games were won in, not from how many there were.
    const [won, lost] = done.winner_team_id === done.home_team_id ? [done.home_team_id, done.away_team_id] : [done.away_team_id, done.home_team_id], [W, Z] = [await team(won), await team(lost)];
    const first = await one(pool, 'select * from match_games where set_id = $1 and game_number = 1', [done.id]);
    const ended = async (order: string) => {
      for (const { t } of await many(pool, `select conrelid::regclass::text t from pg_constraint where confrelid = 'match_games'::regclass`)) await pool.query(`delete from ${t} where game_id in (select id from match_games where set_id = $1 and game_number > 1)`, [done.id]);
      await pool.query('delete from match_games where set_id = $1 and game_number > 1', [done.id]);
      for (const [i, c] of [...order].entries()) {
        if (i) await pool.query(`insert into match_games (set_id, game_number, stage_id, status, winner_team_id) values ($1,$2,$3,'complete',$4)`, [done.id, i + 1, first.stage_id, c === 'W' ? won : lost]);
        else await pool.query('update match_games set winner_team_id = $2 where id = $1', [first.id, c === 'W' ? won : lost]);
      }
      const w = [...order].filter(c => c === 'W').length, l = order.length - w, atHome = won === done.home_team_id;
      await pool.query('update sets set home_games_won = $2, away_games_won = $3 where id = $1', [done.id, atHome ? w : l, atHome ? l : w]);
      const set = await one(pool, 'select * from sets where id = $1', [done.id]);
      return (await nightLines(pool, [set])).filter(c => ['Last game', 'Clean sweep', 'Result', 'Closest match'].includes(c.kind)).map(c => c.text);
    };
    assert.deepEqual(await ended('WWW'), [`${W} won all 3 games against ${Z}.`], 'three games played is not three games needed');
    assert.deepEqual(await ended('WW'), [`${W} won both games against ${Z}.`]);
    assert.deepEqual(await ended('WWL'), [`${W} beat ${Z} 2–1.`], 'it was already won');
    assert.deepEqual(await ended('LWW'), [`${W} and ${Z} were level going into the last game. ${W} took it.`]);
    assert.deepEqual(await ended('WLWW'), [`${W} beat ${Z} 3–1.`]);
  } finally { await L.close(); }
});

test('choosing lines', () => {
  const c = (key: string, score: number, x: Partial<Candidate> = {}): Candidate => ({ key, kind: key, score, text: key, ...x });
  const pick = (...a: Parameters<typeof choose>) => choose(...a).map(s => s.key);
  assert.deepEqual(pick([c('a', 90), c('b', 10, { change: true }), c('c', 80), c('d', 70)], 3), ['b', 'a', 'c'], 'changes first, then the best');
  assert.deepEqual(pick([c('a', 90, { kind: 'Form' }), c('b', 80, { kind: 'Form' }), c('c', 10)], 3), ['a', 'c'], 'one of each kind');
  assert.deepEqual(pick([c('a', 90, { team: 'x' }), c('b', 80, { team: 'x' }), c('c', 70, { team: 'x' }), c('d', 60)], 3), ['a', 'b', 'd'], 'two about one team');
  assert.deepEqual(pick([c('a', 90), c('b', 80)], 3, new Set(['a'])), ['b'], 'nothing twice in a night');
  assert.deepEqual(pick([c('a', 90), c('b', 80)], 1, new Set(), new Set(['a'])), ['b'], 'last time’s lines drop down');
});

test('the new strengths reach seasons that haven’t started and keep what an admin chose', { timeout: 60_000 }, async () => {
  const L = await league(), pool = L.db.pool;
  try {
    const old = { halfAtSets: 4, fullAtSets: 8, penaltySets: 4 };
    const after = async (phase: string, homeHandicap: number, chemistry: object) => {
      await pool.query('update seasons set phase = $2, config = config || $3::jsonb where id = $1', [L.season.id, phase, { homeHandicap, chemistry }]);
      await pool.query(`delete from schema_migrations where name in ('017_balance_strengths.sql', '018_first_home_default.sql')`);
      await migrate(pool, () => {});
      const { config } = await one(pool, 'select config from seasons where id = $1', [L.season.id]);
      return [config.homeHandicap, config.chemistry];
    };
    assert.deepEqual(await after('drafting', 0.25, old), [0.1875, old]);
    assert.deepEqual(await after('setup', 0.25, { ...old, penaltyLevels: 1, halfHandicap: 1, fullHandicap: 0.5, fullLevels: 1 }), [0.1875, { ...old, penaltyLevels: 1, fullHandicap: 0.5 }]);
    assert.deepEqual(await after('drafting', 0.5, old), [0.5, old]);
    assert.deepEqual(await after('drafting', 1, old), [0.1875, old], 'the first default, which Season 2 had');
    await L.edit('PATCH', `/seasons/${L.season.id}/rules`, { homeHandicap: 1 });
    assert.deepEqual(await after('drafting', 1, old), [1, old], 'set by an admin');
    assert.deepEqual(await after('regular', 0.25, { ...old, halfHandicap: 1 }), [0.25, { ...old, halfHandicap: 1 }]);
  } finally { await L.close(); }
});
