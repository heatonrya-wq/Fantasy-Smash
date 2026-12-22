// What an admin does with a large automatic test season: make one, start, pause and stop it, and choose the matches to play for real.
// The run itself is sim/bigSeason.ts, in a process of its own.

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import type { Editor } from './admin.js';
import { newSeason } from './tools.js';

export const MOMENTS = ['opening', 'midseason', 'final'] as const;
const MOST_LEAGUES = 1000, SILENT_SECONDS = 30;

/** Large runs make thousands of accounts and requests, so they never touch a shared or hosted database. */
export function databaseIsLocal(url = process.env.DATABASE_URL ?? 'postgres://app@localhost:5432/smash') {
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname); } catch { return false; }
}

/** Starts the run's own process, which goes on when the API restarts. */
export function launch(seasonId: string) {
  const here = dirname(fileURLToPath(import.meta.url)), api = join(here, '../..'), logs = join(api, '../../.runner-local/test-runs');
  mkdirSync(logs, { recursive: true });
  const out = openSync(join(logs, `${seasonId}.log`), 'a');
  spawn(process.execPath, ['--experimental-detect-module', '--import', 'tsx', 'src/sim/bigRun.ts', seasonId], { cwd: api, detached: true, windowsHide: true, stdio: ['ignore', out, out] }).unref();
  closeSync(out);
}

const checkMoments = (list: unknown) => {
  if (!Array.isArray(list) || !list.every(m => (MOMENTS as readonly string[]).includes(m))) throw new HttpError(400, 'bad_real_match');
  return [...new Set(list)] as string[];
};

export async function create(db: Db, by: Editor, input: any) {
  const leagues = input.leagues ?? 10;
  if (!Number.isInteger(leagues) || leagues < 1 || leagues > MOST_LEAGUES) throw new HttpError(400, 'bad_run_size');
  const moments = checkMoments(input.moments ?? []);
  const { id } = await newSeason(db, by, { name: input.name || `${leagues} leagues`, fromSeason: input.fromSeason, test: true, regularWeeks: input.weeks ?? 6 });
  await db.query('insert into test_runs (season_id, plan) values ($1, $2)', [id, { leagues, seed: input.seed ?? 1, moments, rush: input.rush === true }]);
  return { id };
}

const silent = `status in ('running','waiting','paused') and updated_at < now() - interval '${SILENT_SECONDS} seconds'`;

/** Starts a run, or goes on with one that was paused, stopped or cut off. */
export async function start(db: Db, seasonId: string, launcher: ((id: string) => void) | undefined) {
  if (!launcher) throw new HttpError(409, 'runs_not_here');
  const r = await one(db, `select *, ${silent} cut_off from test_runs where season_id = $1 for update`, [seasonId]);
  if (r.status === 'complete') throw new HttpError(409, 'season_over');
  if (['running', 'waiting', 'paused'].includes(r.status) && !r.cut_off) { await db.query('update test_runs set wants = null where season_id = $1', [seasonId]); return { launch: false }; }
  await db.query(`update test_runs set status = 'running', wants = null, updated_at = now() where season_id = $1`, [seasonId]);
  return { launch: true };
}

export async function ask(db: Db, seasonId: string, wants: 'pause' | 'stop') {
  const r = await db.query(`update test_runs set wants = $2 where season_id = $1 and status in ('running','waiting','paused')`, [seasonId, wants]);
  if (!r.rowCount) throw new HttpError(409, 'run_not_on');
  return { ok: true };
}

/** Chooses which matches the match PC plays. Matches that are over keep how they were played. */
export async function chooseReal(db: Db, seasonId: string, input: any) {
  if (input.moments !== undefined) await db.query(`update test_runs set plan = jsonb_set(plan, '{moments}', $2::jsonb) where season_id = $1`, [seasonId, JSON.stringify(checkMoments(input.moments))]);
  if (input.setId !== undefined) {
    if (!await maybe(db, `select 1 from sets where id = $1 and season_id = $2 and kind <> 'exhibition' and status not in ('complete','void')`, [input.setId, seasonId])) throw new HttpError(409, 'match_over');
    await db.query(`update test_runs set real_sets = case when $3 then array_append(array_remove(real_sets, $2::uuid), $2::uuid) else array_remove(real_sets, $2::uuid) end where season_id = $1`, [seasonId, input.setId, input.real === true]);
  }
  return { ok: true };
}

export async function view(db: Db, seasonId: string, canRun: boolean) {
  const r = await maybe(db, `select r.*, s.test_now, s.phase, s.name, ${silent.replace('updated_at', 'r.updated_at').replace('status', 'r.status')} cut_off from test_runs r join seasons s on s.id = r.season_id where r.season_id = $1`, [seasonId]);
  if (!r) return null;
  const pc = await maybe(db, 'select 1 from test_broadcasts where season_id = $1 and expires_at > now()', [seasonId]);
  return {
    name: r.name, now: r.test_now, phase: r.phase, status: r.cut_off ? 'cut_off' : r.status, stopping: r.wants, canRun, plan: r.plan, progress: r.progress, report: r.report, startedAt: r.started_at, pcReady: !!pc, waitingFor: r.waiting_set,
    counts: await one(db, `select count(*)::int leagues, count(*) filter (where status in ('active','playoffs','complete'))::int drafted, count(*) filter (where status = 'complete')::int finished,
      (select count(*)::int from sets where season_id = $1 and status = 'complete') played, (select count(*)::int from sets where season_id = $1 and status not in ('complete','void')) "left" from leagues where season_id = $1`, [seasonId]),
    matches: await many(db, `select s.id, w.week_number week, s.scheduled_at, s.status, h.name home, a.name away, s.id = any($2::uuid[]) "real" from sets s join season_weeks w on w.id = s.week_id join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
      where s.season_id = $1 and s.kind <> 'exhibition' and s.status not in ('complete','void') order by s.scheduled_at, s.id`, [seasonId, r.real_sets]),
  };
}
