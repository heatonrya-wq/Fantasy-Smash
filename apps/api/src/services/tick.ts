// Time-driven state machine. The worker calls tick(now) every ~30 s; every step is idempotent,
// so a missed or repeated tick never double-applies anything. Tests drive it with a fake clock.

import type pg from 'pg';
import { many, maybe, one, tx, type Db } from '../db.js';
import { createPlayoffRound, lockSettings, snapshotStandings, teamChemistry } from './matches.js';
import { completeTrade, finalizeLeagueWeek, runWaivers, scheduleFantasyPlayoffs, tickDrafts } from './fantasy.js';
import { applyWeekly, closeWindow, openGameDayWindows, openWeeklyWindows } from './votes.js';
import { queueSetJob, requeueStale } from './runner.js';
import { settleSet } from './predictions.js';

export async function tick(pool: pg.Pool, now: Date, log: (m: string) => void = () => {}) {
  await tickDrafts(pool, now, log);
  const seasons = await many(pool, `select * from seasons where phase in ('drafting','regular','playoffs')`);
  for (const season of seasons) {
    const cfg = season.config;
    const weeks = await many(pool, 'select * from season_weeks where season_id = $1 order by week_number', [season.id]);
    if (season.phase === 'drafting' && now >= weeks[0].starts_at) {
      await pool.query(`update seasons set phase = 'regular' where id = $1`, [season.id]);
      log(`season ${season.number} started`);
    }
    // Weekly windows open when the week starts and close when it ends.
    for (const w of weeks.filter(w => w.phase === 'regular' && now >= w.starts_at && now < w.ends_at)) {
      const opened = await tx(pool, c => openWeeklyWindows(c, season.id, w.week_number, w.starts_at, w.ends_at));
      if (opened.length) log(`opened ${opened.length} weekly windows for week ${w.week_number}`);
    }
    // Game-day windows.
    const due = await many(pool, `select id from sets where season_id = $1 and status = 'scheduled' and kind <> 'exhibition'
      and scheduled_at - make_interval(mins => $2) <= $3 and scheduled_at - make_interval(mins => $4) > $3`,
      [season.id, cfg.gameDayVote.opensMinutesBefore, now, cfg.gameDayVote.closesMinutesBefore]);
    for (const s of due) { await tx(pool, c => openGameDayWindows(c, s.id, now)); log(`votes open for set ${s.id}`); }
  }
  // Close any window whose time is up.
  for (const w of await many(pool, `select id from vote_windows where status = 'open' and closes_at <= $1`, [now])) {
    await tx(pool, c => closeWindow(c, w.id));
  }
  // Lock settings at the countdown and queue the runner.
  const lockDue = `select s.id from sets s join seasons se on se.id = s.season_id where s.status in ('scheduled','voting')
    and s.kind <> 'exhibition' and s.scheduled_at - make_interval(mins => (se.config->'gameDayVote'->>'closesMinutesBefore')::int) <= $1`;
  for (const s of await many(pool, lockDue, [now])) {
    const locked = await tx(pool, async c => {
      // An admin may have just moved or cancelled this match, so look again once no edit is being saved.
      await c.query('select 1 from seasons where id = (select season_id from sets where id = $1) for share', [s.id]);
      if (!await maybe(c, `${lockDue} and s.id = $2`, [now, s.id])) return false;
      await lockSettings(c, s.id, now);
      await queueSetJob(c, s.id);
      return true;
    });
    if (locked) log(`locked set ${s.id}`);
  }
  // Owner trades whose veto window has passed.
  for (const t of await many(pool, `select id from owner_trades where status = 'accepted' and veto_deadline <= $1`, [now])) {
    await tx(pool, c => completeTrade(c, t.id, now)).catch(e => log(`trade ${t.id}: ${e.message}`));
  }
  // Predictions on finished or voided sets.
  for (const s of await many(pool, `select distinct p.set_id from predictions p join sets s on s.id = p.set_id where p.status = 'open' and s.status in ('complete','void')`)) {
    await tx(pool, c => settleSet(c, s.set_id));
  }
  // Finalize weeks that have ended with every set played.
  for (const season of await many(pool, `select * from seasons where phase in ('regular','playoffs')`)) {
    const open = await many(pool, `select w.* from season_weeks w where w.season_id = $1 and w.finalized_at is null and w.ends_at <= $2 order by w.week_number`, [season.id, now]);
    for (const w of open) {
      const { pending } = await one(pool, `select count(*)::int pending from sets where week_id = $1 and status not in ('complete','void')`, [w.id]);
      if (pending) break; // weeks finalize in order
      await tx(pool, c => finalizeWeek(c, season, w.week_number, now));
      log(`finalized week ${w.week_number}`);
    }
  }
  await requeueStale(pool, now);
}

export async function finalizeWeek(db: Db, season: any, week: number, now: Date) {
  const regular = week <= season.regular_weeks;
  if (regular) {
    await snapshotStandings(db, season.id, week);
    await db.query(`insert into fighter_week_points (season_id, week_number, fighter_id, ruleset_id, points)
      select s.season_id, $2, p.fighter_id, p.ruleset_id, sum(p.total) from fighter_set_points p join sets s on s.id = p.set_id
      where s.season_id = $1 and s.week_id = (select id from season_weeks where season_id = $1 and week_number = $2)
      group by s.season_id, p.fighter_id, p.ruleset_id
      on conflict (season_id, week_number, fighter_id, ruleset_id) do update set points = excluded.points`, [season.id, week]);
    for (const t of await many(db, 'select id from cpu_teams where season_id = $1', [season.id])) {
      const chem = await teamChemistry(db, t.id, week, season.config);
      const f = chem[0];
      await db.query(`insert into chemistry_snapshots values ($1,$2,0,$3,$4,$5) on conflict (cpu_team_id, week_number) do update set state = excluded.state, level_mod = excluded.level_mod, handicap_mod = excluded.handicap_mod`,
        [t.id, week, f.state, f.levelMod, f.handicapMod]);
    }
  }
  for (const l of await many(db, `select * from leagues where season_id = $1 and status in ('active','playoffs')`, [season.id])) {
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
}
