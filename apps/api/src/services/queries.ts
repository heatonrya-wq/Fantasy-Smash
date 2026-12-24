// Read models for the public API. Secrets (RNG delay, unrevealed vote results) never leave here.

import { hasChemistry } from '../domain/cpuLeague.js';
import { isSingles } from '../domain/singles.js';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { fantasyStandingsRows, lineup, lockedFighters, roster, teamWeekPoints } from './fantasy.js';
import { clinches, computeStandings, teamChemistry } from './matches.js';
import { stageMusic } from './music.js';
import { songPicks } from './managerWeek.js';
import { stageVotes } from './voteInbox.js';
export { openWindowsForUser } from './voteInbox.js';
import { currentWeek } from './season.js';
import { agesOf, injured, shownSpirits } from './spirits.js';
import { picksOf } from './summons.js';
import { billings, FEATURED } from './specials.js';
import { scoredCounts } from '../domain/scoring.js';

export async function seasonSummary(db: Db, seasonId: string, now: Date) {
  const s = await one(db, 'select id, game_id, number, name, phase, regular_weeks, playoff_rounds, starts_on, paused_at is not null paused, test_now, config from seasons where id = $1', [seasonId]);
  const w = await currentWeek(db, seasonId, now);
  // How the season is made up, for the guide. Stages and items are what each team started with.
  const shape = await one(db, `select count(*)::int teams, coalesce(max(n), 0)::int size, coalesce(round(avg(stages)), 0)::int stages, coalesce(round(avg(items)), 0)::int items from (select
      (select count(*) from cpu_team_memberships m where m.cpu_team_id = t.id and m.to_week is null) n, (select count(*) from home_stage_pool_entries p where p.cpu_team_id = t.id and p.from_week = 1) stages,
      (select count(*) from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = t.id and o.from_week = 1 and i.kind = 'item') items from cpu_teams t where t.season_id = $1) x`, [seasonId]);
  const divisions = await many(db, `select d.conference_id c, (select count(*)::int from cpu_teams t where t.division_id = d.id) n from divisions d join conferences c on c.id = d.conference_id where c.season_id = $1 order by c.name, d.name`, [seasonId]);
  delete s.config.traitPoints; // hundreds of prices, which GET /v1/manager/traits has
  if (s.config.manager) Object.assign(shape, { size: s.config.managerSize, stages: s.config.managerSize }); // nobody is on a team before the first match
  return { ...s, currentWeek: w.week_number, shape: shape.teams ? { ...shape, conferences: [...new Set(divisions.map(d => d.c))].map(c => divisions.filter(d => d.c === c).map(d => d.n)) } : null };
}

export async function cpuStandings(db: Db, seasonId: string, now: Date) {
  const w = await currentWeek(db, seasonId, now);
  const rows = await computeStandings(db, seasonId, w.week_number);
  const teams = await many(db, 'select id, name, short_name, colors from cpu_teams where season_id = $1', [seasonId]);
  const { clinch } = await clinches(db, seasonId, rows, w.week_number);
  return rows.map(r => ({ ...r, clinch: clinch.get(r.id) ?? null, ...teams.find(t => t.id === r.id) }));
}

export async function schedule(db: Db, seasonId: string, week?: number, teamId?: string) {
  return many(db, `with featured as (${FEATURED})
  select s.id, w.week_number week,
      f.billing headliner, s.kind, s.playoff_round, s.scheduled_at, s.status, s.best_of, s.home_team_id, s.away_team_id,
      s.home_games_won, s.away_games_won, s.winner_team_id, s.overrides, n.playoff_rounds, h.name home_name, a.name away_name
    from sets s left join featured f on f.id=s.id join seasons n on n.id = s.season_id join season_weeks w on w.id = s.week_id join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
    where s.season_id = $1 and ($2::int is null or w.week_number = $2) and ($3::uuid is null or $3 in (s.home_team_id, s.away_team_id))
    order by s.scheduled_at`, [seasonId, week ?? null, teamId ?? null]);
}

/** A stage's page: who has it as a home stage this week, its songs, and the games played on it this season. */
/** A stage's page in a season. `stage` is its slug or its ID: pages often know only a stage's name, and the slug comes from it. */
export async function stagePage(db: Db, seasonId: string, stage: string, now: Date) {
  const { mode, game_id } = await one(db, 'select mode, game_id from seasons where id = $1', [seasonId]);
  const s = await one(db, 'select id, slug, name, game_id from stages where game_id = $1 and (slug = $2 or id::text = $2)', [game_id, stage]), stageId = s.id as string;
  const w = (await currentWeek(db, seasonId, now)).week_number;
  // In a manager season the stage is the fighter's own. In a fantasy season the team holds it, for the fighter who brought it;
  // when that fighter has left, it is the team's alone. A team's secret choice to leave a home out is not shown here.
  const face = `f.id, coalesce(f.nickname, c.name) name, c.slug, c.game_id game, f.level, f.picture_url`;
  const homes = await many(db, mode === 'manager'
    ? `select m.cpu_team_id team_id, ${face} from fighters f join characters c on c.id = f.character_id
        left join cpu_team_memberships m on m.fighter_id = f.id and m.from_week <= $3 and (m.to_week is null or m.to_week >= $3)
        where f.season_id = $1 and f.home_stage_id = $2 order by name`
    : `select distinct t.id team_id, t.name team, ${face} from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id
        left join cpu_team_memberships m on m.cpu_team_id = t.id and m.fighter_id = p.source_fighter_id and m.from_week <= $3 and (m.to_week is null or m.to_week >= $3)
        left join fighters f on f.id = m.fighter_id left join characters c on c.id = f.character_id
        where t.season_id = $1 and p.stage_id = $2 and p.from_week <= $3 and (p.to_week is null or p.to_week >= $3) order by team, name`, [seasonId, stageId, w]);
  // Only games of finished matches: the stage of a game being played stays secret until everyone has seen it start.
  const games = await many(db, `select g.id, g.set_id, g.game_number, g.winner_team_id, g.song_id, w.week_number week, s.kind, s.playoff_round, n.playoff_rounds, s.scheduled_at, s.home_team_id, s.away_team_id,
      (select json_agg(json_build_object('id', f.id, 'name', coalesce(f.nickname, c.name), 'slug', c.slug, 'game', c.game_id, 'home', coalesce(ls.home_fighters ? f.id::text, false), 'stocks', l.stocks_remaining) order by coalesce(f.nickname, c.name))
        from game_stat_lines l join fighters f on f.id = l.fighter_id join characters c on c.id = f.character_id where l.game_id = g.id) fighters
    from match_games g join sets s on s.id = g.set_id join seasons n on n.id = s.season_id join season_weeks w on w.id = s.week_id left join set_locked_settings ls on ls.set_id = s.id
    where s.season_id = $1 and g.stage_id = $2 and s.kind <> 'exhibition' and s.status = 'complete' and g.winner_team_id is not null order by s.scheduled_at desc, s.id, g.game_number desc`, [seasonId, stageId]);
  return {
    ...s, manager: mode === 'manager', songs: await many(db, 'select id, name from stage_songs where stage_id = $1 order by position', [stageId]),
    homes: await Promise.all(homes.map(async ({ team_id, team: _, ...f }) => ({ team_id, fighter: f.id ? f : null, songs: mode !== 'manager' && team_id ? (await stageMusic(db, team_id, [stageId], w)).get(stageId) ?? [] : [] }))),
    games: games.map(({ fighters, ...g }) => {
      const side = (home: boolean) => (fighters ?? []).filter((f: any) => f.home === home).map(({ home: _, ...f }: any) => f);
      return { ...g, home: side(true), away: side(false) };
    }),
  };
}

/** What the person looking may choose for a stage's songs: an owner's own picks in a manager season, or else their open votes. Nobody else's. */
export async function stageMine(db: Db, seasonId: string, stage: string, userId: string, now: Date, clock: Date) {
  const { mode, game_id } = await one(db, 'select mode, game_id from seasons where id = $1', [seasonId]), { id } = await one(db, 'select id from stages where game_id = $1 and (slug = $2 or id::text = $2)', [game_id, stage]);
  if (mode !== 'manager') return { votes: await stageVotes(db, userId, seasonId, id, clock) };
  const owner = await maybe(db, 'select t.id from fantasy_teams t join leagues l on l.id = t.league_id where l.season_id = $1 and l.manager and t.user_id = $2', [seasonId, userId]);
  return owner ? { owner: owner.id, ...await songPicks(db, owner.id, id, now) } : {};
}

/** Practice matches have no week, so the schedule leaves them out. Same shape, newest first. */
export async function practiceMatches(db: Db, seasonId: string) {
  return many(db, `select s.id, null week, s.kind, s.playoff_round, s.scheduled_at, s.status, s.best_of, s.home_team_id, s.away_team_id,
      s.home_games_won, s.away_games_won, s.winner_team_id, s.overrides, n.playoff_rounds, h.name home_name, a.name away_name
    from sets s join seasons n on n.id = s.season_id join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
    where s.season_id = $1 and s.kind = 'exhibition' and s.status in ('live','complete') order by s.scheduled_at desc limit 50`, [seasonId]);
}

export async function cpuTeam(db: Db, teamId: string, now: Date) {
  const t = await one(db, `select t.*, d.name division, c.name conference from cpu_teams t join divisions d on d.id = t.division_id
    join conferences c on c.id = d.conference_id where t.id = $1`, [teamId]);
  const season = await one(db, 'select * from seasons where id = $1', [t.season_id]);
  const w = (await currentWeek(db, t.season_id, now)).week_number;
  const chem = await teamChemistry(db, teamId, w, season.config);
  const fighters = await many(db, `select f.id, f.level, coalesce(f.nickname, c.name) name, c.slug, c.game_id game, f.picture_url from fighters f join characters c on c.id = f.character_id where f.id = any($1)`, [chem.map(c => c.fighterId)]);
  const pool = await many(db, `select s.id, s.name, s.has_hazards, p.source_fighter_id from home_stage_pool_entries p join stages s on s.id = p.stage_id
    where p.cpu_team_id = $1 and p.from_week <= $2 and (p.to_week is null or p.to_week >= $2)`, [teamId, w]);
  const music = await stageMusic(db, teamId, pool.map(s => s.id), w);
  const held = await many(db, `select i.id, i.name, i.kind from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = $1 and o.from_week <= $2 and (o.to_week is null or o.to_week >= $2)`, [teamId, w]);
  const items = held.filter(i => i.kind === 'item').map(({ id, name }) => ({ id, name }));
  const summons = held.filter(i => i.kind !== 'item').sort((a, b) => b.kind.localeCompare(a.kind) || a.name.localeCompare(b.name)); // Pokémon first
  const rivals = await many(db, `select r.rival_team_id, t.name, r.declared_week from rivalries r join cpu_teams t on t.id = r.rival_team_id where r.cpu_team_id = $1 order by r.declared_week desc`, [teamId]);
  return { ...t, week: w, fighters: fighters.map(f => ({ ...f, chemistry: isSingles(season.config) || !hasChemistry(season.config.chemistry) ? undefined : chem.find(c => c.fighterId === f.id) })), homePool: pool.map(s => ({ ...s, songs: music.get(s.id) ?? [] })), items, summons, rivals,
    schedule: await schedule(db, t.season_id, undefined, teamId) };
}

/** Game stats a fighter's list and page average, by game. Every game's runner measures all of them (docs/game-parity.md). */
export const STAT_SUMS = `count(l.game_id)::int games, count(distinct g.set_id)::int sets, count(*) filter (where l.game_win)::int games_won,
      sum(l.kos)::int kos, sum(l.ko_assists)::int ko_assists, sum(l.sds)::int sds, sum(l.team_kills)::int team_kills, sum(l.stocks_lost)::int stocks_lost,
      sum(l.stocks_remaining)::int stocks_left, sum(l.damage_dealt)::float damage_dealt, sum(l.damage_taken)::float damage_taken,
      sum(l.spike_kos)::int spike_kos, sum(l.item_kos)::int item_kos, count(*) filter (where l.last_standing)::int last_standing`;
/** A fighter's games in matches that scored them, so exhibitions and cancelled matches stay out. */
export const SCORED_GAMES = `game_stat_lines l join match_games g on g.id = l.game_id join fighter_set_points sp on sp.set_id = g.set_id and sp.fighter_id = l.fighter_id`;

/** Every fighter in a season with their team's conference and division and their totals, in one query. Pages divide by games. */
export async function fighters(db: Db, seasonId: string) {
  return many(db, `select f.id, f.level, coalesce(f.nickname, c.name) name, c.slug, c.game_id game, f.picture_url, m.cpu_team_id, co.name conference, d.name division,
      coalesce(pt.points, 0)::float season_points, pt.sets_won, st.*
    from fighters f join characters c on c.id = f.character_id left join cpu_team_memberships m on m.fighter_id = f.id and m.to_week is null
    left join cpu_teams t on t.id = m.cpu_team_id left join divisions d on d.id = t.division_id left join conferences co on co.id = d.conference_id
    left join (select fighter_id, sum(total) points, count(*) filter (where set_win_bonus > 0)::int sets_won from fighter_set_points group by fighter_id) pt on pt.fighter_id = f.id
    left join lateral (select ${STAT_SUMS} from ${SCORED_GAMES} where l.fighter_id = f.id) st on true
    where f.season_id = $1 order by season_points desc, name`, [seasonId]);
}

export async function fighter(db: Db, fighterId: string) {
  const f = await one(db, `select f.*, coalesce(f.nickname, c.name) name, c.name "character", c.slug, c.game_id game, m.cpu_team_id from fighters f join characters c on c.id = f.character_id
    left join cpu_team_memberships m on m.fighter_id = f.id and m.to_week is null where f.id = $1`, [fighterId]);
  const log = await many(db, `select s.id set_id, w.week_number week, p.total points, p.avg_game_points, p.set_win_bonus,
      (select json_agg(json_build_object('game', g.game_number, 'kos', l.kos, 'sds', l.sds, 'team_kills', l.team_kills, 'stocks_lost', l.stocks_lost, 'damage', l.damage_dealt, 'win', l.game_win,
          'ko_assists', l.ko_assists, 'stocks_left', l.stocks_remaining, 'damage_taken', l.damage_taken, 'spike_kos', l.spike_kos, 'item_kos', l.item_kos, 'last_standing', l.last_standing,
          'stage', st.name, 'points', (select (b->>'total')::float from jsonb_array_elements(coalesce(p.breakdown, '[]')) b where (b->>'game')::int = g.game_number limit 1)) order by g.game_number)
       from game_stat_lines l join match_games g on g.id = l.game_id left join stages st on st.id = g.stage_id where g.set_id = s.id and l.fighter_id = f.id) games
    from fighter_set_points p join sets s on s.id = p.set_id join season_weeks w on w.id = s.week_id join fighters f on f.id = p.fighter_id
    where p.fighter_id = $1 order by s.scheduled_at`, [fighterId]);
  const career = await one(db, `select count(*)::int games, coalesce(sum(l.kos),0)::int kos, coalesce(sum(l.sds),0)::int sds, coalesce(sum(l.team_kills),0)::int team_kills
    from game_stat_lines l join fighters f on f.id = l.fighter_id join seasons se on se.id = f.season_id join match_games g on g.id = l.game_id join sets s on s.id = g.set_id
    where f.character_id = $1 and (se.test_now is null or se.id = $2) and s.kind <> 'exhibition'`, [f.character_id, f.season_id]);
  const projection = await maybe(db, 'select projected_pts from fighter_projections where fighter_id = $1 order by week_number desc limit 1', [fighterId]);
  const totals = await one(db, `select ${STAT_SUMS} from ${SCORED_GAMES} where l.fighter_id = $1`, [fighterId]);
  // Who they knock out most, and who knocks them out most. Team kills and self-destructs aren't rivalries.
  const foe = (mine: string, theirs: string) => maybe(db, `select e.${theirs} id, coalesce(x.nickname, c.name) name, count(*)::int times from stock_events e
      join match_games g on g.id = e.game_id join fighter_set_points sp on sp.set_id = g.set_id and sp.fighter_id = $1 join fighters x on x.id = e.${theirs} join characters c on c.id = x.character_id
      where e.${mine} = $1 and not e.is_sd and not e.is_team_kill and e.killer_fighter_id is not null group by 1, 2 order by 3 desc, 2 limit 1`, [fighterId]);
  const [koMost, koBy] = await Promise.all([foe('killer_fighter_id', 'victim_fighter_id'), foe('victim_fighter_id', 'killer_fighter_id')]);
  const { phase } = await one(db, 'select phase from seasons where id = $1', [f.season_id]), injury = phase === 'complete' ? null : (await injured(db, f.season_id, [fighterId]))[fighterId]
    ?? (await maybe(db, `select l.fighter_mods->$1->'injury' percent from sets s join set_locked_settings l on l.set_id = s.id where s.season_id = $2 and s.status in ('locked','live') and s.kind <> 'exhibition' and l.fighter_mods->$1 ? 'injury' limit 1`, [fighterId, f.season_id]))?.percent ?? null;
  const age = phase === 'complete' ? null : (await agesOf(db, [fighterId], (await one(db, 'select max(p.week) week from week_plans p join fantasy_teams t on t.id = p.fantasy_team_id join leagues l on l.id = t.league_id where l.season_id = $1 and p.locked_at is not null', [f.season_id])).week ?? 0))[fighterId] ?? null;
  return { ...f, injury, age, seasonPoints: log.reduce((a, x) => a + x.points, 0), log, career, totals, koMost, koBy, projection: projection?.projected_pts ?? null };
}

/**
 * Fighters' points in sets, game by game, with what each point was for. `points` come from the scores saved when the set
 * was scored, so they always add up to the game's total. `count` is how many of that thing happened (damage in percent).
 */
export async function pointDetails(db: Db, setIds: string[], fighterIds: string[] | null = null) {
  if (!setIds.length) return [];
  const rows = await many(db, `select set_id, fighter_id, avg_game_points, set_win_bonus, total, breakdown from fighter_set_points
    where set_id = any($1) and ($2::uuid[] is null or fighter_id = any($2))`, [setIds, fighterIds]);
  const lines = await many(db, `select l.*, g.set_id, g.game_number from game_stat_lines l join match_games g on g.id = l.game_id
    where g.set_id = any($1) and ($2::uuid[] is null or l.fighter_id = any($2))`, [setIds, fighterIds]);
  return rows.map(({ breakdown, ...r }) => ({ ...r, games: ((breakdown ?? []) as Array<{ game: number; total: number; breakdown: Record<string, number> }>).map(g => {
    const line = lines.find(l => l.set_id === r.set_id && l.fighter_id === r.fighter_id && l.game_number === g.game);
    const counts = line ? scoredCounts(line) : {};
    return { game: g.game, total: g.total, items: Object.entries(g.breakdown).map(([key, points]) => ({ key, count: counts[key] ?? null, points })) };
  }) }));
}

export async function setDetail(db: Db, setId: string) {
  const s = await one(db, `select s.*, n.playoff_rounds, h.name home_name, a.name away_name, w.week_number week from sets s join seasons n on n.id = s.season_id join cpu_teams h on h.id = s.home_team_id
    join cpu_teams a on a.id = s.away_team_id left join season_weeks w on w.id = s.week_id where s.id = $1`, [setId]);
  const ls = await maybe(db, 'select locked_at, stage_pool, item_ids, item_frequency, fighter_mods, home_fighters, away_fighters, summons, spirits from set_locked_settings where set_id = $1', [setId]);
  const games = await many(db, `select g.id, g.game_number, g.stage_id, st.name stage, so.name song, g.winner_team_id, g.duration_frames, g.end_reason from match_games g
    join stages st on st.id = g.stage_id left join stage_songs so on so.id = g.song_id where g.set_id = $1 order by g.game_number`, [setId]);
  const lines = await many(db, `select l.* from game_stat_lines l where l.game_id = any($1) order by array_position($2::uuid[], l.fighter_id), l.fighter_id`, [games.map(g => g.id), [...(ls?.away_fighters ?? []), ...(ls?.home_fighters ?? [])]]);
  const events = await many(db, `select * from stock_events where game_id = any($1) order by death_frame`, [games.map(g => g.id)]);
  const points = await pointDetails(db, [setId]);
  return { ...s, headliner: s.kind === 'exhibition' ? null : (await billings(db, s.season_id, [setId])).get(setId) ?? null, settings: ls && { ...ls, summons: undefined, spirits: undefined, traits: shownSpirits(ls.spirits) }, summons: await picksOf(db, s as any, s.week ?? 1, ls?.summons), games: games.map(g => ({ ...g, lines: lines.filter(l => l.game_id === g.id), events: events.filter(e => e.game_id === g.id) })), points };
}

/** The league, or 403 if it is private and the user is neither a member nor the commissioner. */
export async function visibleLeague(db: Db, leagueId: string, userId: string | null) {
  const l = await one(db, 'select * from leagues where id = $1', [leagueId]);
  if (l.visibility !== 'private' || (userId && l.commissioner_id === userId)) return l;
  const member = userId ? await maybe(db, 'select id from fantasy_teams where league_id = $1 and user_id = $2', [leagueId, userId]) : null;
  if (!member) throw new HttpError(403, 'private_league');
  return l;
}

export async function leagueDetail(db: Db, leagueId: string, userId: string | null, now: Date) {
  const l = await visibleLeague(db, leagueId, userId);
  const teams = await many(db, `select t.id, t.name, t.draft_slot, t.waiver_priority, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 order by t.draft_slot nulls last, t.joined_at`, [leagueId]);
  const w = (await currentWeek(db, l.season_id, now)).week_number;
  const standings = await fantasyStandingsRows(db, leagueId, w);
  const { invite_code, ...pub } = l;
  return { ...pub, invite_code: l.commissioner_id === userId ? invite_code : undefined, currentWeek: w, teams, standings };
}

export async function matchups(db: Db, leagueId: string, week: number) {
  const ms = await many(db, `select m.*, h.name home_name, a.name away_name from fantasy_matchups m join fantasy_teams h on h.id = m.home_team_id
    join fantasy_teams a on a.id = m.away_team_id where m.league_id = $1 and m.week_number = $2`, [leagueId, week]);
  return Promise.all(ms.map(async m => {
    if (m.home_points !== null) return m;
    const [home, away] = [await teamWeekPoints(db, m.home_team_id, week), await teamWeekPoints(db, m.away_team_id, week)];
    // Who starts, so points in a match being played can be shown next to the score.
    const names = await many(db, 'select f.id, coalesce(f.nickname, c.name) name from fighters f join characters c on c.id = f.character_id where f.id = any($1) order by name', [[...Object.keys(home.byFighter), ...Object.keys(away.byFighter)]]);
    return { ...m, live: true, home_points: home.total, away_points: away.total, home_starters: names.filter(n => n.id in home.byFighter), away_starters: names.filter(n => n.id in away.byFighter) };
  }));
}

export async function fantasyTeam(db: Db, teamId: string, now: Date) {
  const t = await one(db, `select t.*, l.season_id, l.starters, l.roster_size, u.handle from fantasy_teams t join leagues l on l.id = t.league_id join users u on u.id = t.user_id where t.id = $1`, [teamId]);
  const w = (await currentWeek(db, t.season_id, now)).week_number;
  const locked = await lockedFighters(db, t.season_id, w, now);
  const lu = await lineup(db, teamId, w);
  const pts = await teamWeekPoints(db, teamId, w);
  // The sets behind each starter's week points, so a page can say what every point was for.
  const sets = await many(db, `select p.set_id, p.fighter_id, s.scheduled_at, h.name home_name, a.name away_name, coalesce(l.home_fighters ? p.fighter_id::text, false) home
    from fighter_set_points p join sets s on s.id = p.set_id join season_weeks wk on wk.id = s.week_id join cpu_teams h on h.id = s.home_team_id
    join cpu_teams a on a.id = s.away_team_id left join set_locked_settings l on l.set_id = s.id
    where s.season_id = $1 and wk.week_number = $2 and p.fighter_id = any($3) order by s.scheduled_at`, [t.season_id, w, Object.keys(pts.byFighter)]);
  const details = await pointDetails(db, [...new Set(sets.map(s => s.set_id))], Object.keys(pts.byFighter));
  const weekSets = (f: string) => sets.filter(s => s.fighter_id === f).map(({ fighter_id, ...s }) => ({ ...s, ...details.find(d => d.set_id === s.set_id && d.fighter_id === f)! }))
    .map(({ fighter_id, ...s }) => s);
  return { ...t, week: w, roster: (await roster(db, teamId)).map(r => ({ ...r, starter: lu.starters.includes(r.fighter_id), locked: locked.has(r.fighter_id), weekPoints: pts.byFighter[r.fighter_id] ?? null,
    weekSets: r.fighter_id in pts.byFighter ? weekSets(r.fighter_id) : [] })), weekPoints: pts.total };
}

export async function freeAgentList(db: Db, leagueId: string) {
  return many(db, `select f.id, f.level, coalesce(f.nickname, c.name) name, coalesce((select sum(p.total) from fighter_set_points p where p.fighter_id = f.id), 0) season_points
    from fighters f join characters c on c.id = f.character_id join leagues l on l.season_id = f.season_id
    where l.id = $1 and f.id not in (select fighter_id from roster_entries where league_id = $1 and released_at is null) order by season_points desc`, [leagueId]);
}
