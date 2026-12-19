// CPU league runtime: rosters per week, chemistry, settings lock, game ingest, set completion, standings, playoffs.

import { randomInt } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { chemistry, earlyClinches, standings as rankStandings, playoffSeeds, overallSeedOrder, type Clinch, type Row } from '../domain/cpuLeague.js';
import { setPoints, V1_SET_WIN_BONUS, V1_WEIGHTS, type StatLine, type Weights } from '../domain/scoring.js';
import { setOdds } from '../domain/odds.js';
import type { ParsedGame } from '../parser/slp.js';
import type { SeasonConfig } from './season.js';

export async function teamFighters(db: Db, teamId: string, week: number) {
  return many(db, `select m.fighter_id, m.from_week, m.joined_via, f.level from cpu_team_memberships m join fighters f on f.id = m.fighter_id
    where m.cpu_team_id = $1 and m.from_week <= $2 and (m.to_week is null or m.to_week >= $2) order by m.from_week, m.fighter_id`, [teamId, week]);
}

export async function teamChemistry(db: Db, teamId: string, week: number, cfg: SeasonConfig) {
  const mem = await teamFighters(db, teamId, week);
  const formed = Math.max(...mem.map(m => m.from_week));
  const newPair = mem.some(m => m.from_week === formed && m.joined_via !== 'initial');
  const { n } = await one(db, `select count(*)::int n from sets s join season_weeks w on w.id = s.week_id
    join set_locked_settings l on l.set_id = s.id and (l.home_fighters @> $4::jsonb or l.away_fighters @> $4::jsonb)
    where (s.home_team_id = $1 or s.away_team_id = $1) and s.status = 'complete' and w.week_number >= $2 and w.week_number <= $3`,
    [teamId, formed, week, JSON.stringify(mem.map(m => m.fighter_id))]);
  return mem.map(m => ({ fighterId: m.fighter_id, level: m.level, ...chemistry(n, newPair, m.level, cfg.chemistry) }));
}

async function setWithWeek(db: Db, setId: string) {
  return one(db, `select s.*, w.week_number, se.config, se.game_id from sets s join seasons se on se.id = s.season_id
    left join season_weeks w on w.id = s.week_id where s.id = $1`, [setId]);
}

/** Who hosts a game. Playoff sets alternate, starting with the higher seed. */
export const hostOf = (kind: string, gameNumber: number): 'home' | 'away' => kind === 'playoff' && gameNumber % 2 === 0 ? 'away' : 'home';

/** A fighter's handicap in one game: the locked value plus the home boost, up to Melee's limit of 9. */
export const gameHandicap = (locked: number, isHost: boolean, homeHandicap: number) => Math.min(9, locked + (isHost ? homeHandicap : 0));

/** Lock a set's settings at the countdown. Applies closed game-day vote results (bans, protects, item frequency). */
export async function lockSettings(db: Db, setId: string, now: Date) {
  // Waits for an admin edit that is being saved, so a match never locks on half of it.
  await db.query('select 1 from seasons where id = (select season_id from sets where id = $1) for share', [setId]);
  const s = await setWithWeek(db, setId);
  if (!['scheduled', 'voting'].includes(s.status)) throw new HttpError(409, 'already_locked');
  const cfg: SeasonConfig = s.config;
  const week = s.week_number ?? 1;
  const home = await teamChemistry(db, s.home_team_id, week, cfg);
  const away = await teamChemistry(db, s.away_team_id, week, cfg);
  const pool = async (teamId: string) => many(db, `select stage_id, protected_through_week from home_stage_pool_entries
    where cpu_team_id = $1 and from_week <= $2 and (to_week is null or to_week >= $2)`, [teamId, week]);
  const results = await many(db, `select q.type, q.result, w.cpu_team_id from vote_questions q join vote_windows w on w.id = q.window_id
    where w.set_id = $1 and w.status in ('closed','applied') and q.result is not null`, [setId]);
  const banned = new Set<string>(), protectedIds = new Set<string>();
  let frequency = cfg.itemFrequencyDefault;
  for (const r of results) {
    const v = r.result?.value;
    if (!v) continue;
    if (r.type === 'stage_protect') protectedIds.add(v.stageId);
    if (r.type === 'stage_ban') banned.add(v.stageId);
    if (r.type === 'item_frequency' && r.cpu_team_id === s.home_team_id) frequency = v.frequency;
  }
  const usable = (p: any[]) => {
    const ok = p.filter(x => !banned.has(x.stage_id) || protectedIds.has(x.stage_id) || (x.protected_through_week ?? 0) >= week).map(x => x.stage_id);
    return ok.length ? ok : p.map(x => x.stage_id); // never leave a pool empty
  };
  const homePool = usable(await pool(s.home_team_id));
  const awayPool = usable(await pool(s.away_team_id));
  const games: Record<string, string[]> = {};
  for (let g = 1; g <= s.best_of; g++) games[g] = hostOf(s.kind, g) === 'away' ? awayPool : homePool;
  const owned = await many(db, `select item_id, cpu_team_id from item_ownerships where cpu_team_id = any($1) and from_week <= $2 and (to_week is null or to_week >= $2)`,
    [[s.home_team_id, s.away_team_id], week]);
  const items = owned.map(r => r.item_id);
  const itemOwners = Object.fromEntries(owned.map(r => [r.item_id, r.cpu_team_id === s.home_team_id ? 'home' : 'away']));
  const mods = Object.fromEntries([...home, ...away].map(f => [f.fighterId, {
    level: f.level, effectiveLevel: f.effectiveLevel, handicap: cfg.baseHandicap + f.handicapMod, chemistry: f.state,
  }]));
  const rules = { stocks: cfg.stocks, timerMinutes: cfg.timerMinutes, teamAttack: cfg.teamAttack };
  const characters = Object.fromEntries((await many(db, 'select f.id, c.slug, c.internal_id from fighters f join characters c on c.id = f.character_id where f.id = any($1)',
    [Object.keys(mods)])).map(f => [f.id, { slug: f.slug, internalId: f.internal_id }]));
  const row = await one(db, `insert into set_locked_settings (set_id, locked_at, stage_pool, item_ids, item_frequency, fighter_mods, rng_delay_frames, home_fighters, away_fighters,
    item_owners, home_handicap, rules, characters) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
    [setId, now, { games }, JSON.stringify(items), frequency, mods, randomInt(0, 600),
      JSON.stringify(home.map(f => f.fighterId)), JSON.stringify(away.map(f => f.fighterId)), itemOwners, cfg.homeHandicap ?? 0, rules, characters]);
  await db.query(`update sets set status = 'locked' where id = $1`, [setId]);
  await db.query(`update vote_windows set status = 'applied' where set_id = $1 and status = 'closed'`, [setId]);
  return row;
}

export interface IngestLine extends StatLine { fighterId: string; damage_taken?: number }
export interface IngestEvent { victimFighterId: string; killerFighterId: string | null; stockNumber: number; frame: number; percent: number; blastZone: string; sd: boolean; teamKill: boolean; spike: boolean; killMove: number | null }

/** Map a parsed replay's players to fighters using the locked port assignment (home ports first, then away). */
export function mapParsed(parsed: ParsedGame, ports: Record<number, string>) {
  const byIdx = new Map(parsed.lines.map(l => [l.playerIndex, ports[l.port]]));
  for (const [idx, f] of byIdx) if (!f) throw new HttpError(400, 'unmapped_port', `no fighter for player ${idx}`);
  const lines: IngestLine[] = parsed.lines.map(l => ({ ...l, fighterId: byIdx.get(l.playerIndex)! }));
  const events: IngestEvent[] = parsed.events.map(e => ({
    victimFighterId: byIdx.get(e.victim)!, killerFighterId: e.killer === null ? null : byIdx.get(e.killer)!, stockNumber: e.stockNumber,
    frame: e.frame, percent: e.percent, blastZone: e.blastZone, sd: e.sd, teamKill: e.teamKill, spike: e.spike, killMove: e.killMove,
  }));
  return { lines, events };
}

export async function portAssignment(db: Db, setId: string) {
  const ls = await one(db, 'select home_fighters, away_fighters from set_locked_settings where set_id = $1', [setId]);
  const ports: Record<number, string> = {};
  [...ls.home_fighters, ...ls.away_fighters].forEach((f: string, i: number) => { ports[i + 1] = f; });
  return ports;
}

/** Record one finished game. Completes the set (and scores it) once a side reaches the needed wins. */
export async function ingestGame(db: Db, setId: string, input: {
  gameNumber: number; stageId: string; durationFrames: number; endReason: 'stocks' | 'time' | 'crash';
  lines: IngestLine[]; events: IngestEvent[]; source: 'slp' | 'mock' | 'manual'; replayKey?: string; replaySha256?: string; parserVersion?: string;
}, now: Date) {
  const s = await setWithWeek(db, setId);
  if (!['locked', 'live'].includes(s.status)) throw new HttpError(409, 'set_not_running', `set is ${s.status}`);
  const ls = await one(db, 'select * from set_locked_settings where set_id = $1', [setId]);
  const homeF: string[] = ls.home_fighters, awayF: string[] = ls.away_fighters;
  const expected = new Set([...homeF, ...awayF]);
  if (input.lines.length !== expected.size || !input.lines.every(l => expected.has(l.fighterId))) throw new HttpError(400, 'wrong_fighters');
  const homeWon = input.lines.filter(l => homeF.includes(l.fighterId)).some(l => l.game_win);
  const awayWon = input.lines.filter(l => awayF.includes(l.fighterId)).some(l => l.game_win);
  if (homeWon === awayWon) throw new HttpError(400, 'no_winner', 'exactly one side must win');
  const allowed: string[] = ls.stage_pool.games[input.gameNumber] ?? [];
  if (!allowed.includes(input.stageId)) throw new HttpError(400, 'stage_not_in_pool');
  const existing = await maybe(db, 'select id from match_games where set_id = $1 and game_number = $2', [setId, input.gameNumber]);
  if (existing) throw new HttpError(409, 'duplicate_game');
  const winnerTeam = homeWon ? s.home_team_id : s.away_team_id;
  const g = await one(db, `insert into match_games (set_id, game_number, stage_id, status, started_at, ended_at, duration_frames, end_reason, winner_team_id, replay_key, replay_sha256, parser_version)
    values ($1,$2,$3,'complete',$4,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [setId, input.gameNumber, input.stageId, now, input.durationFrames, input.endReason, winnerTeam, input.replayKey ?? null, input.replaySha256 ?? null, input.parserVersion ?? null]);
  const mods = ls.fighter_mods, host = hostOf(s.kind, input.gameNumber);
  for (const [i, f] of [...homeF, ...awayF].entries()) {
    await db.query(`insert into game_participants (game_id, fighter_id, cpu_team_id, port, effective_level, handicap) values ($1,$2,$3,$4,$5,$6)`,
      [g.id, f, homeF.includes(f) ? s.home_team_id : s.away_team_id, i + 1, mods[f].effectiveLevel,
        gameHandicap(mods[f].handicap, homeF.includes(f) === (host === 'home'), ls.home_handicap)]);
  }
  for (const l of input.lines) {
    await db.query(`insert into game_stat_lines (game_id, fighter_id, kos, ko_assists, stocks_lost, sds, team_kills, stocks_remaining, damage_dealt,
      damage_to_partner, damage_taken, spike_kos, item_kos, last_standing, game_win, extras, source)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [g.id, l.fighterId, l.kos, l.ko_assists, l.stocks_lost, l.sds, l.team_kills, l.stocks_remaining, l.damage_dealt, l.damage_to_partner,
        l.damage_taken ?? 0, l.spike_kos, l.item_kos, l.last_standing, l.game_win, { shutout: !!l.shutout, comeback: !!l.comeback }, input.source]);
  }
  for (const e of input.events) {
    await db.query(`insert into stock_events (game_id, victim_fighter_id, stock_number, death_frame, death_percent, blast_zone, killer_fighter_id, kill_move_id, is_sd, is_team_kill, is_spike)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [g.id, e.victimFighterId, e.stockNumber, e.frame, e.percent, e.blastZone, e.killerFighterId, e.killMove, e.sd, e.teamKill, e.spike]);
  }
  const homeGames = s.home_games_won + (homeWon ? 1 : 0), awayGames = s.away_games_won + (homeWon ? 0 : 1);
  const need = Math.ceil(s.best_of / 2);
  const done = homeGames >= need || awayGames >= need;
  await db.query(`update sets set home_games_won = $2, away_games_won = $3, status = $4, winner_team_id = $5, completed_at = $6 where id = $1`,
    [setId, homeGames, awayGames, done ? 'complete' : 'live', done ? (homeGames > awayGames ? s.home_team_id : s.away_team_id) : null, done ? now : null]);
  if (done && s.kind !== 'exhibition') await scoreSet(db, setId); // practice matches never count
  return { gameId: g.id, setComplete: done, score: [homeGames, awayGames] };
}

async function rulesetFor(db: Db, cfg: SeasonConfig, gameId: string) {
  const id = cfg.scoringRulesetId;
  const r = id ? await maybe(db, 'select * from scoring_rulesets where id = $1', [id])
    : await maybe(db, `select * from scoring_rulesets where game_id = $1 or game_id is null order by version desc limit 1`, [gameId]);
  if (!r) throw new HttpError(500, 'no_ruleset');
  return r;
}

export async function scoreSet(db: Db, setId: string) {
  const s = await setWithWeek(db, setId);
  const rs = await rulesetFor(db, s.config, s.game_id);
  const weights: Weights = { ...V1_WEIGHTS, ...rs.weights };
  const lines = await many(db, `select l.*, g.game_number from game_stat_lines l join match_games g on g.id = l.game_id
    where g.set_id = $1 and g.status = 'complete' order by g.game_number`, [setId]);
  const byFighter = new Map<string, any[]>();
  for (const l of lines) byFighter.set(l.fighter_id, [...(byFighter.get(l.fighter_id) ?? []), l]);
  const ls = await one(db, 'select home_fighters from set_locked_settings where set_id = $1', [setId]);
  await db.query('delete from fighter_set_points where set_id = $1 and ruleset_id = $2', [setId, rs.id]);
  for (const [f, games] of byFighter) {
    const onHome = ls.home_fighters.includes(f);
    const won = (s.winner_team_id === s.home_team_id) === onHome;
    const p = setPoints(games.map(g => ({ ...g, shutout: g.extras?.shutout, comeback: g.extras?.comeback })), won, weights, rs.set_win_bonus ?? V1_SET_WIN_BONUS);
    await db.query(`insert into fighter_set_points (set_id, fighter_id, ruleset_id, avg_game_points, set_win_bonus, total, breakdown) values ($1,$2,$3,$4,$5,$6,$7)`,
      [setId, f, rs.id, p.avg_game_points, p.set_win_bonus, p.total, JSON.stringify(p.games.map((g, i) => ({ game: games[i].game_number, ...g })))]);
  }
}

export async function computeStandings(db: Db, seasonId: string, throughWeek: number) {
  const teams = await many(db, `select t.id, d.name division, c.name conference from cpu_teams t join divisions d on d.id = t.division_id
    join conferences c on c.id = d.conference_id where t.season_id = $1`, [seasonId]);
  const results = await many(db, `select s.home_team_id home, s.away_team_id away, s.home_games_won "homeGames", s.away_games_won "awayGames", w.week_number week
    from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and s.kind = 'regular' and s.status = 'complete' and w.week_number <= $2`, [seasonId, throughWeek]);
  return rankStandings(teams, results);
}

/** Playoff seeds and what each team has clinched. Seeds are set once no regular sets are left. */
export async function clinches(db: Db, seasonId: string, rows: Row[], throughWeek: number) {
  const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]);
  const left = await many(db, `select t.id, count(*)::int n from sets s join season_weeks w on w.id = s.week_id join cpu_teams t on t.id in (s.home_team_id, s.away_team_id)
    where s.season_id = $1 and s.kind = 'regular' and s.status <> 'void' and not (s.status = 'complete' and w.week_number <= $2) group by t.id`, [seasonId, throughWeek]);
  if (left.length) return { order: [] as string[], clinch: earlyClinches(rows, new Map(left.map(r => [r.id, r.n])), config.wildcardsPerConference) };
  const seeds = playoffSeeds(rows, config.wildcardsPerConference), order = overallSeedOrder(rows, seeds);
  const clinch = new Map<string, Clinch>(rows.map(r => {
    const seed = order.indexOf(r.id) + 1;
    return [r.id, !seed ? 'eliminated' : seed <= 2 ? 'bye' : seeds.find(x => x.teamId === r.id)!.via];
  }));
  return { order, clinch };
}

export async function snapshotStandings(db: Db, seasonId: string, week: number) {
  const rows = await computeStandings(db, seasonId, week);
  const { order, clinch } = await clinches(db, seasonId, rows, week);
  await db.query('delete from cpu_standings where season_id = $1 and week_number = $2', [seasonId, week]);
  for (const r of rows) {
    const seed = order.indexOf(r.id) + 1 || null;
    await db.query(`insert into cpu_standings values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [seasonId, week, r.id, r.wins, r.losses, r.gamesWon, r.gamesLost, r.divisionRank, r.conferenceRank, seed, clinch.get(r.id) ?? null]);
  }
  return { rows, order };
}

/**
 * Six-team bracket. Round 1 (first playoff week): 3v6, 4v5 (higher seed listed first). Round 2: 1 vs lowest remaining
 * seed, 2 vs the other. Round 3: final. Rounds after the first are created as earlier rounds finish.
 */
export async function createPlayoffRound(db: Db, seasonId: string, round: number) {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const week = await one(db, 'select * from season_weeks where season_id = $1 and week_number = $2', [seasonId, season.regular_weeks + round]);
  let pairs: Array<[string, string, number, number]> = [];
  const slots = await many(db, 'select * from playoff_bracket_slots where season_id = $1 order by round, slot', [seasonId]);
  if (round === 1) {
    const { order } = await snapshotStandings(db, seasonId, season.regular_weeks);
    if (order.length !== 6) throw new HttpError(500, 'bracket', `expected 6 seeds, got ${order.length}`);
    for (const [i, t] of order.entries()) {
      await db.query('insert into playoff_bracket_slots (season_id, round, slot, cpu_team_id, seed) values ($1,0,$2,$3,$2)', [seasonId, i + 1, t]);
    }
    pairs = [[order[2], order[5], 3, 6], [order[3], order[4], 4, 5]];
  } else {
    const prev = await many(db, `select s.winner_team_id, b.seed from playoff_bracket_slots b join sets s on s.id = b.set_id where b.season_id = $1 and b.round = $2`, [seasonId, round - 1]);
    if (prev.some(p => !p.winner_team_id)) throw new HttpError(409, 'round_not_finished');
    const seedOf = new Map(slots.filter(x => x.round === 0).map(x => [x.cpu_team_id, x.seed]));
    const alive = prev.map(p => p.winner_team_id).sort((a, b) => seedOf.get(a) - seedOf.get(b));
    if (round === 2) {
      const [s1, s2] = slots.filter(x => x.round === 0 && x.seed <= 2).sort((a, b) => a.seed - b.seed).map(x => x.cpu_team_id);
      pairs = [[s1, alive[1], 1, seedOf.get(alive[1])], [s2, alive[0], 2, seedOf.get(alive[0])]];
    } else {
      pairs = [[alive[0], alive[1], seedOf.get(alive[0]), seedOf.get(alive[1])]];
    }
  }
  const cfg: SeasonConfig = season.config;
  for (const [slot, [hi, lo]] of pairs.entries()) {
    const set = await one(db, `insert into sets (season_id, week_id, kind, playoff_round, home_team_id, away_team_id, best_of, scheduled_at, status)
      values ($1,$2,'playoff',$3,$4,$5,$6, ((($7::date + 4 + $8::int)::date) + $9::time) at time zone 'America/New_York', 'scheduled') returning id`,
      [seasonId, week.id, round, hi, lo, cfg.bestOfPlayoff, week.starts_at.toISOString().slice(0, 10), 0, cfg.slotTimesEt[slot] ?? '19:00']);
    await db.query('insert into playoff_bracket_slots (season_id, round, slot, cpu_team_id, set_id) values ($1,$2,$3,$4,$5)', [seasonId, round, slot + 1, hi, set.id]);
  }
  await db.query(`update seasons set phase = 'playoffs' where id = $1`, [seasonId]);
  return pairs;
}

export async function oddsForSet(db: Db, setId: string) {
  const s = await setWithWeek(db, setId);
  const ls = await maybe(db, 'select fighter_mods, home_fighters, away_fighters from set_locked_settings where set_id = $1', [setId]);
  if (ls) {
    const levels = (side: string[]) => side.map(f => ls.fighter_mods[f].effectiveLevel);
    return setOdds(levels(ls.home_fighters), levels(ls.away_fighters), s.best_of);
  }
  const week = s.week_number ?? 1;
  const h = await teamChemistry(db, s.home_team_id, week, s.config);
  const a = await teamChemistry(db, s.away_team_id, week, s.config);
  return setOdds(h.map(f => f.effectiveLevel), a.map(f => f.effectiveLevel), s.best_of);
}
