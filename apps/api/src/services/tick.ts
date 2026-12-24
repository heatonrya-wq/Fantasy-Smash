// Time-driven state machine. The worker calls tick(now) every ~30 s; every step is idempotent,
// so a missed or repeated tick never double-applies anything. Tests drive it with a fake clock.

import type pg from 'pg';
import { many, maybe, one, tx, type Db } from '../db.js';
import { createPlayoffRound, lockSettings, snapshotStandings, teamChemistry } from './matches.js';
import { claimsDue, completeTrade, finishByNow, finalizeLeagueWeek, runWaivers, scheduleFantasyPlayoffs, tickDrafts } from './fantasy.js';
import { talkAfterMatches } from './aiTalk.js';
import { computerOffers } from './managerComputers.js';
import { dropClaims, runClaims } from './managerTrades.js';
import { applyWeekly, closeWindow, openGameDayWindows, openWeeklyWindows } from './votes.js';
import { queueSetJob, requeueStale } from './runner.js';
import { seasonBegins } from './season.js';
import { setting } from './settings.js';

const HOUR = 3_600_000;

/** Test seasons keep their own time, so the normal loop skips them. `only` runs a single test season instead. */
export async function tick(pool: pg.Pool, now: Date, log: (m: string) => void = () => {}, only: string | null = null) {
  const mine = (n: number) => `(case when $${n}::uuid is null then se.test_now is null else se.id = $${n}::uuid end)`;
  await tickDrafts(pool, now, log, only);
  const seasons = await many(pool, `select * from seasons se where phase in ('drafting','regular','playoffs') and paused_at is null and ${mine(1)}`, [only]);
  for (const season of seasons) {
    const cfg = season.config;
    const weeks = await many(pool, 'select * from season_weeks where season_id = $1 order by week_number', [season.id]);
    if (season.phase === 'drafting' && now >= await seasonBegins(pool, season)) {
      if (season.mode === 'manager') await tx(pool, c => finishByNow(c, season.id, now)); // the week is played with teams
      await pool.query(`update seasons set phase = 'regular' where id = $1`, [season.id]);
      log(`season ${season.number} started`);
    }
    // Weekly windows open when the week starts and close when it ends.
    for (const w of weeks.filter(w => w.phase === 'regular' && now >= w.starts_at && now < w.ends_at)) {
      const opens = new Date(+w.starts_at + setting(cfg, 'weeklyVote.opensHoursAfter') * HOUR), closes = new Date(+w.ends_at - setting(cfg, 'weeklyVote.closesHoursBefore') * HOUR);
      if (now < opens || now >= closes) continue;
      const opened = await tx(pool, c => openWeeklyWindows(c, season.id, w.week_number, opens, closes));
      if (opened.length) log(`opened ${opened.length} weekly windows for week ${w.week_number}`);
    }
    // Game-day windows.
    const due = await many(pool, `select id from sets where season_id = $1 and status = 'scheduled' and kind <> 'exhibition'
      and scheduled_at - make_interval(mins => $2) <= $3 and scheduled_at - make_interval(mins => $4) > $3`,
      [season.id, cfg.gameDayVote.opensMinutesBefore, now, cfg.gameDayVote.closesMinutesBefore]);
    for (const s of due) if ((await tx(pool, c => openGameDayWindows(c, s.id, now))).length) log(`votes open for set ${s.id}`);
  }
  // Close any window whose time is up.
  for (const w of await many(pool, `select w.id from vote_windows w join seasons se on se.id = w.season_id where w.status = 'open' and w.closes_at <= $1 and ${mine(2)}`, [now, only])) {
    await tx(pool, c => closeWindow(c, w.id));
  }
  // Lock settings at the countdown and queue the runner.
  const lockDue = `select s.id from sets s join seasons se on se.id = s.season_id where s.status in ('scheduled','voting')
    and se.paused_at is null and s.kind <> 'exhibition' and s.scheduled_at - make_interval(mins => (se.config->'gameDayVote'->>'closesMinutesBefore')::int) <= $1 and ${mine(2)}`;
  for (const s of await many(pool, `${lockDue} order by s.scheduled_at`, [now, only])) {
    const locked = await tx(pool, async c => {
      // An admin may have just moved or cancelled this match, so look again once no edit is being saved.
      await c.query('select 1 from seasons where id = (select season_id from sets where id = $1) for share', [s.id]);
      if (!await maybe(c, `${lockDue} and s.id = $3`, [now, only, s.id])) return false;
      await lockSettings(c, s.id, now);
      if (!only) await queueSetJob(c, s.id); // test matches get made-up results instead
      return true;
    });
    if (locked) log(`locked set ${s.id}`);
  }
  // Owner trades whose veto window has passed.
  for (const t of await many(pool, `select o.id from owner_trades o join leagues l on l.id = o.league_id join seasons se on se.id = l.season_id where o.status = 'accepted' and o.veto_deadline <= $1 and ${mine(2)}`, [now, only])) {
    await tx(pool, c => completeTrade(c, t.id, now)).catch(e => log(`trade ${t.id}: ${e.message}`));
  }
  // Waiver claims that run every day.
  for (const season of seasons.filter(s => setting(s.config, 'fantasy.waivers') === 'day')) {
    const until = await claimsDue(pool, now, setting(season.config, 'fantasy.waiverHour'));
    for (const l of await many(pool, `select distinct l.id from leagues l join waiver_claims c on c.league_id = l.id and c.status = 'pending' and c.created_at <= $2
      where l.season_id = $1 and l.status in ('active','playoffs')`, [season.id, until])) {
      const { processed } = await tx(pool, c => runWaivers(c, l.id, now, { until }));
      if (processed) log(`ran ${processed} waiver claims in league ${l.id}`);
    }
  }
  for (const l of await many(pool, `select l.id, l.season_id from leagues l join seasons se on se.id = l.season_id where l.manager and se.phase in ('regular','playoffs') and se.paused_at is null and ${mine(1)}`, [only])) {
    await tx(pool, c => talkAfterMatches(c, l.id, now));
    await tx(pool, c => dropClaims(c, l.season_id, now));
  }
  // Finalize weeks that have ended with every set played.
  for (const season of await many(pool, `select * from seasons se where phase in ('regular','playoffs') and paused_at is null and ${mine(1)}`, [only])) {
    const open = await many(pool, `select w.* from season_weeks w where w.season_id = $1 and w.finalized_at is null and w.ends_at <= $2 order by w.week_number`, [season.id, now]);
    for (const w of open) {
      const { pending } = await one(pool, `select count(*)::int pending from sets where week_id = $1 and status not in ('complete','void')`, [w.id]);
      if (pending) break; // weeks finalize in order
      await tx(pool, c => finalizeWeek(c, season, w.week_number, now));
      log(`finalized week ${w.week_number}`);
    }
  }
  if (!only) await requeueStale(pool, now);
}

/** Each fighter's points for a week. Replaces what was saved, so it can run again after a correction. */
export async function saveWeekPoints(db: Db, seasonId: string, week: number) {
  await db.query('delete from fighter_week_points where season_id = $1 and week_number = $2', [seasonId, week]);
  await db.query(`insert into fighter_week_points (season_id, week_number, fighter_id, ruleset_id, points)
    select s.season_id, $2, p.fighter_id, p.ruleset_id, sum(p.total) from fighter_set_points p join sets s on s.id = p.set_id
    where s.season_id = $1 and s.week_id = (select id from season_weeks where season_id = $1 and week_number = $2)
    group by s.season_id, p.fighter_id, p.ruleset_id`, [seasonId, week]);
}

export async function finalizeWeek(db: Db, season: any, week: number, now: Date) {
  const regular = week <= season.regular_weeks;
  if (regular) {
    await snapshotStandings(db, season.id, week);
    await saveWeekPoints(db, season.id, week);
    for (const t of await many(db, 'select id from cpu_teams where season_id = $1', [season.id])) {
      const chem = await teamChemistry(db, t.id, week, season.config);
      const f = chem[0];
      if (!f) continue; // a manager season's team that hasn't played yet
      await db.query(`insert into chemistry_snapshots values ($1,$2,0,$3,$4,$5) on conflict (cpu_team_id, week_number) do update set state = excluded.state, level_mod = excluded.level_mod, handicap_mod = excluded.handicap_mod`,
        [t.id, week, f.state, f.levelMod, f.handicapMod]);
    }
  }
  for (const l of await many(db, `select * from leagues where season_id = $1 and status in ('active','playoffs')`, [season.id])) {
    if (l.manager) { // no lineups, points or fantasy playoffs: its owners' teams play
      await runClaims(db, l.id, week, now);
      if (week === season.regular_weeks + season.playoff_rounds) await db.query(`update leagues set status = 'complete' where id = $1`, [l.id]);
      continue;
    }
    const lastWeek = l.regular_weeks + (l.playoff_teams === 0 ? 0 : l.playoff_teams === 2 ? 1 : 2);
    if (week > lastWeek) continue;
    await finalizeLeagueWeek(db, l.id, week);
    await runWaivers(db, l.id, now);
    await scheduleFantasyPlayoffs(db, l.id, week);
    if (week === lastWeek) await db.query(`update leagues set status = 'complete' where id = $1`, [l.id]);
  }
  if (regular) await applyWeekly(db, season.id, week);
  if (week === season.regular_weeks) await createPlayoffRound(db, season.id, 1);
  else if (!regular && week < season.regular_weeks + season.playoff_rounds) await createPlayoffRound(db, season.id, week - season.regular_weeks + 1);
  else if (week === season.regular_weeks + season.playoff_rounds) await db.query(`update seasons set phase = 'complete' where id = $1`, [season.id]);
  await db.query('update season_weeks set finalized_at = $3 where season_id = $1 and week_number = $2', [season.id, week, now]);
  if (week < season.regular_weeks + season.playoff_rounds) for (const l of await many(db, 'select id from leagues where season_id = $1 and manager', [season.id])) await computerOffers(db, l.id, week, now);
}
