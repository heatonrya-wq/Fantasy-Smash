// Test seasons: an admin jumps the season's own clock from one event to the next. Ordinary jumps get made-up results, so a whole
// season can be tried in minutes. A command-center rehearsal uses the same events but stops before each real game.

import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { HttpError, many, maybe, one, tx, type Db } from '../db.js';
import { mockGame } from '../sim/mockGame.js';
import { joinLeague, makePick } from './fantasy.js';
import { ingestGame } from './matches.js';
import { jobSettings } from './runner.js';
import { gameOn, nightOf, plus, SHOW, showAt, startsAt } from './show.js';
import { setting } from './settings.js';
import { tick } from './tick.js';

export interface SeasonEvent { at: Date; kind: 'draft' | 'pick' | 'season_start' | 'weekly_votes_open' | 'weekly_votes_close' | 'votes_open' | 'match' | 'trade' | 'week_end'; text: string }
const MINUTE = 60_000, HOUR = 60 * MINUTE;
const BOT = `u.auth_subject like 'test:%'`;

async function testSeason(db: Db, id: string) {
  const s = await one(db, 'select * from seasons where id = $1', [id]);
  if (!s.test_now) throw new HttpError(409, 'not_a_test_season');
  return s;
}

/** Everything still to come that happens at a set time, soonest first. Things that are overdue count as now. */
export async function upcoming(db: Db, seasonId: string): Promise<SeasonEvent[]> {
  const s = await testSeason(db, seasonId), now: Date = s.test_now, out: SeasonEvent[] = [];
  const add = (at: Date, kind: SeasonEvent['kind'], text: string) => out.push({ at: at > now ? at : now, kind, text });
  if (s.phase === 'complete') return [];
  if (['setup', 'drafting'].includes(s.phase)) {
    for (const l of await many(db, `select l.name, l.draft_at from leagues l where l.season_id = $1 and l.status = 'forming' and l.draft_at is not null and (select count(*) from fantasy_teams t where t.league_id = l.id) >= 2`, [seasonId])) add(l.draft_at, 'draft', `Draft starts in ${l.name}`);
  }
  for (const d of await many(db, `select l.name, d.pick_deadline, t.name team from drafts d join leagues l on l.id = d.league_id join draft_picks p on p.league_id = l.id and p.pick_number = d.current_pick
    join fantasy_teams t on t.id = p.fantasy_team_id where l.season_id = $1 and d.status = 'live'`, [seasonId])) add(d.pick_deadline, 'pick', `Time runs out for ${d.team} to pick in ${d.name}`);
  const weeks = await many(db, 'select * from season_weeks where season_id = $1 and finalized_at is null order by week_number', [seasonId]);
  const weekly = ['blindSwap', 'trades', 'rivals'].some(k => setting(s.config, `votes.${k}`));
  if (s.phase === 'drafting' && weeks[0]) add(weeks[0].starts_at, 'season_start', 'The season starts');
  for (const w of weeks.slice(0, 2)) {
    if (weekly && w.phase === 'regular') {
      const opens = new Date(+w.starts_at + setting(s.config, 'weeklyVote.opensHoursAfter') * HOUR), closes = new Date(+w.ends_at - setting(s.config, 'weeklyVote.closesHoursBefore') * HOUR);
      if (opens > now) add(opens, 'weekly_votes_open', `Week ${w.week_number} votes open`);
      if (closes > now && +closes !== +w.ends_at) add(closes, 'weekly_votes_close', `Week ${w.week_number} votes close`);
    }
    add(w.ends_at, 'week_end', w.phase === 'regular' ? `Week ${w.week_number} ends` : `Playoff round ${w.week_number - s.regular_weeks} ends`);
  }
  const votes = ['stageBan', 'stageProtect', 'itemFrequency'].some(k => setting(s.config, `votes.${k}`)), opensBefore = setting(s.config, 'gameDayVote.opensMinutesBefore') * MINUTE;
  for (const m of await many(db, `select s.scheduled_at, s.status, h.name home, a.name away from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
    where s.season_id = $1 and s.kind <> 'exhibition' and s.status not in ('complete','void') order by s.scheduled_at limit 40`, [seasonId])) {
    const opens = new Date(+m.scheduled_at - opensBefore);
    if (votes && m.status === 'scheduled' && opens > now) add(opens, 'votes_open', `Votes open for ${m.away} at ${m.home}`);
    add(m.scheduled_at, 'match', `${m.away} at ${m.home}`);
  }
  for (const t of await many(db, `select o.veto_deadline, l.name from owner_trades o join leagues l on l.id = o.league_id where l.season_id = $1 and o.status = 'accepted' and o.veto_deadline > $2`, [seasonId, now])) add(t.veto_deadline, 'trade', `A trade in ${t.name} goes through`);
  // A week ends after everything else that happens at that moment.
  return out.sort((a, b) => +a.at - +b.at || Number(a.kind === 'week_end') - Number(b.kind === 'week_end'));
}

/** A locked match's next game, from the same settings the Melee runner would get: a stage, and a made-up result to record. */
async function nextGame(db: Db, setId: string) {
  const job = await jobSettings(db, setId), side = (team: string) => Object.values<any>(job.ports).filter(p => p.team === team).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
  const gameNumber = job.set.gamesPlayed.length + 1, stages = job.stagePoolByGame[gameNumber]!, g = mockGame(side('home'), side('away'), Math.random, { stocks: job.rules.stocks });
  const result = (stageId: string) => ({ gameNumber, stageId, durationFrames: g.durationFrames, endReason: 'stocks' as const, lines: g.lines, events: g.events, source: 'mock' as const });
  return { number: gameNumber, stageId: stages[Math.floor(Math.random() * stages.length)] as string, seconds: Math.round(g.durationFrames / 60), result };
}

/** Plays the rest of a locked match at once. */
async function playMatch(db: Db, setId: string, now: Date) {
  for (;;) {
    const g = await nextGame(db, setId);
    if ((await ingestGame(db, setId, g.result(g.stageId), now)).setComplete) return;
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
    return { at: new Date(Math.max(+from, +plus(first.scheduled_at, -SHOW.opening))), text: 'The stream opens' };
  }
  const { screen, set, until } = show;
  if (screen === 'opening') return { at: plus(set.scheduled_at, -SHOW.pregame), text: 'Pregame' };
  if (screen === 'postgame') return { at: until!, text: show.night.some(s => !['complete', 'void'].includes(s.status)) ? 'The next pregame' : 'Wrap-up' };
  if (screen === 'pregame' && !['locked','live'].includes(set.status)) {
    const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]), closes = plus(set.scheduled_at, -60 * setting(config, 'gameDayVote.closesMinutesBefore'));
    return { at: closes, text: 'Votes close' };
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
  for (;;) {
    const due = await maybe(pool, `select d.league_id from drafts d join leagues l on l.id = d.league_id join draft_picks p on p.league_id = l.id and p.pick_number = d.current_pick
      join fantasy_teams t on t.id = p.fantasy_team_id join users u on u.id = t.user_id where l.season_id = $1 and d.status = 'live' and ${BOT} limit 1`, [seasonId]);
    if (!due) return;
    await tx(pool, c => makePick(c, null, due.league_id, null, now));
  }
}

/** `play` is off while stepping through a show, which plays matches game by game. */
async function step(pool: pg.Pool, seasonId: string, event: SeasonEvent, play = true) {
  const now = event.at;
  await pool.query('update seasons set test_now = $2 where id = $1', [seasonId, now]);
  const run = () => tick(pool, now, () => {}, seasonId);
  await run();
  if (play) await pool.query('update seasons set test_game = null where id = $1', [seasonId]);
  const due = play ? await many(pool, `select id from sets where season_id = $1 and status in ('locked','live') and scheduled_at <= $2 order by scheduled_at`, [seasonId, now]) : [];
  for (const m of due) await tx(pool, c => playMatch(c, m.id, now));
  if (due.length) await run(); // settle predictions and, if that was the last match of a week that is over, finish the week
  await testOwnersPick(pool, seasonId, now);
}

const running = new Set<string>();

/** Skip off-air gaps. On air, progress by elapsed seconds or to just the next cue.
 * The PC waits for a real replay at a game boundary; no mock game is generated. */
export async function advanceShow(pool: pg.Pool, seasonId: string, elapsed: number, skip: boolean) {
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
      const from = show?.screen === 'pregame' ? Math.max(+now, +plus(show.set.scheduled_at, -SHOW.pregame)) : +now;
      const limit = !show || skip ? Infinity : from + elapsed * 1000;
      if (event && (!part || event.at < part.at) && +event.at <= limit) {
        await step(pool, seasonId, event, false);
        if (Date.now() - started > 2500) return { label: event.text, seeking: true };
        elapsed = Math.max(0, (limit - +event.at) / 1000);
        continue;
      }
      if (!part) return { finished: true };
      const at = new Date(Math.max(+now, Math.min(+part.at, limit)));
      if (+at !== +now || (part.setId && +at >= +part.at)) {
        await pool.query('update seasons set test_now=$2 where id=$1 and test_now is not null', [seasonId, at]);
        await tick(pool, at, () => {}, seasonId);
      }
      if (+at >= +part.at && part.setId) return { setId: part.setId, label: part.text, now: at };
      const next = await showAt(pool, at, seasonId);
      const label = next?.screen === 'pregame' && next.set.status === 'locked' ? 'Pregame · votes closed' : next?.screen;
      return { now: at, label: label ?? 'Between shows', onAir: !!next };
    }
  } finally { running.delete(seasonId); }
}
export type JumpTo = 'next' | 'show' | 'week' | 'playoffs' | 'end';

/**
 * Jumps to the next event, to the next part of the stream ('show'), or on through the events to the end of the week, the playoffs or the end of the season. Long jumps
 * stop after `budget` milliseconds with `done: false`, and the caller asks again.
 */
export async function jump(pool: pg.Pool, seasonId: string, to: JumpTo, budget = 4000) {
  if (!['next', 'show', 'week', 'playoffs', 'end'].includes(to)) throw new HttpError(400, 'bad_jump');
  if ((await testSeason(pool, seasonId)).paused_at) throw new HttpError(409, 'season_paused');
  if (running.has(seasonId)) throw new HttpError(409, 'already_jumping');
  running.add(seasonId);
  const started = Date.now(), happened: Array<{ at: Date; text: string }> = [];
  let last = '', repeats = 0;
  try {
    if (await maybe(pool, 'select 1 from test_broadcasts where season_id=$1 and expires_at>now()', [seasonId]))
      throw new HttpError(409, 'rehearsal_active', 'Use the command center while a rehearsal is running');
    if (to === 'show') return await jumpShow(pool, seasonId, budget);
    for (;;) {
      // Nobody can vote in the middle of a long jump, so it doesn't stop for votes that open.
      const event = (await upcoming(pool, seasonId)).find(e => to === 'next' || !['votes_open', 'weekly_votes_open'].includes(e.kind));
      if (!event) return { done: true, happened };
      // An event that doesn't go away would be jumped to forever.
      const key = `${+event.at} ${event.text}`;
      repeats = key === last ? repeats + 1 : 0;
      if (repeats > 2) throw new HttpError(500, 'event_is_stuck', event.text);
      last = key;
      await step(pool, seasonId, event);
      happened.push({ at: event.at, text: event.text });
      const { phase } = await one(pool, 'select phase from seasons where id = $1', [seasonId]);
      if (to === 'next' || phase === 'complete' || (to === 'week' && event.kind === 'week_end') || (to === 'playoffs' && phase === 'playoffs')) return { done: true, happened };
      if (Date.now() - started > budget) return { done: false, happened };
    }
  } finally {
    running.delete(seasonId);
  }
}

const OWNERS = ['Ace', 'Bolt', 'Cleo', 'Dash', 'Echo', 'Fern', 'Gus', 'Hazel', 'Iris', 'Jinx', 'Koda', 'Luna'];

/** Fills every league that is waiting for its draft with test owners, who pick for themselves. */
export async function fillLeagues(db: Db, seasonId: string) {
  await testSeason(db, seasonId);
  let added = 0;
  for (const l of await many(db, `select l.*, (select count(*)::int from fantasy_teams t where t.league_id = l.id) teams from leagues l where l.season_id = $1 and l.status = 'forming'`, [seasonId])) {
    for (const name of OWNERS) {
      if (l.teams >= l.max_teams) break;
      const u = await one(db, `insert into users (auth_subject, handle, display_name, email_verified) values ($1,$2,$3,true) on conflict (auth_subject) do update set display_name = excluded.display_name returning id`,
        [`test:${name.toLowerCase()}`, `test_${name.toLowerCase()}_${randomBytes(2).toString('hex')}`, name]);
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
  return { now: s.test_now, phase: s.phase, played, left, openVotes: open, upcoming: (await upcoming(db, seasonId)).slice(0, 6) };
}
