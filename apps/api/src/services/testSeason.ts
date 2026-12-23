// Test seasons: an admin jumps the season's own clock from one event to the next. Ordinary jumps get made-up results, so a whole
// season can be tried in minutes. A command-center rehearsal uses the same events but stops before each real game.

import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { HttpError, many, maybe, one, tx, type Db } from '../db.js';
import { mockGame } from '../sim/mockGame.js';
import { newSeason } from './tools.js';
import type { Editor } from './admin.js';
import { createLeague, joinLeague, makePick } from './fantasy.js';
import { describe, guide, snapshot, tell, type Entry } from './guide.js';
import { ingestGame } from './matches.js';
import { jobSettings } from './runner.js';
import { gameOn, nightOf, plus, showAt, showTimes, startsAt } from './show.js';
import { setting } from './settings.js';
import { answer, BOT, deals, lineups, NEW_RUN, order, OWNERS, pick, proposeMove, setStyle, steerMatch, steerShares, steerVote, vetoes, vote, type Run } from './testOwners.js';
import { currentWeek, seasonBegins } from './season.js';
import { tick } from './tick.js';

export interface SeasonEvent { at: Date; kind: 'draft' | 'pick' | 'season_start' | 'weekly_votes_open' | 'weekly_votes_close' | 'votes_open' | 'match' | 'trade' | 'week_end'
  | 'votes_in' | 'votes_last' | 'votes_close' | 'lineups' | 'deals' | 'answer' | 'vetoes'; text: string; id?: string }
const MINUTE = 60_000, HOUR = 60 * MINUTE;

async function testSeason(db: Db, id: string) {
  const s = await one(db, 'select * from seasons where id = $1', [id]);
  if (!s.test_now) throw new HttpError(409, 'not_a_test_season');
  return s;
}

/** Everything still to come that happens at a set time, soonest first. Things that are overdue count as now. */
export async function upcoming(db: Db, seasonId: string): Promise<SeasonEvent[]> {
  const s = await testSeason(db, seasonId), now: Date = s.test_now, out: SeasonEvent[] = [];
  const add = (at: Date, kind: SeasonEvent['kind'], text: string, id?: string) => out.push({ at: at > now ? at : now, kind, text, ...(id ? { id } : {}) });
  // Test owners only act for themselves in a guided season. What they do has a set time, so it happens once.
  const later = (at: Date, kind: SeasonEvent['kind'], text: string, id?: string) => { if (s.test_run && at > now) add(at, kind, text, id); };
  if (s.phase === 'complete') return [];
  if (['setup', 'drafting'].includes(s.phase)) {
    for (const l of await many(db, `select l.name, l.draft_at from leagues l where l.season_id = $1 and l.status = 'forming' and l.draft_at is not null and (l.manager or (select count(*) from fantasy_teams t where t.league_id = l.id) >= 2)`, [seasonId])) add(l.draft_at, 'draft', `Draft starts in ${l.name}`);
  }
  for (const d of await many(db, `select l.id, l.name, d.pick_deadline, d.pick_seconds, t.name team, u.auth_subject like 'test:%' test from drafts d join leagues l on l.id = d.league_id join draft_picks p on p.league_id = l.id and p.pick_number = d.current_pick
    join fantasy_teams t on t.id = p.fantasy_team_id join users u on u.id = t.user_id where l.season_id = $1 and d.status = 'live'`, [seasonId]))
    if (s.test_run && d.test) add(new Date(+d.pick_deadline - d.pick_seconds * 900), 'pick', `${d.team} picks in ${d.name}`, d.id);
    else add(d.pick_deadline, 'pick', `Time runs out for ${d.team} to pick in ${d.name}`);
  const weeks = await many(db, 'select * from season_weeks where season_id = $1 and finalized_at is null order by week_number', [seasonId]);
  const weekly = !s.config.manager && ['blindSwap', 'trades', 'rivals', 'music'].some(k => setting(s.config, `votes.${k}`));
  if (s.phase === 'drafting' && weeks[0]) add(await seasonBegins(db, s), 'season_start', 'The season starts');
  for (const w of weeks.slice(0, 2)) {
    if (weekly && w.phase === 'regular') {
      const opens = new Date(+w.starts_at + setting(s.config, 'weeklyVote.opensHoursAfter') * HOUR), closes = new Date(+w.ends_at - setting(s.config, 'weeklyVote.closesHoursBefore') * HOUR);
      if (opens > now) add(opens, 'weekly_votes_open', `Week ${w.week_number} votes open`);
      if (closes > now && +closes !== +w.ends_at) add(closes, 'weekly_votes_close', `Week ${w.week_number} votes close`);
      later(new Date(+opens + 12 * HOUR), 'votes_in', `Owners cast their week ${w.week_number} votes`);
      later(new Date(+closes - 6 * HOUR), 'votes_last', `The last week ${w.week_number} votes come in`);
    }
    if (w.phase === 'regular') {
      later(new Date(+w.starts_at + 9 * HOUR), 'lineups', `Owners set their week ${w.week_number} lineups`);
      later(new Date(+w.starts_at + 15 * HOUR), 'deals', 'Owners offer trades and claim free agents');
    }
    add(w.ends_at, 'week_end', w.phase === 'regular' ? `Week ${w.week_number} ends` : `Playoff round ${w.week_number - s.regular_weeks} ends`);
  }
  const votes = !s.config.manager && ['stageBan', 'stageProtect', 'itemFrequency'].some(k => setting(s.config, `votes.${k}`)), opensBefore = setting(s.config, 'gameDayVote.opensMinutesBefore') * MINUTE;
  for (const m of await many(db, `select s.id, s.scheduled_at, s.status, s.home_games_won + s.away_games_won games, h.name home, a.name away from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
    where s.season_id = $1 and s.kind <> 'exhibition' and s.status not in ('complete','void') order by s.scheduled_at limit 40`, [seasonId])) {
    const opens = new Date(+m.scheduled_at - opensBefore);
    if (votes && m.status === 'scheduled' && opens > now) add(opens, 'votes_open', `Votes open for ${m.away} at ${m.home}`);
    if (votes && ['scheduled', 'voting'].includes(m.status)) {
      const closes = new Date(+m.scheduled_at - setting(s.config, 'gameDayVote.closesMinutesBefore') * MINUTE), open = +closes - +opens, what = `${m.away} at ${m.home}`;
      later(new Date(+opens + Math.round(open / 3)), 'votes_in', `Owners vote on ${what}`, m.id);
      later(new Date(+opens + Math.round(open * 0.8)), 'votes_last', `The last votes come in for ${what}`, m.id);
      later(closes, 'votes_close', `Votes close for ${what}`, m.id);
    }
    add(m.scheduled_at, 'match', s.test_run ? `Game ${m.games + 1} of ${m.away} at ${m.home}` : `${m.away} at ${m.home}`, m.id);
  }
  for (const t of await many(db, `select o.veto_deadline, l.name from owner_trades o join leagues l on l.id = o.league_id where l.season_id = $1 and o.status = 'accepted' and o.veto_deadline > $2`, [seasonId, now])) add(t.veto_deadline, 'trade', `A trade in ${t.name} goes through`);
  if (s.test_run) {
    for (const t of await many(db, `select o.id, o.status, o.proposed_at, o.accepted_at, o.veto_deadline, l.name, c.name "to", u.auth_subject like 'test:%' test from owner_trades o join leagues l on l.id = o.league_id join fantasy_teams c on c.id = o.counterparty_id join users u on u.id = c.user_id
      where l.season_id = $1 and o.status in ('proposed','accepted')`, [seasonId])) {
      if (t.status === 'proposed' && t.test) later(new Date(+t.proposed_at + 3 * HOUR), 'answer', `${t.to} answers a trade offer in ${t.name}`, t.id);
      if (t.status === 'accepted' && +t.veto_deadline > +t.accepted_at) later(new Date((+t.accepted_at + +t.veto_deadline) / 2), 'vetoes', `Owners in ${t.name} look at a trade`, t.id);
    }
  }
  // A week ends after everything else that happens at that moment.
  return out.sort((a, b) => +a.at - +b.at || Number(a.kind === 'week_end') - Number(b.kind === 'week_end'));
}

/** Who has to win the next game for a steered match to end the way the admin chose. Unless it's a sweep, the other side takes every game it can first. */
function wantedWinner(steer: Run['matches'][string] | undefined, job: any, side: (team: string) => Array<{ level: number }>): 'home' | 'away' | null {
  if (!steer) return null;
  const strength = (team: string) => side(team).reduce((sum, f) => sum + f.level, 0);
  const winner = steer.winner === 'underdog' ? (strength('home') < strength('away') ? 'home' : 'away') : steer.winner, loser = winner === 'home' ? 'away' : 'home', lost = job.set.score[loser === 'home' ? 0 : 1];
  return !steer.sweep && lost < Math.ceil(job.set.bestOf / 2) - 1 ? loser : winner;
}

/** A locked match's next game, from the same settings the Melee runner would get: a stage, and a made-up result to record. */
async function nextGame(db: Db, setId: string) {
  const job = await jobSettings(db, setId), side = (team: string) => Object.values<any>(job.ports).filter(p => p.team === team).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
  const gameNumber = job.set.gamesPlayed.length + 1, stages = job.stagePoolByGame[gameNumber]!, make = (h = side('home'), a = side('away')) => mockGame(h, a, Math.random, { stocks: job.rules.stocks });
  const { run } = await one(db, 'select n.test_run run from sets s join seasons n on n.id = s.season_id where s.id = $1', [setId]), winner = wantedWinner(run?.matches[setId], job, side);
  let g = make();
  // A steered game is played again, with the winner stronger, until the right side wins.
  while (winner && g.winner !== winner) { const as = (team: 'home' | 'away') => side(team).map(f => ({ ...f, level: team === winner ? 9 : 5 })); g = make(as('home'), as('away')); }
  const result = (stageId: string) => ({ gameNumber, stageId, songId: job.songsByGame[gameNumber]?.[stageId]?.id, durationFrames: g.durationFrames, endReason: 'stocks' as const, lines: g.lines, events: g.events, source: 'mock' as const });
  return { number: gameNumber, stageId: stages[Math.floor(Math.random() * stages.length)] as string, seconds: Math.round(g.durationFrames / 60), result };
}

/** Plays the rest of a locked match at once, or one game of it. */
export async function playMatch(db: Db, setId: string, now: Date, oneGame = false) {
  for (;;) {
    const g = await nextGame(db, setId);
    if ((await ingestGame(db, setId, g.result(g.stageId), now)).setComplete || oneGame) return;
  }
}

type Part = { setId?: string; at: Date; text: string; act?: (db: Db) => Promise<unknown> };

/** The next thing that happens on the stream (show.ts decides what is on): the next screen, the votes closing, or a game starting or ending. */
async function nextPart(db: Db, seasonId: string, now: Date, rehearsal = false): Promise<Part | null> {
  const playing = await gameOn(db, seasonId), show = await showAt(db, now, seasonId);
  if (playing) {
    if (rehearsal) return { at: now, setId: playing.setId, text: 'Resume game' };
    const g = await nextGame(db, playing.setId);
    return { at: plus(playing.at, g.seconds), text: `Game ${playing.game} ends`, act: async c => {
      await c.query('update seasons set test_game = null where id = $1', [seasonId]);
      await ingestGame(c, playing.setId, g.result(playing.stageId as string), plus(playing.at, g.seconds));
    } };
  }
  if (!show || show.screen === 'wrapup') {
    const from = show?.until ?? now, first = (await nightOf(db, from, seasonId))[0];
    if (!first || show && first.id === show.night[0].id) return null;
    return { at: new Date(Math.max(+from, +plus(first.scheduled_at, -showTimes(first.config).opening))), text: 'The stream opens' };
  }
  const { screen, set, until } = show;
  if (screen === 'opening') return { at: plus(set.scheduled_at, -showTimes(set.config).pregame), text: 'Pregame' };
  if (screen === 'postgame') return { at: until!, text: show.night.some(s => !['complete', 'void'].includes(s.status)) ? 'The next pregame' : 'Wrap-up' };
  if (screen === 'pregame' && !['locked','live'].includes(set.status)) {
    const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]), closes = plus(set.scheduled_at, -60 * setting(config, 'gameDayVote.closesMinutesBefore'));
    return { at: closes, text: config.manager ? 'The match locks' : 'Votes close' };
  }
  const at = screen === 'break' ? until! : await startsAt(db, set);
  if (rehearsal) return { at, setId: set.id, text: 'Play game' };
  const g = await nextGame(db, set.id);
  return { at, text: `Game ${g.number} starts`, act: c => c.query('update seasons set test_game = $2 where id = $1', [seasonId, { setId: set.id, game: g.number, stageId: g.stageId, startedAt: at > now ? at : now }]) };
}

/** Moves to the next part of the stream. Anything else the season has to do first happens on the way, such as votes opening. */
async function jumpShow(pool: pg.Pool, seasonId: string, budget: number) {
  const started = Date.now(), happened: Array<{ at: Date; text: string }> = [];
  for (let last = '', repeats = 0; ;) {
    const { test_now: now } = await testSeason(pool, seasonId), part = await nextPart(pool, seasonId, now);
    const event = (await upcoming(pool, seasonId)).find(e => e.kind !== 'match');
    if (!part && !event) return { done: true, happened };
    if (event && (!part || event.at < part.at)) {
      const key = `${+event.at} ${event.text}`;
      repeats = key === last ? repeats + 1 : 0;
      if (repeats > 2) throw new HttpError(500, 'event_is_stuck', event.text);
      last = key;
      await step(pool, seasonId, event, false);
      happened.push({ at: event.at, text: event.text });
      if (Date.now() - started > budget) return { done: false, happened };
      continue;
    }
    const at = part!.at > now ? part!.at : now;
    await pool.query('update seasons set test_now = $2 where id = $1', [seasonId, at]);
    await tick(pool, at, () => {}, seasonId);
    if (part!.act) await tx(pool, c => part!.act!(c));
    happened.push({ at, text: part!.text });
    return { done: true, happened };
  }
}

/** Test owners pick at once, up to the next real person's turn. */
export async function testOwnersPick(pool: pg.Pool, seasonId: string, now: Date) {
  if ((await testSeason(pool, seasonId)).test_run) return; // a guided season shows each pick
  for (;;) {
    const due = await maybe(pool, `select d.league_id from drafts d join leagues l on l.id = d.league_id join draft_picks p on p.league_id = l.id and p.pick_number = d.current_pick
      join fantasy_teams t on t.id = p.fantasy_team_id join users u on u.id = t.user_id where l.season_id = $1 and d.status = 'live' and ${BOT} limit 1`, [seasonId]);
    if (!due) return;
    await tx(pool, c => makePick(c, null, due.league_id, null, now));
  }
}

/** `play` is off while stepping through a show, which plays matches game by game. */
async function step(pool: pg.Pool, seasonId: string, event: SeasonEvent, play = true, oneGame = false) {
  const now = event.at, { test_run: steered } = await testSeason(pool, seasonId);
  // Everything the test owners do at this moment. It's looked up before the clock moves, because then it's no longer to come.
  const acts = steered ? (await upcoming(pool, seasonId)).filter(e => +e.at === +now && ['votes_in', 'votes_last', 'lineups', 'deals', 'answer', 'vetoes'].includes(e.kind)) : [];
  await pool.query('update seasons set test_now = $2 where id = $1', [seasonId, now]);
  const run = () => tick(pool, now, () => {}, seasonId);
  await run();
  if (play) await pool.query('update seasons set test_game = null where id = $1', [seasonId]);
  for (const a of acts) await act(pool, seasonId, steered, a);
  if (event.kind === 'pick' && event.id) await pick(pool, event.id, now);
  const due = play ? await many(pool, `select id from sets where season_id = $1 and status in ('locked','live') and scheduled_at <= $2 order by scheduled_at, id ${oneGame ? 'limit 1' : ''}`, [seasonId, now]) : [];
  for (const m of due) await tx(pool, c => playMatch(c, m.id, now, oneGame));
  if (due.length) await run(); // settle predictions and, if that was the last match of a week that is over, finish the week
  await testOwnersPick(pool, seasonId, now);
}

/** What the test owners of a guided season do at one moment. */
async function act(pool: pg.Pool, seasonId: string, run: Run, e: SeasonEvent) {
  const { week_number: week } = await currentWeek(pool, seasonId, e.at);
  if (e.kind === 'votes_in' || e.kind === 'votes_last') {
    const n = await vote(pool, seasonId, run, e.at, e.id ?? null, e.kind === 'votes_last');
    note(seasonId, e.text, n ? `${n} test owner${n === 1 ? '' : 's'} voted.` : 'None of the test owners voted this time.');
  }
  if (e.kind === 'lineups') { note(seasonId, e.text); await lineups(pool, seasonId, run, week, e.at); for (const kind of ['fighter', 'item', 'item'] as const) await proposeMove(pool, seasonId, run, e.at, kind); }
  if (e.kind === 'deals') await deals(pool, seasonId, run, e.at);
  if (e.kind === 'answer') await answer(pool, run, e.id!, e.at);
  if (e.kind === 'vetoes') { const n = await vetoes(pool, run, e.id!, e.at); note(seasonId, e.text, n ? `${n} voted to veto it.` : 'Nobody voted to veto it.'); }
}

const notes = new Map<string, Entry[]>(); // what test owners did that doesn't show in the standings, rosters or results
const note = (seasonId: string, text: string, why?: string) => notes.set(seasonId, [...(notes.get(seasonId) ?? []), { kind: 'owners', text, why }]);

const running = new Set<string>();
const seen = new Map<string, Map<string, string>>(); // what each guided season looked like when its story was last told

/** Writes down what changed in a guided season since the last time. Changes people made on the site in between are told too. */
async function story(pool: pg.Pool, seasonId: string) {
  const s = await testSeason(pool, seasonId);
  if (!s.test_run) return [];
  const before = seen.get(seasonId), after = await snapshot(pool, seasonId);
  seen.set(seasonId, after);
  if (!before) return [];
  const entries = [...(notes.get(seasonId) ?? []), ...await describe(pool, seasonId, s.test_run, before, after)];
  notes.delete(seasonId);
  await tell(pool, seasonId, s.test_now, entries);
  // A season in minutes means hundreds of alerts. They stay in the inbox, but don't count as new next to real ones.
  await pool.query(`update notifications set read_at = now() where read_at is null and (data->>'leagueId' in (select id::text from leagues where season_id = $1) or data->>'windowId' in (select id::text from vote_windows where season_id = $1))`, [seasonId]);
  return entries.map(e => ({ at: s.test_now as Date, text: e.text }));
}

/** Skip off-air gaps. On air, progress by elapsed seconds or to just the next cue.
 * The PC waits for a real replay at a game boundary; no mock game is generated. It gets a game `lead` seconds before its cue, to launch it in time. */
export async function advanceShow(pool: pg.Pool, seasonId: string, elapsed: number, skip: boolean, lead = 0) {
  if (running.has(seasonId)) throw new HttpError(409, 'already_jumping');
  running.add(seasonId);
  try {
    const started = Date.now();
    for (;;) {
      const s = await testSeason(pool, seasonId), now: Date = s.test_now;
      if (s.paused_at) throw new HttpError(409, 'season_paused');
      const show = await showAt(pool, now, seasonId);
      const part = show?.screen === 'wrapup'
        ? { at: show.until!, text: 'End of show', setId: undefined }
        : await nextPart(pool, seasonId, now, true);
      const event = (await upcoming(pool, seasonId)).find(e => e.kind !== 'match');
      if (!part && !event) return { finished: true };
      // An early finish can leave a long gap before the next five-minute pregame.
      const from = show?.screen === 'pregame' ? Math.max(+now, +plus(show.set.scheduled_at, -showTimes(show.set.config).pregame)) : +now;
      const limit = !show || skip ? Infinity : from + elapsed * 1000;
      if (event && (!part || event.at < part.at) && +event.at <= limit) {
        await step(pool, seasonId, event, false);
        if (Date.now() - started > 2500) return { label: event.text, seeking: true };
        elapsed = Math.max(0, (limit - +event.at) / 1000);
        continue;
      }
      if (!part) return { finished: true };
      // Not before what still has to happen first, such as votes closing.
      const early = part.setId && !(event && event.at < part.at), due = +part.at - (early ? lead * 1000 : 0), at = new Date(Math.max(+now, Math.min(due, limit)));
      if (+at !== +now || (part.setId && +at >= due)) {
        await pool.query('update seasons set test_now=$2 where id=$1 and test_now is not null', [seasonId, at]);
        await tick(pool, at, () => {}, seasonId);
      }
      if (+at >= due && part.setId) return { setId: part.setId, label: part.text, now: at, startsIn: Math.max(0, (+part.at - +at) / 1000) };
      const next = await showAt(pool, at, seasonId);
      const label = next?.screen === 'pregame' && next.set.status === 'locked' ? next.set.config.manager ? 'Pregame · locked' : 'Pregame · votes closed' : next?.screen;
      return { now: at, label: label ?? 'Between shows', onAir: !!next };
    }
  } finally { running.delete(seasonId); }
}
export type JumpTo = 'next' | 'wait' | 'season' | 'show' | 'week' | 'playoffs' | 'end';

/**
 * Jumps to the next event, to the next part of the stream ('show'), or on through the events to the end of the week, the playoffs or the end of the season. Long jumps
 * stop after `budget` milliseconds with `done: false`, and the caller asks again.
 */
export async function jump(pool: pg.Pool, seasonId: string, to: JumpTo, budget = 4000, seconds = 0) {
  if (!['next', 'wait', 'season', 'show', 'week', 'playoffs', 'end'].includes(to)) throw new HttpError(400, 'bad_jump');
  const guided = !!(await testSeason(pool, seasonId)).test_run;
  if ((await testSeason(pool, seasonId)).paused_at) throw new HttpError(409, 'season_paused');
  if (running.has(seasonId)) throw new HttpError(409, 'already_jumping');
  running.add(seasonId);
  const started = Date.now(), happened: Array<{ at: Date; text: string }> = [];
  let last = '', repeats = 0;
  try {
    if (await maybe(pool, 'select 1 from test_broadcasts where season_id=$1 and expires_at>now()', [seasonId]))
      throw new HttpError(409, 'rehearsal_active', 'Use the command center while a rehearsal is running');
    if (await maybe(pool, "select 1 from test_runs where season_id=$1 and status in ('running','waiting','paused') and updated_at > now() - interval '30 seconds'", [seasonId]))
      throw new HttpError(409, 'run_is_on');
    if (guided) await story(pool, seasonId);
    if (to === 'show') { const r = await jumpShow(pool, seasonId, budget); await story(pool, seasonId); return r; }
    if (to === 'wait') return await wait(pool, seasonId, seconds);
    for (;;) {
      // Nobody can vote in the middle of a long jump, so it doesn't stop for votes that open.
      const event = (await upcoming(pool, seasonId)).find(e => guided || to === 'next' || !['votes_open', 'weekly_votes_open'].includes(e.kind));
      if (!event) return { done: true, happened };
      // An event that doesn't go away would be jumped to forever.
      const key = `${+event.at} ${event.text}`;
      repeats = key === last ? repeats + 1 : 0;
      if (repeats > 2) throw new HttpError(500, 'event_is_stuck', event.text);
      last = key;
      await step(pool, seasonId, event, true, guided && to === 'next');
      const told = await story(pool, seasonId);
      happened.push(...(told.length ? told : [{ at: event.at, text: event.text }]));
      const { phase } = await one(pool, 'select phase from seasons where id = $1', [seasonId]);
      if (to === 'next' || phase === 'complete' || (to === 'week' && event.kind === 'week_end') || (to === 'playoffs' && phase === 'playoffs') || (to === 'season' && !['setup', 'drafting'].includes(phase))) return { done: true, happened };
      if (Date.now() - started > budget) return { done: false, happened };
    }
  } finally {
    running.delete(seasonId);
  }
}

/** Moves the clock on without reaching the next event, so a guided season can run at a steady speed. */
async function wait(pool: pg.Pool, seasonId: string, seconds: number) {
  if (!(seconds > 0 && seconds <= 7 * 86_400)) throw new HttpError(400, 'bad_wait');
  const { test_now: now } = await testSeason(pool, seasonId), [event] = await upcoming(pool, seasonId), to = plus(now, Math.floor(seconds));
  if (event && to >= event.at) return { done: true, happened: [] };
  await pool.query('update seasons set test_now = $2 where id = $1', [seasonId, to]);
  return { done: true, happened: [] };
}

const testOwner = (db: Db, name: string) => one(db, `insert into users (auth_subject, handle, display_name, email_verified) values ($1,$2,$3,true) on conflict (auth_subject) do update set display_name = excluded.display_name returning id`,
  [`test:${name.toLowerCase()}`, `test_${name.toLowerCase()}_${randomBytes(2).toString('hex')}`, name]);

/** Makes a test season with several leagues, ready to draft. Test owners are dealt out in turn, so some of them are in two leagues. */
export async function startGuided(db: Db, by: Editor, input: any) {
  const leagues: Array<{ name?: string; teams: number; you?: boolean }> = input.leagues;
  if (!Array.isArray(leagues) || !leagues.length || leagues.length > 6 || !leagues.every(l => Number.isInteger(l?.teams) && l.teams >= 2 && l.teams <= 12)) throw new HttpError(400, 'bad_league_size');
  if (leagues.some(l => l.you) && !by.id) throw new HttpError(400, 'sign_in_first');
  const { id } = await newSeason(db, by, { name: input.name || 'Guided test', fromSeason: input.fromSeason, test: true, regularWeeks: input.weeks ?? 6 });
  await db.query('update seasons set test_run = $2 where id = $1', [id, NEW_RUN]);
  const { test_now: now } = await testSeason(db, id);
  let dealt = 0;
  for (const [i, l] of leagues.entries()) {
    const names = Array.from({ length: l.teams - (l.you ? 1 : 0) }, (_, k) => OWNERS[(dealt + k) % OWNERS.length]!), users: Array<{ id: string; team: string }> = l.you ? [{ id: by.id!, team: 'Your team' }] : [];
    dealt += Math.max(1, names.length - 2); // the next league starts with the last two of these
    for (const name of names) users.push({ id: (await testOwner(db, name)).id, team: `${name}’s team` });
    const league = await createLeague(db, users[0]!.id, { seasonId: id, name: l.name || `League ${i + 1}`, visibility: 'public', maxTeams: l.teams, draftAt: new Date(+now + (10 + 60 * i) * MINUTE).toISOString(), teamName: users[0]!.team });
    for (const u of users.slice(1)) await joinLeague(db, u.id, league.id, u.team);
  }
  return { id };
}

async function guided(db: Db, seasonId: string) {
  const s = await testSeason(db, seasonId);
  if (!s.test_run) throw new HttpError(409, 'not_guided');
  return s as { test_run: Run; test_now: Date };
}

export async function guideView(pool: pg.Pool, seasonId: string, userId: string | null) {
  await guided(pool, seasonId);
  if (!running.has(seasonId)) await story(pool, seasonId); // tells what people did on the site since the last step
  return guide(pool, seasonId, userId, (await upcoming(pool, seasonId))[0] ?? null);
}

/** Everything an admin can steer in a guided season. */
export async function steer(pool: pg.Pool, seasonId: string, input: any) {
  if (running.has(seasonId)) throw new HttpError(409, 'already_jumping');
  running.add(seasonId);
  try {
    const { test_run: run, test_now: now } = await guided(pool, seasonId);
    await story(pool, seasonId);
    const r = input.questionId ? await tx(pool, c => steerVote(c, seasonId, input.questionId, { totals: input.totals, result: input.result }, now))
      : input.windowId ? await tx(pool, c => steerShares(c, seasonId, input.windowId, input.userId, input.shares))
      : input.setId ? await tx(pool, c => steerMatch(c, seasonId, input.setId, input.winner, input.sweep))
      : input.style ? await tx(pool, c => setStyle(c, seasonId, input.userId, input.style)) : await order(pool, seasonId, run, input, now);
    await story(pool, seasonId);
    return r;
  } finally { running.delete(seasonId); }
}

/** Fills every league that is waiting for its draft with test owners, who pick for themselves. */
export async function fillLeagues(db: Db, seasonId: string) {
  await testSeason(db, seasonId);
  let added = 0;
  for (const l of await many(db, `select l.*, (select count(*)::int from fantasy_teams t where t.league_id = l.id) teams from leagues l where l.season_id = $1 and l.status = 'forming'`, [seasonId])) {
    for (const name of OWNERS) {
      if (l.teams >= l.max_teams) break;
      const u = await testOwner(db, name);
      if (await maybe(db, 'select 1 from fantasy_teams where league_id = $1 and user_id = $2', [l.id, u.id])) continue;
      await joinLeague(db, u.id, l.id, `${name}’s team`, l.invite_code);
      l.teams++;
      added++;
    }
  }
  if (!added) throw new HttpError(409, 'no_open_league');
  return { added };
}

export async function testView(db: Db, seasonId: string) {
  const s = await testSeason(db, seasonId);
  const { played, left } = await one(db, `select count(*) filter (where status = 'complete')::int played, count(*) filter (where status not in ('complete','void'))::int as left from sets where season_id = $1`, [seasonId]);
  const { open } = await one(db, `select count(*)::int as open from vote_windows where season_id = $1 and status = 'open'`, [seasonId]);
  return { now: s.test_now, phase: s.phase, played, left, openVotes: open, guided: !!s.test_run, upcoming: (await upcoming(db, seasonId)).slice(0, 6) };
}
