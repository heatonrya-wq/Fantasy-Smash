// What is on screen now, for the scoreboard, and practice matches that a runner can start at any time.

import { HttpError, many, maybe, one, snapshot, type Db } from '../db.js';
import { setPoints, V1_SET_WIN_BONUS, V1_WEIGHTS } from '../domain/scoring.js';
import type { LiveStats } from './liveStats.js';
import { billings, specialName } from './specials.js';
import { showLines } from './aiTalk.js';
import { gameLineup, lockSettings, playsAllGames, rulesetFor } from './matches.js';
import { jobSettings } from './runner.js';
import { details, gameOn, showAt, SHOWN, type Screen } from './show.js';
import { picksOf } from './summons.js';
import { keepStories, type NewStories } from './storylines.js';

const FINAL_SECONDS = 180; // how long a finished practice match stays up
const STATE: Record<Screen, 'next' | 'between' | 'playing' | 'final'> = { opening: 'next', pregame: 'next', break: 'between', game: 'playing', postgame: 'final', wrapup: 'final' };

/**
 * What is on screen. On a match night the show decides (show.ts); otherwise it is a practice match, or the next match to come.
 * `testSeason` shows a test season instead, at that season's own time.
 */
export async function liveNow(db: Db, now: Date, statsOf: (setId: string) => LiveStats | null = () => null, testSeason: string | null = null) {
  // All from one moment: a result saved part-way through once showed game 2 as played while the match was not yet won ("Coming up Game 3" at 2-0).
  const chosen: NewStories[] = [], screen = await snapshot(db, c => onScreen(c, now, statsOf, testSeason, s => chosen.push(s)));
  // The snapshot can only read, so lines seen for the first time are saved after it.
  for (const c of chosen) if (screen.state !== 'none' && screen.show) screen.show.stories = (await keepStories(db, c)).map(({ kind, text }) => ({ kind, text }));
  // What AI owners say has its own place. The show goes on without it, whatever goes wrong.
  if (screen.state !== 'none' && screen.show) {
    const ai = await showLines(db, screen.set.id, screen.show.screen, screen.games.length, now).catch(e => { console.error(`AI talk, show: ${e?.message}`); return []; });
    if (ai.length) return { ...screen, show: { ...screen.show, ai } };
  }
  return screen;
}

async function onScreen(db: Db, now: Date, statsOf: (setId: string) => LiveStats | null, testSeason: string | null, isNew: (chosen: NewStories) => void) {
  const playing = testSeason ? null : await maybe(db, `select s.id, s.kind from runner_jobs j join sets s on s.id = j.set_id
    join seasons se on se.id=s.season_id where se.test_now is null and j.status in ('claimed','running') and s.status in ('locked','live') order by (s.status = 'live') desc, j.claimed_at desc limit 1`);
  const show = playing?.kind === 'exhibition' ? null : await showAt(db, now, testSeason);
  const final = playing || show || testSeason ? null : await maybe(db, `select s.id from runner_jobs j join sets s on s.id = j.set_id
    where j.status = 'complete' and s.status = 'complete' and s.kind = 'exhibition' and s.completed_at > $1 order by s.completed_at desc limit 1`, [new Date(now.getTime() - FINAL_SECONDS * 1000)]);
  const next = playing || show || final ? null : await maybe(db, `select s.id from sets s join seasons se on se.id = s.season_id
    where s.status in ('scheduled','voting','locked') and s.kind <> 'exhibition' and s.scheduled_at > $1 and se.phase <> 'setup' and ${testSeason ? 's.season_id = $2' : `$2::uuid is null and ${SHOWN}`} order by s.scheduled_at limit 1`, [now, testSeason]);
  const found = show ? show.set : playing ?? final ?? next;
  if (!found) return { state: 'none' as const };

  const s = await one(db, `select s.*, w.week_number, se.game_id from sets s join seasons se on se.id = s.season_id left join season_weeks w on w.id = s.week_id where s.id = $1`, [found.id]);
  const games = await many(db, `select g.game_number number, st.name stage, (g.winner_team_id = $2) home_won from match_games g join stages st on st.id = g.stage_id
    where g.set_id = $1 order by g.game_number`, [s.id, s.home_team_id]);
  // The stage stays secret until the game is on.
  const started = await gameOn(db, testSeason), current = started?.setId === s.id && started?.game === games.length + 1 ? started : null;
  const stage = current?.stageId ? await maybe(db, 'select name from stages where id::text = $1', [current.stageId]) : null;
  const locked = await maybe(db, 'select home_fighters, away_fighters, fighter_mods, characters, item_ids, item_owners, lineup, summons from set_locked_settings where set_id = $1', [s.id]);

  const points = await matchPoints(db, s);
  const picks = await picksOf(db, s as any, s.week_number ?? 1, locked?.summons);
  // A manager season's lineups are known when the match locks. Until then nothing is shown, not even last week's.
  const hidden = !locked && !!await maybe(db, `select 1 from seasons where id = $1 and mode = 'manager'`, [s.season_id]);
  const side = async (which: 'home' | 'away') => {
    const t = await one(db, 'select id, name, short_name, colors from cpu_teams where id = $1', [s[`${which}_team_id`]]);
    const ids: string[] = locked ? locked[`${which}_fighters`] : hidden ? [] : (await many(db, 'select fighter_id from cpu_team_memberships where cpu_team_id = $1 and to_week is null order by position nulls last, from_week, fighter_id', [t.id])).map(m => m.fighter_id);
    const known = await many(db, `select f.id, f.level, coalesce(to_jsonb(f)->>'nickname', c.name) name, c.slug, c.game_id game from fighters f join characters c on c.id = f.character_id where f.id = any($1)`, [ids]);
    const items = locked ? await many(db, 'select name from items where id = any($1) order by name', [Object.keys(locked.item_owners).filter(i => locked.item_owners[i] === which)]) : [];
    const pair = gameLineup(ids, s.status === 'complete' ? Math.max(1, games.length) : games.length + 1, locked?.lineup);
    return {
      id: t.id, name: t.name, shortName: t.short_name, color: t.colors.primary ?? null, games: s[`${which}_games_won`] as number, items: items.map(i => i.name as string), summons: picks.filter(x => x.owner === which).map(({ kind, name }) => ({ kind, name })),
      fighters: ids.map(id => { const f = known.find(k => k.id === id)!; return { id, plays: pair.includes(id), points: points.get(id) ?? null, name: f.name as string, slug: f.slug as string, game: f.game as string, level: (locked?.fighter_mods[id].effectiveLevel ?? f.level) as number }; }),
    };
  };
  const homeWon = s.winner_team_id === s.home_team_id, special = s.kind === 'exhibition' ? null : specialName((await billings(db, s.season_id, [s.id])).get(s.id));
  return {
    onNow: playing?.id === s.id || !!testSeason && !!current, // a runner has it, so it is being played or about to start
    state: show ? STATE[show.screen] : final ? 'final' as const : current ? 'playing' as const : next || !games.length ? 'next' as const : 'between' as const,
    show: show && await details(db, show, isNew),
    set: { id: s.id, gameId: s.game_id, kind: s.kind, week: s.week_number, round: s.playoff_round, bestOf: s.best_of, playsAll: !!locked && playsAllGames(s.kind, locked.home_fighters, locked.away_fighters, locked.lineup), scheduledAt: s.scheduled_at, special },
    home: await side('home'), away: await side('away'), winner: s.winner_team_id ? (homeWon ? 'home' : 'away') : null,
    game: { number: s.status === 'complete' ? games.length : games.length + 1, stage: stage?.name ?? null, startedAt: current?.at ?? null },
    games: games.map(g => ({ number: g.number, stage: g.stage, winner: g.home_won ? 'home' : 'away' })),
    stats: next ? null : statsOf(s.id),
  };
}

/** Each fighter's match score so far: the average of their games, plus the bonus for winning the match. */
async function matchPoints(db: Db, s: any) {
  const lines = await many(db, `select l.*, m.cpu_team_id from game_stat_lines l join match_games g on g.id = l.game_id
    join game_participants m on m.game_id = l.game_id and m.fighter_id = l.fighter_id where g.set_id = $1 and g.status = 'complete'`, [s.id]);
  if (!lines.length) return new Map<string, number>();
  const { config, game_id } = await one(db, 'select config, game_id from seasons where id = $1', [s.season_id]);
  const rules = await rulesetFor(db, config, game_id);
  return new Map([...new Set(lines.map(l => l.fighter_id as string))].map(id => {
    const own = lines.filter(l => l.fighter_id === id);
    return [id, setPoints(own.map(l => ({ ...l, shutout: l.extras?.shutout, comeback: l.extras?.comeback }) as any), s.winner_team_id === own[0]!.cpu_team_id, { ...V1_WEIGHTS, ...rules.weights }, rules.set_win_bonus ?? V1_SET_WIN_BONUS).total];
  }));
}

/** A practice match between two teams, with their real settings. It has no week, so it never counts. */
export async function startPractice(db: Db, runner: any, homeTeamId: string, awayTeamId: string, now: Date) {
  if (homeTeamId === awayTeamId) throw new HttpError(400, 'bad_teams', 'choose two different teams');
  const teams = await many(db, `select t.id, t.season_id, se.phase, ${SHOWN} shown from cpu_teams t join seasons se on se.id = t.season_id where t.id::text = any($1)`, [[String(homeTeamId), String(awayTeamId)]]);
  if (teams.length !== 2 || teams[0].season_id !== teams[1].season_id || teams.some(t => !t.shown || ['setup', 'complete'].includes(t.phase))) throw new HttpError(400, 'bad_teams', 'choose two teams from the current season');
  await one(db, 'select id from runners where id = $1 for update', [runner.id]);
  if (await maybe(db, `select 1 from runner_jobs where status in ('claimed','running') or (status = 'queued' and kind = 'exhibition')`)) throw new HttpError(409, 'match_running', 'another match is already being played');
  const { config } = await one(db, 'select config from seasons where id = $1', [teams[0].season_id]);
  const set = await one(db, `insert into sets (season_id, kind, home_team_id, away_team_id, best_of, scheduled_at, status) values ($1,'exhibition',$2,$3,$4,$5,'scheduled') returning id`,
    [teams[0].season_id, homeTeamId, awayTeamId, config.bestOfRegular ?? 3, now]);
  await lockSettings(db, set.id, now);
  // This runner gets it straight away, ahead of anything in the queue.
  const job = await one(db, `insert into runner_jobs (kind, set_id, runner_id, status, claimed_at, heartbeat_at, attempts) values ('exhibition',$1,$2,'claimed',$3,$3,1) returning *`, [set.id, runner.id, now]);
  return { kind: job.kind, job, ...await jobSettings(db, set.id) };
}

/** Ends a practice match early. League matches can't be dropped this way. */
export async function dropPractice(db: Db, runner: any) {
  const dropped = await many(db, `update runner_jobs set status = 'cancelled' where runner_id = $1 and kind = 'exhibition' and status in ('queued','claimed','running') returning set_id`, [runner.id]);
  await db.query(`update sets set status = 'void' where id = any($1) and status <> 'complete'`, [dropped.map(d => d.set_id)]);
  return { dropped: dropped.length };
}
