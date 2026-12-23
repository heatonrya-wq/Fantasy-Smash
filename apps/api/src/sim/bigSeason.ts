// Runs a whole test season with hundreds of leagues. Every owner is a separate account that uses the real API, while this program
// owns the season's clock and does the worker's part. Matches get made-up results, except the ones an admin wants played for real:
// the run waits for the match PC to finish those.
//
// Owners sign in with dev auth, so the API has to be a local one with a database of its own. Never point this at a public server.

import type pg from 'pg';
import { many, maybe, one, tx } from '../db.js';
import { rng } from '../domain/odds.js';
import { setting } from '../services/settings.js';
import { playMatch } from '../services/testSeason.js';
import { tick } from '../services/tick.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const SIZES = [10, 12, 8, 10, 6, 12, 10, 4]; // teams in each league, in turn

export interface Plan { leagues: number; seed: number; /** The share of owners who open the site around each match. */ pages: number; /** Requests at the same time. */ atOnce: number; /** Matches to play for real: opening, midseason or final. */ moments: string[]; /** Draft night, the opening match and the final run at real speed, with everyone there at once. */ rush: boolean }
export const PLAN: Plan = { leagues: 10, seed: 1, pages: 0.1, atOnce: 40, moments: [], rush: false };

/** How likely an owner is to do each thing. Real leagues have people who never come back. */
const STYLES = [
  { share: 0.35, votes: 0.9, lineup: 1, offer: 0.1, claim: 0.3, accept: 0.35, veto: 0.2, chat: 0.1, drafts: 1 },
  { share: 0.2, votes: 0.95, lineup: 1, offer: 0.6, claim: 0.6, accept: 0.8, veto: 0.05, chat: 0.3, drafts: 1 },
  { share: 0.3, votes: 0.4, lineup: 0.5, offer: 0.05, claim: 0.15, accept: 0.5, veto: 0.1, chat: 0.05, drafts: 0.7 },
  { share: 0.15, votes: 0, lineup: 0, offer: 0, claim: 0, accept: 0, veto: 0, chat: 0, drafts: 0 },
];
type Style = (typeof STYLES)[number];

export type Ask = (method: string, path: string, owner: string | null, body?: unknown) => Promise<{ status: number; body: any }>;
export const overHttp = (base: string): Ask => async (method, path, owner, body) => {
  const r = await fetch(base + path, { method, signal: AbortSignal.timeout(60_000), headers: { ...(owner ? { 'x-user-handle': owner } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

/** Answers that are part of the game, such as a rule refusing a trade. Anything else counts as an error. */
const EXPECTED = new Set(['out_of_playoffs', 'fighter_unavailable', 'not_your_pick', 'draft_not_live', 'pick_time_expired', 'fighter_locked', 'window_closed', 'not_a_shareholder', 'trade_deadline_passed', 'already_proposed', 'conflict', 'not_a_free_agent', 'claim_pending', 'not_pending', 'veto_closed']);

/** Response times and errors for each kind of request. */
class Meter {
  private routes = new Map<string, { ms: number[]; refused: number; errors: number }>();
  /** Picks and votes that came after their time ran out. */
  late = { picks: 0, votes: 0 };
  readonly errors = new Map<string, number>();
  readonly work = new Map<string, number[]>();
  constructor(private ask: Ask) {}

  async call(method: string, path: string, owner: string | null, body?: unknown) {
    const name = `${method} ${path.split('?')[0]!.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/\/\d+$/, '/:n')}`, from = performance.now();
    let status = 0, answer: any = null;
    try { ({ status, body: answer } = await this.ask(method, path, owner, body)); } catch (e: any) { answer = { error: e.name === 'TimeoutError' ? 'timed_out' : 'no_answer' }; }
    const r = this.routes.get(name) ?? { ms: [], refused: 0, errors: 0 };
    this.routes.set(name, r);
    r.ms.push(performance.now() - from);
    if (status >= 200 && status < 300) return answer;
    if (status >= 400 && status < 500 && EXPECTED.has(answer?.error)) {
      r.refused++;
      if (answer.error === 'pick_time_expired') this.late.picks++;
      if (answer.error === 'window_closed' && path.endsWith('/ballot')) this.late.votes++;
    }
    else {
      r.errors++;
      const what = `${name}: ${status || ''} ${answer?.error ?? 'unknown'}`.replace(':  ', ': ');
      this.errors.set(what, (this.errors.get(what) ?? 0) + 1);
    }
    return null;
  }
  async time<T>(what: string, work: () => Promise<T>) {
    const from = performance.now();
    try { return await work(); } finally { this.work.set(what, [...(this.work.get(what) ?? []), performance.now() - from]); }
  }
  get requests() { return [...this.routes.values()].reduce((n, r) => n + r.ms.length, 0); }
  get failed() { return [...this.errors.values()].reduce((a, b) => a + b, 0); }
  report() {
    const stats = (ms: number[]) => { const s = [...ms].sort((a, b) => a - b), at = (p: number) => Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]!); return { count: s.length, median: at(0.5), p95: at(0.95), slowest: at(1) }; };
    return {
      requests: this.requests, failed: this.failed, late: this.late,
      routes: [...this.routes].map(([route, r]) => ({ route, ...stats(r.ms), refused: r.refused, errors: r.errors })).sort((a, b) => b.p95 - a.p95),
      errors: [...this.errors].map(([what, times]) => ({ what, times })).sort((a, b) => b.times - a.times),
      work: [...this.work].map(([what, ms]) => ({ what, ...stats(ms) })).sort((a, b) => b.slowest - a.slowest),
    };
  }
}

/** Runs `work` for every entry, at most `n` at a time. */
async function each<T>(list: T[], n: number, work: (x: T) => Promise<unknown>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (next < list.length) await work(list[next++]!); }));
}

class Stopped extends Error {}

/** Checks every league against counts made straight from the saved games. Empty when all is well. */
export async function audit(db: pg.Pool, seasonId: string) {
  const problems: string[] = [];
  const add = (rows: any[], text: (r: any) => string) => problems.push(...rows.map(text));
  add(await many(db, `with points as (select w.week_number, p.fighter_id, sum(p.total) total from fighter_set_points p join sets s on s.id = p.set_id join season_weeks w on w.id = s.week_id where s.season_id = $1 group by 1, 2),
      team as (select l.fantasy_team_id, l.week_number, sum(coalesce(p.total, 0)) total from lineup_slots l join fantasy_teams t on t.id = l.fantasy_team_id join leagues g on g.id = t.league_id
        left join points p on p.week_number = l.week_number and p.fighter_id = l.fighter_id where g.season_id = $1 and l.slot = 'starter' group by 1, 2)
    select g.name, m.week_number week, m.home_points, m.away_points, h.total home, a.total away, m.winner_id, m.home_team_id, m.away_team_id from fantasy_matchups m join leagues g on g.id = m.league_id
      left join team h on h.fantasy_team_id = m.home_team_id and h.week_number = m.week_number left join team a on a.fantasy_team_id = m.away_team_id and a.week_number = m.week_number
    where g.season_id = $1 and m.home_points is not null and (abs(m.home_points - coalesce(h.total, 0)) > 0.02 or abs(m.away_points - coalesce(a.total, 0)) > 0.02
      or m.winner_id is distinct from case when m.home_points > m.away_points then m.home_team_id when m.away_points > m.home_points then m.away_team_id end)`, [seasonId]),
  r => `${r.name}, week ${r.week}: the saved score is ${r.home_points}–${r.away_points}, but the games add up to ${r.home}–${r.away}`);
  add(await many(db, `select l.name, w.week_number week from leagues l join season_weeks w on w.season_id = l.season_id and w.finalized_at is not null and w.week_number <= l.regular_weeks
    where l.season_id = $1 and l.status <> 'forming' and exists (select 1 from fantasy_matchups m where m.league_id = l.id and m.week_number = w.week_number and m.home_points is null)`, [seasonId]), r => `${r.name}: week ${r.week} was never scored`);
  add(await many(db, `select l.name, t.name team, count(r.id)::int n, l.roster_size from leagues l join fantasy_teams t on t.league_id = l.id left join roster_entries r on r.fantasy_team_id = t.id and r.released_at is null
    where l.season_id = $1 and l.status not in ('forming','drafting') group by l.id, t.id having count(r.id) <> l.roster_size`, [seasonId]), r => `${r.name}: ${r.team} has ${r.n} fighters instead of ${r.roster_size}`);
  add(await many(db, `select l.name, l.status from leagues l join seasons s on s.id = l.season_id where l.season_id = $1 and s.phase = 'complete' and l.status <> 'complete'`, [seasonId]), r => `${r.name} never finished (${r.status})`);
  return problems;
}

/** Plays the season from wherever it is to the end. Returns how it ended; the report is saved with the run. */
export async function runSeason(pool: pg.Pool, ask: Ask, seasonId: string, log: (m: string) => void = () => {}, pollMs = 2000) {
  const run = await one(pool, 'select * from test_runs where season_id = $1', [seasonId]), plan: Plan = { ...PLAN, ...run.plan };
  const season = await one(pool, 'select * from seasons where id = $1', [seasonId]);
  if (!season.test_now) throw new Error('Only a test season can be run');
  const meter = new Meter(ask), rand = rng(plan.seed), yes = (p: number) => rand() < p, any = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]!;
  const styleOf = (handle: string): Style => { let x = rng(plan.seed * 100_003 + Number(handle.split('_').at(-1)))(); return STYLES.find(s => (x -= s.share) < 0) ?? STYLES[0]!; };
  const call = meter.call.bind(meter), started = Date.now();
  let now: Date = season.test_now;

  const save = (fields: { status?: string; waiting?: string | null; doing?: string }) => pool.query(`update test_runs set status = coalesce($2, status), waiting_set = $3, updated_at = now(),
    progress = progress || jsonb_build_object('requests', $4::int, 'failed', $5::int, 'seconds', $6::int) || case when $7::text is null then '{}'::jsonb else jsonb_build_object('doing', $7::text) end where season_id = $1`,
    [seasonId, fields.status ?? null, fields.waiting ?? null, meter.requests, meter.failed, Math.round((Date.now() - started) / 1000), fields.doing ?? null]);
  /** Between steps: stops or pauses when the admin asked for it. */
  async function check(): Promise<boolean> {
    let waited = false;
    for (;;) {
      const { wants } = await one(pool, 'select wants from test_runs where season_id = $1', [seasonId]);
      if (wants === 'stop') throw new Stopped();
      if (wants !== 'pause') { if (paused) { paused = false; await save({ status: 'running' }); } return waited; }
      waited = true;
      if (!paused) { paused = true; await save({ status: 'paused' }); }
      await new Promise(r => setTimeout(r, pollMs));
    }
  }
  let paused = false;
  /** Moves the clock and does what the worker would do then. The clock never goes back. */
  async function at(to: Date, what: string) {
    await check();
    if (to > now) { now = to; await pool.query('update seasons set test_now = $2 where id = $1', [seasonId, now]); }
    await meter.time(what, () => tick(pool, now, m => { if (/^(trade|draft|autopick)/.test(m) && !m.startsWith('draft started')) meter.errors.set(m.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id'), 1 + (meter.errors.get(m.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')) ?? 0)); }, seasonId));
  }
  /** Lets the season's clock run at real speed until `work` is done. `work` gets a way to tell that the run was stopped. */
  async function live(what: string, work: (on: () => boolean) => Promise<unknown>) {
    let over = false, broken: unknown = null;
    const clock = (async () => {
      let last = Date.now();
      while (!over) {
        await new Promise(r => setTimeout(r, 1000));
        if (await check()) last = Date.now(); // the clock stands still during a pause
        const passed = Date.now() - last;
        last += passed;
        await at(new Date(+now + passed), what);
      }
    })().catch(e => { broken = e; });
    try { await work(() => !broken); } finally { over = true; await clock; }
    if (broken) throw broken;
  }
  const doing = async (text: string) => { log(text); await save({ doing: text }); };
  const teams = () => many(pool, `select t.id, t.league_id, l.status, l.starters, l.roster_size, u.handle from fantasy_teams t join leagues l on l.id = t.league_id join users u on u.id = t.user_id where l.season_id = $1`, [seasonId]);

  async function makeLeagues() {
    const { n } = await one(pool, 'select count(*)::int n from leagues where season_id = $1', [seasonId]);
    const first = await one(pool, 'select min(starts_at) at from season_weeks where season_id = $1', [seasonId]);
    const draftAt = new Date(Math.min(+now + 2 * HOUR, +first.at - 24 * HOUR)).toISOString();
    let owner = 0;
    const todo = Array.from({ length: plan.leagues }, (_, i) => { const size = SIZES[i % SIZES.length]!, from = owner; owner += size - 1; return { i, size, from }; }).slice(n); // the last owner is in the next league too
    if (!todo.length) return;
    await doing(`Owners are making ${todo.length} leagues`);
    await each(todo, plan.atOnce, async ({ i, size, from }) => {
      const who = Array.from({ length: size }, (_, k) => `load_${from + k}`);
      const l = await call('POST', '/v1/leagues', who[0]!, { seasonId, name: `League ${i + 1}`, visibility: i % 3 ? 'private' : 'public', maxTeams: size, draftAt, teamName: `Team ${from}` });
      if (l) for (const [k, w] of who.slice(1).entries()) await call('POST', '/v1/leagues/join-by-code', w, { inviteCode: l.invite_code, teamName: `Team ${from + k + 1}` });
    });
  }

  async function draft() {
    const waiting = await one(pool, `select max(draft_at) at, count(*)::int n from leagues where season_id = $1 and status = 'forming'`, [seasonId]);
    if (waiting.n) { await doing(`${waiting.n} drafts start`); await at(waiting.at, 'Start drafts'); }
    const seconds = setting(season.config, 'fantasy.pickSeconds');
    if (plan.rush) return live('Run drafts at real speed', async on => {
      const picked = new Map<string, number>(); // the last pick each league's owner has thought about
      while (on()) {
        const from = Date.now(), all = await drafting(), here = (await teams()).filter(t => t.status === 'drafting' && styleOf(t.handle).drafts);
        if (!all.length) return;
        await doing(`Drafting at real speed: ${all.length} leagues to go`);
        const turns = all.filter(d => picked.get(d.id) !== d.pick);
        for (const d of turns) picked.set(d.id, d.pick);
        // Everyone in the draft room has the page open, and it asks for news every three seconds.
        await Promise.all([each(turns.filter(d => yes(styleOf(d.handle).drafts)), plan.atOnce, pick), each(here, plan.atOnce, t => call('GET', `/v1/leagues/${t.league_id}/draft`, t.handle))]);
        await new Promise(r => setTimeout(r, Math.max(0, 3000 - (Date.now() - from))));
      }
    });
    for (;;) {
      const live = await drafting();
      if (!live.length) return;
      await doing(`Drafting: ${live.length} leagues to go`);
      const here = live.filter(d => yes(styleOf(d.handle).drafts));
      await each(here, plan.atOnce, pick);
      if (here.length < live.length) await at(new Date(+now + seconds * 1000 + 1000), 'Pick for owners who are away');
      else await check();
    }
  }
  const drafting = () => many(pool, `select d.league_id id, d.current_pick pick, t.id team, u.handle from drafts d join leagues l on l.id = d.league_id join draft_picks p on p.league_id = l.id and p.pick_number = d.current_pick
        join fantasy_teams t on t.id = p.fantasy_team_id join users u on u.id = t.user_id where l.season_id = $1 and d.status = 'live'`, [seasonId]);
  async function pick(d: any) {
    const [, free] = await Promise.all([call('GET', `/v1/leagues/${d.id}/draft`, d.handle), call('GET', `/v1/leagues/${d.id}/free-agents`, d.handle)]);
    if (free?.length) await call('POST', `/v1/leagues/${d.id}/draft/picks`, d.handle, { fighterId: [...free].sort((a: any, b: any) => b.level - a.level)[Math.floor(rand() * Math.min(3, free.length))].id });
  }

  /** Everyone with shares in an open vote, one after another as people would, but many at once. */
  async function vote(setId: string | null) {
    const voters = await many(pool, `select distinct u.handle from vote_windows w join vote_eligibility e on e.window_id = w.id and e.shares > 0 join users u on u.id = e.user_id
      where w.season_id = $1 and w.status = 'open' and ($2::uuid is null and w.cadence = 'weekly' or w.set_id = $2)`, [seasonId, setId]);
    await each(voters.filter(v => yes(styleOf(v.handle).votes)), plan.atOnce, async v => {
      const windows: any[] = (await call('GET', '/v1/vote-windows', v.handle)) ?? [];
      for (const q of windows.flatMap(w => w.questions)) if (!q.myOptionId && q.options?.length) await call('PUT', `/v1/vote-questions/${q.id}/ballot`, v.handle, { optionId: (yes(0.5) ? q.options[0] : any<any>(q.options)).id });
    });
  }

  /** Lineups, claims, trade offers and chat at the start of a week. */
  async function manage(week: number) {
    const all = (await teams()).filter(t => ['active', 'playoffs'].includes(t.status)), rosters = new Map<string, any[]>();
    for (const r of await many(pool, `select r.fantasy_team_id team, r.fighter_id id, f.level from roster_entries r join fighters f on f.id = r.fighter_id join leagues l on l.id = r.league_id where l.season_id = $1 and r.released_at is null order by f.level desc`, [seasonId])) rosters.set(r.team, [...(rosters.get(r.team) ?? []), r]);
    const mates = new Map<string, any[]>();
    for (const t of all) mates.set(t.league_id, [...(mates.get(t.league_id) ?? []), t]);
    const deadline = setting(season.config, 'fantasy.tradeDeadlineWeek');
    await each(all, plan.atOnce, async t => {
      const s = styleOf(t.handle), mine = rosters.get(t.id) ?? [];
      if (yes(s.lineup)) { await call('GET', `/v1/fantasy-teams/${t.id}`, t.handle); await call('PUT', `/v1/fantasy-teams/${t.id}/lineups/${week}`, t.handle, { starters: mine.slice(0, t.starters).map(f => f.id) }); }
      if (yes(s.claim)) { const free = await call('GET', `/v1/leagues/${t.league_id}/free-agents`, t.handle); if (free?.length) await call('POST', `/v1/leagues/${t.league_id}/waiver-claims`, t.handle, { add: free[0].id, drop: mine.at(-1)?.id }); }
      if (week <= deadline && yes(s.offer)) {
        const other = any(mates.get(t.league_id)!.filter(x => x.id !== t.id)), give = any(mine), get = other && (rosters.get(other.id) ?? []).find(f => Math.abs(f.level - give.level) <= 1);
        if (get) await call('POST', `/v1/leagues/${t.league_id}/trades`, t.handle, { toTeamId: other.id, give: [give.id], get: [get.id] });
      }
      if (yes(s.chat)) { await call('GET', `/v1/leagues/${t.league_id}/messages`, t.handle); await call('POST', `/v1/leagues/${t.league_id}/messages`, t.handle, { body: `Good luck in week ${week}` }); }
    });
  }
  async function answerTrades() {
    const offers = await many(pool, `select o.id, u.handle from owner_trades o join leagues l on l.id = o.league_id join fantasy_teams t on t.id = o.counterparty_id join users u on u.id = t.user_id where l.season_id = $1 and o.status = 'proposed'`, [seasonId]);
    await each(offers, plan.atOnce, async o => { const s = styleOf(o.handle); if (s.votes) await call('POST', `/v1/trades/${o.id}/${yes(s.accept) ? 'accept' : 'reject'}`, o.handle); });
    const judges = await many(pool, `select o.id, u.handle from owner_trades o join leagues l on l.id = o.league_id join fantasy_teams t on t.league_id = l.id and t.id not in (o.proposer_id, o.counterparty_id) join users u on u.id = t.user_id
      where l.season_id = $1 and o.status = 'accepted' and o.veto_deadline > $2`, [seasonId, now]);
    await each(judges.filter(j => yes(styleOf(j.handle).veto)), plan.atOnce, j => call('POST', `/v1/trades/${j.id}/veto`, j.handle));
  }
  /** Some of the owners open the site, which asks for about this much on a visit. */
  async function visit(week: number) {
    const all = await teams();
    await each(all.filter(() => yes(plan.pages)), plan.atOnce, async t => {
      await Promise.all(['/v1/me', '/v1/me/notifications/count', '/v1/me/votes/count', `/v1/seasons/${seasonId}`, `/v1/seasons/${seasonId}/schedule?week=${week}`].map(p => call('GET', p, t.handle)));
      await Promise.all([`/v1/seasons/${seasonId}/standings`, `/v1/leagues/${t.league_id}`, `/v1/leagues/${t.league_id}/matchups?week=${week}`, `/v1/fantasy-teams/${t.id}`].map(p => call('GET', p, t.handle)));
    });
  }

  /** Whether the match PC plays this one: chosen by itself, or as the first of the season, of the middle week, or the final. */
  async function isReal(m: any, w: any, first: boolean) {
    const last = season.regular_weeks + season.playoff_rounds, moment = w.week_number === 1 && first ? 'opening' : w.week_number === Math.ceil(season.regular_weeks / 2) && first ? 'midseason' : w.week_number === last ? 'final' : null;
    // A moment becomes a chosen match once, so an admin can still take it off the list.
    if (moment) await pool.query(`update test_runs set real_sets = array_append(real_sets, $2::uuid), plan = jsonb_set(plan, '{moments}', (plan->'moments') - $3::text) where season_id = $1 and plan->'moments' ? $3::text and not $2::uuid = any(real_sets)`, [seasonId, m.id, moment]);
    return (await one(pool, 'select $2::uuid = any(real_sets) yes from test_runs where season_id = $1', [seasonId, m.id])).yes as boolean;
  }

  async function match(m: any, w: any, first: boolean) {
    const week = w.week_number as number;
    const min = (n: number) => new Date(+m.scheduled_at - n * MINUTE), votes = setting(season.config, 'gameDayVote.opensMinutesBefore'), locks = setting(season.config, 'gameDayVote.closesMinutesBefore');
    if (m.status === 'scheduled') {
      await at(min(votes), 'Open match votes');
      const big = plan.rush && first && (week === 1 || week === season.regular_weeks + season.playoff_rounds);
      // Everyone comes in the last two minutes before voting closes.
      if (big) { await at(new Date(+min(locks) - 2 * MINUTE), 'Open match votes'); await live('Run a match night at real speed', () => Promise.all([vote(m.id), visit(week)])); }
      else { await vote(m.id); await visit(week); }
    }
    await at(min(locks), 'Count votes and lock a match');
    await at(m.scheduled_at, 'Between matches');
    if (!await isReal(m, w, first)) return meter.time('Save a match', () => tx(pool, c => playMatch(c, m.id, now)));
    await save({ status: 'waiting', waiting: m.id, doing: `Waiting for the match PC to play ${m.away} at ${m.home}` });
    log(`waiting for ${m.away} at ${m.home}`);
    for (;;) {
      await check();
      // Taking it off the list while the run waits gives it a made-up result, unless a game has been played.
      const s = await one(pool, `select s.status, s.home_games_won + s.away_games_won games, s.id = any(r.real_sets) wanted from sets s join test_runs r on r.season_id = s.season_id where s.id = $1`, [m.id]);
      if (['complete', 'void'].includes(s.status)) break;
      if (!s.wanted && !await maybe(pool, 'select 1 from test_broadcasts where season_id = $1 and expires_at > now()', [seasonId])) { await tx(pool, c => playMatch(c, m.id, now)); break; }
      await new Promise(r => setTimeout(r, pollMs));
    }
    now = (await one(pool, 'select greatest(test_now, $2) t from seasons where id = $1', [seasonId, now])).t;
    await save({ status: 'running' });
  }

  async function finish(status: 'complete' | 'stopped' | 'failed', error?: string) {
    const problems = await audit(pool, seasonId), counts = await one(pool, `select (select count(*)::int from leagues where season_id = $1) leagues, (select count(distinct t.user_id)::int from fantasy_teams t join leagues l on l.id = t.league_id where l.season_id = $1) owners,
      (select count(*)::int from sets where season_id = $1 and status = 'complete') matches, (select count(*)::int from ballots b join vote_questions q on q.id = b.question_id join vote_windows w on w.id = q.window_id where w.season_id = $1) ballots,
      (select count(*)::int from owner_trades o join leagues l on l.id = o.league_id where l.season_id = $1 and o.status = 'completed') trades`, [seasonId]);
    const report = { ...meter.report(), ...counts, problems: problems.slice(0, 200), problemCount: problems.length, seconds: Math.round((Date.now() - started) / 1000), passed: status === 'complete' && !problems.length && !meter.failed && !meter.late.picks && !meter.late.votes, ...(error ? { error } : {}) };
    await save({ status, doing: status === 'complete' ? 'Finished' : status === 'stopped' ? 'Stopped' : 'Failed' });
    await pool.query('update test_runs set report = $2, wants = null where season_id = $1', [seasonId, report]);
    return report;
  }

  try {
    await pool.query(`update test_runs set status = 'running', wants = null, report = null, started_at = coalesce(started_at, now()) where season_id = $1`, [seasonId]);
    if (['setup', 'drafting'].includes(season.phase)) { await makeLeagues(); await draft(); }
    for (;;) {
      const w = await maybe(pool, 'select * from season_weeks where season_id = $1 and finalized_at is null order by week_number limit 1', [seasonId]);
      if (!w) break;
      const name = w.phase === 'regular' ? `Week ${w.week_number} of ${season.regular_weeks}` : `Playoff round ${w.week_number - season.regular_weeks}`;
      await doing(name);
      if (+now < +w.starts_at + 24 * HOUR) {
        await at(new Date(+w.starts_at + setting(season.config, 'weeklyVote.opensHoursAfter') * HOUR), 'Start a week');
        if (w.phase === 'regular') await vote(null);
        await manage(w.week_number);
        await at(new Date(+w.starts_at + 12 * HOUR), 'Between matches');
        await answerTrades();
      }
      const { played } = await one(pool, `select count(*)::int played from sets where week_id = $1 and status = 'complete'`, [w.id]);
      for (const [i, m] of (await many(pool, `select s.id, s.status, s.scheduled_at, h.name home, a.name away from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
        where s.week_id = $1 and s.kind <> 'exhibition' and s.status not in ('complete','void') order by s.scheduled_at, s.id`, [w.id])).entries()) await match(m, w, !played && !i);
      await at(new Date(Math.max(+w.ends_at, +now)), `Finish a week`);
      if (!await maybe(pool, 'select 1 from season_weeks where id = $1 and finalized_at is not null', [w.id])) throw new Error(`${name} did not finish`);
    }
    return await finish('complete');
  } catch (e: any) {
    if (e instanceof Stopped) return finish('stopped');
    log(e.stack ?? String(e));
    return finish('failed', e.message);
  }
}
