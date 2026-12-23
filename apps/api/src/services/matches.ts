// CPU league runtime: rosters per week, chemistry, settings lock, game ingest, set completion, standings, playoffs.

import { seasonAtOnce } from '../domain/teamSize.js';
import { randomInt } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { bracketShape, chemistry, earlyClinches, fixedPairs, roundPairs, standings as rankStandings, playoffSeeds, overallSeedOrder, type Clinch, type Row } from '../domain/cpuLeague.js';
import { setPoints, V1_SET_WIN_BONUS, V1_WEIGHTS, type StatLine, type Weights } from '../domain/scoring.js';
import { setOdds } from '../domain/odds.js';
import { slotPlace } from '../domain/schedule.js';
import type { ParsedGame } from '../parser/slp.js';
import type { SeasonConfig } from './season.js';
import { matchSummons, openers, outOfPool } from './summons.js';
import { drawSong, songVotes } from './music.js';
import { managerSeeds } from '../domain/managerRules.js';
import { lockMatch } from './managerWeek.js';
import { cutFor, matchLength, matchRules, setting } from './settings.js';

export async function teamFighters(db: Db, teamId: string, week: number) {
  return many(db, `select m.fighter_id, m.from_week, m.joined_via, m.chemistry_offset, f.level from cpu_team_memberships m join fighters f on f.id = m.fighter_id
    where m.cpu_team_id = $1 and m.from_week <= $2 and (m.to_week is null or m.to_week >= $2) order by m.position nulls last, m.from_week, m.fighter_id`, [teamId, week]);
}

export async function teamChemistry(db: Db, teamId: string, week: number, cfg: SeasonConfig) {
  const mem = await teamFighters(db, teamId, week);
  if (!mem.length) return []; // a manager season's team before its first match
  if (mem.length === 1 || cfg.manager) return mem.map(m => ({ fighterId: m.fighter_id, level: m.level, setsTogether: 0, state: 'neutral' as const, levelMod: 0, handicapMod: 0, effectiveLevel: m.level as number })); // nobody to have chemistry with
  const formed = Math.max(...mem.map(m => m.from_week));
  const newPair = mem.some(m => m.from_week === formed && m.joined_via !== 'initial');
  // An admin's adjustment belongs to one pair: both partners carry the same value, and a new partner starts without it.
  const offset = mem.every(m => m.chemistry_offset === mem[0].chemistry_offset) ? mem[0]?.chemistry_offset ?? 0 : 0;
  const { n: played } = await one(db, `select count(*)::int n from sets s join season_weeks w on w.id = s.week_id
    join set_locked_settings l on l.set_id = s.id and (l.home_fighters @> $4::jsonb or l.away_fighters @> $4::jsonb)
    where (s.home_team_id = $1 or s.away_team_id = $1) and s.status = 'complete' and w.week_number >= $2 and w.week_number <= $3`,
    [teamId, formed, week, JSON.stringify(mem.map(m => m.fighter_id))]);
  const n = Math.max(0, played + offset);
  return mem.map(m => ({ fighterId: m.fighter_id, level: m.level, setsTogether: n, ...chemistry(n, newPair, m.level, cfg.chemistry) }));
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
  const cfg: SeasonConfig = s.config, rules = matchRules(cfg, s), own = s.overrides ?? {};
  const week = s.week_number ?? 1;
  // In a manager season the owners' hidden choices come into play now, and not a moment sooner.
  const plan = cfg.manager && s.kind !== 'exhibition' ? await lockMatch(db, setId, now) : null;
  const home = await teamChemistry(db, s.home_team_id, week, cfg);
  const away = await teamChemistry(db, s.away_team_id, week, cfg);
  const lineup = { who: setting(cfg, 'lineup.who'), playAll: setting(cfg, 'lineup.playAll'), atOnce: seasonAtOnce(cfg, s.game_id) };
  const homeOrder = await turnOrder(db, setId, s.home_team_id, home.map(f => f.fighterId), lineup), awayOrder = await turnOrder(db, setId, s.away_team_id, away.map(f => f.fighterId), lineup);
  const pool = async (teamId: string) => many(db, `select stage_id, protected_through_week from home_stage_pool_entries
    where cpu_team_id = $1 and from_week <= $2 and (to_week is null or to_week >= $2)`, [teamId, week]);
  const results = await many(db, `select q.type, q.result, w.cpu_team_id from vote_questions q join vote_windows w on w.id = q.window_id
    where w.set_id = $1 and w.status in ('closed','applied') and q.result is not null`, [setId]);
  const banned = new Set<string>(), protectedIds = new Set<string>();
  let frequency = rules.itemFrequency, smashBall = true; // Smash Balls stay on unless the home fans vote them off
  for (const r of results) {
    for (const v of r.result?.values ?? (r.result?.value ? [r.result.value] : [])) {
      if (r.type === 'stage_protect') protectedIds.add(v.stageId);
      if (r.type === 'stage_ban') banned.add(v.stageId);
      if (r.type === 'item_frequency' && r.cpu_team_id === s.home_team_id && own.itemFrequencyDefault == null) frequency = v.frequency;
      if (r.type === 'smash_ball' && r.cpu_team_id === s.home_team_id) smashBall = v.on !== false;
    }
  }
  if (plan) {
    for (const x of plan.banned) banned.add(x);
    for (const x of plan.protected) protectedIds.add(x);
    if (own.itemFrequencyDefault == null) frequency = plan.frequency as typeof frequency;
    smashBall = plan.smashBall;
  }
  const usable = (p: any[]) => {
    const ok = p.filter(x => !banned.has(x.stage_id) || protectedIds.has(x.stage_id) || (x.protected_through_week ?? 0) >= week).map(x => x.stage_id);
    return ok.length ? ok : p.map(x => x.stage_id); // never leave a pool empty
  };
  const homePool = usable(await pool(s.home_team_id));
  const awayPool = usable(await pool(s.away_team_id));
  const games: Record<string, string[]> = {};
  for (let g = 1; g <= s.best_of; g++) games[g] = own.stages?.[g] ? [own.stages[g]] : hostOf(s.kind, g) === 'away' ? awayPool : homePool;
  // The song for each stage a game could be on, drawn from its host's fans' votes. Without votes the game picks.
  const songs: Record<string, Record<string, string>> = {};
  if (plan) {
    for (const [g, stages] of Object.entries(games)) {
      const mine = plan.songs[hostOf(s.kind, +g)], set = stages.filter(stage => mine[stage]).map(stage => [stage, mine[stage]!]);
      if (set.length) songs[g] = Object.fromEntries(set);
    }
  } else if (setting(cfg, 'votes.music')) {
    const votes = { home: await songVotes(db, s.home_team_id, week), away: await songVotes(db, s.away_team_id, week) };
    for (const [g, stages] of Object.entries(games)) {
      const drawn = stages.flatMap(stage => { const v = votes[hostOf(s.kind, +g)].get(stage); return v ? [[stage, drawSong(v)]] : []; });
      if (drawn.length) songs[g] = Object.fromEntries(drawn);
    }
  }
  const held = await many(db, `select item_id, cpu_team_id, (select kind from items i where i.id = item_id) kind from item_ownerships where cpu_team_id = any($1) and from_week <= $2 and (to_week is null or to_week >= $2)`,
    [[s.home_team_id, s.away_team_id], week]);
  const owned = held.filter(r => r.kind === 'item'), outside = outOfPool(cfg);
  let items: string[] = own.itemIds ?? owned.map(r => r.item_id);
  if (own.itemIds && outside.length) { // chosen for this match before teams had their own Pokémon
    const gone = new Set((await many(db, 'select id from items where game_id = $1 and slug = any($2)', [s.game_id, outside])).map(r => r.id));
    items = items.filter(i => !gone.has(i));
  }
  // Items every match of the season has, such as Brawl's Smash Ball. Nobody owns them. The home fans can vote the Smash Ball off.
  // Poké Balls and Assist Trophies are among them once teams have their own Pokémon and Assist Trophies.
  const always = [...(cfg.alwaysItems ?? []), ...openers(cfg)].filter(slug => slug !== 'smash-ball' || (setting(cfg, 'smashBalls') && smashBall));
  if (always.length) {
    const rows = await many(db, 'select id from items where game_id = $1 and slug = any($2)', [s.game_id, always]);
    for (const a of rows) if (!items.includes(a.id)) items.push(a.id);
  }
  const itemOwners = Object.fromEntries(owned.filter(r => items.includes(r.item_id)).map(r => [r.item_id, r.cpu_team_id === s.home_team_id ? 'home' : 'away']));
  const summons = await matchSummons(db, { id: s.season_id, game_id: s.game_id, config: cfg }, held.map(r => ({ id: r.item_id, kind: r.kind, owner: r.cpu_team_id === s.home_team_id ? 'home' : 'away' })), own.summons, week, n => randomInt(0, n), plan?.owned);
  // A match can leave chemistry out, and give a fighter a level or handicap of its own. The home boost comes on top.
  const mods = Object.fromEntries([...home, ...away].map(f => {
    const mine = own.fighters?.[f.fighterId], plain = own.chemistry === false;
    return [f.fighterId, { level: f.level, effectiveLevel: mine?.level ?? (plain ? f.level : f.effectiveLevel),
      handicap: mine?.handicap ?? rules.baseHandicap + (plain ? 0 : f.handicapMod), chemistry: plain ? 'neutral' : f.state }];
  }));
  const characters = Object.fromEntries((await many(db, 'select f.id, c.slug, c.internal_id from fighters f join characters c on c.id = f.character_id where f.id = any($1)',
    [Object.keys(mods)])).map(f => [f.id, { slug: f.slug, internalId: f.internal_id }]));
  const row = await one(db, `insert into set_locked_settings (set_id, locked_at, stage_pool, item_ids, item_frequency, fighter_mods, rng_delay_frames, home_fighters, away_fighters,
    item_owners, home_handicap, rules, characters, songs, lineup, summons) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning *`,
    [setId, now, { games }, JSON.stringify(items), frequency, mods, randomInt(0, 600),
      JSON.stringify(homeOrder), JSON.stringify(awayOrder), itemOwners, rules.homeHandicap, { stocks: rules.stocks, timerMinutes: rules.timerMinutes, teamAttack: rules.teamAttack }, characters, songs,
      lineup, JSON.stringify(summons)]);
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

/** How many fighters a team can have. One is a season without teams (domain/singles.ts). Six all play within a best of three. */
export const TEAM_SIZES: [number, number] = [1, 6];
/** `atOnce`: how many of a side are in a game together. Matches locked before it existed have two. */
export type Lineup = { who: string; playAll: boolean; atOnce?: number } | null | undefined;

/** The pairs of a bigger team in turn. Three: AB, BC, CA. Every size sends everyone once before anyone waits twice, then new pairs. */
const TURNS: Record<number, string[]> = {
  3: ['AB', 'BC', 'CA'], 4: ['AB', 'CD', 'AC', 'BD', 'AD', 'BC'], 5: ['AB', 'CD', 'EA', 'BC', 'DE'],
  6: ['AB', 'CD', 'EF', 'AC', 'BE', 'DF', 'AD', 'BF', 'CE', 'AE', 'BD', 'CF', 'AF', 'BC', 'DE'],
};

/** Who plays a game for one side. A team that fits plays every game; a bigger one takes turns, or always sends its first fighters. */
export function gameLineup(fighters: string[], gameNumber: number, lineup?: Lineup): string[] {
  const atOnce = lineup?.atOnce ?? 2, n = fighters.length, out = n - atOnce;
  if (out <= 0) return fighters;
  if (lineup?.who === 'first') return fighters.slice(0, atOnce);
  if (atOnce > 2) { // the ones sitting out change every game, in order
    const resting = new Set(Array.from({ length: out }, (_, i) => ((gameNumber - 1) * out + i) % n));
    return fighters.filter((_, i) => !resting.has(i));
  }
  const turns = TURNS[n]!;
  return [...turns[(gameNumber - 1) % turns.length]!].map(c => fighters[c.charCodeAt(0) - 65]!);
}

/** The order a team takes its turns in. It moves on by one fighter each match, so the extra game in a match isn't always the same fighter's. */
export const movedOn = (fighters: string[], matches: number) => [...fighters.slice(matches % fighters.length), ...fighters.slice(0, matches % fighters.length)];
async function turnOrder(db: Db, setId: string, teamId: string, fighters: string[], lineup: NonNullable<Lineup>) {
  if (fighters.length <= lineup.atOnce! || lineup.who === 'first') return fighters;
  const { n } = await one(db, 'select count(*)::int n from set_locked_settings l join sets s on s.id = l.set_id where (s.home_team_id = $1 or s.away_team_id = $1) and s.id <> $2', [teamId, setId]);
  return movedOn(fighters, n);
}

/** Teams that take turns play every regular-season game, so everyone gets their turn; playoffs stop when a side has won. */
export function playsAllGames(kind: string, homeFighters: string[], awayFighters: string[], lineup?: Lineup) {
  return kind === 'regular' && Math.max(homeFighters.length, awayFighters.length) > (lineup?.atOnce ?? 2) && lineup?.who !== 'first' && lineup?.playAll !== false;
}

/** Ports for one game: the home lineup on 1 and 2, the away lineup after it. */
export async function portAssignment(db: Db, setId: string, gameNumber: number) {
  const ls = await one(db, 'select home_fighters, away_fighters, lineup from set_locked_settings where set_id = $1', [setId]);
  const ports: Record<number, string> = {};
  [...gameLineup(ls.home_fighters, gameNumber, ls.lineup), ...gameLineup(ls.away_fighters, gameNumber, ls.lineup)].forEach((f: string, i: number) => { ports[i + 1] = f; });
  return ports;
}

/** Record one finished game. Completes the set (and scores it) once a side reaches the needed wins. */
export async function ingestGame(db: Db, setId: string, input: {
  gameNumber: number; stageId: string; songId?: string | null; durationFrames: number; endReason: 'stocks' | 'time' | 'crash';
  lines: IngestLine[]; events: IngestEvent[]; source: 'slp' | 'memory' | 'mock' | 'manual'; replayKey?: string; replaySha256?: string; parserVersion?: string;
}, now: Date) {
  const s = await setWithWeek(db, setId);
  if (!['locked', 'live'].includes(s.status)) throw new HttpError(409, 'set_not_running', `set is ${s.status}`);
  const ls = await one(db, 'select * from set_locked_settings where set_id = $1', [setId]);
  const homeF: string[] = gameLineup(ls.home_fighters, input.gameNumber, ls.lineup), awayF: string[] = gameLineup(ls.away_fighters, input.gameNumber, ls.lineup);
  const expected = new Set([...homeF, ...awayF]);
  if (input.lines.length !== expected.size || !input.lines.every(l => expected.has(l.fighterId))) throw new HttpError(400, 'wrong_fighters');
  const homeWon = input.lines.filter(l => homeF.includes(l.fighterId)).some(l => l.game_win);
  const awayWon = input.lines.filter(l => awayF.includes(l.fighterId)).some(l => l.game_win);
  if (homeWon === awayWon) throw new HttpError(400, 'no_winner', 'exactly one side must win');
  const allowed: string[] = ls.stage_pool.games[input.gameNumber] ?? [];
  if (!allowed.includes(input.stageId)) throw new HttpError(400, 'stage_not_in_pool');
  const existing = await maybe(db, 'select id from match_games where set_id = $1 and game_number = $2', [setId, input.gameNumber]);
  if (existing) throw new HttpError(409, 'duplicate_game');
  // Only the song that was drawn for this game is recorded, and only when the match PC says it set it.
  const song = input.songId && ls.songs[input.gameNumber]?.[input.stageId] === input.songId ? input.songId : null;
  const winnerTeam = homeWon ? s.home_team_id : s.away_team_id;
  const g = await one(db, `insert into match_games (set_id, game_number, stage_id, status, started_at, ended_at, duration_frames, end_reason, winner_team_id, replay_key, replay_sha256, parser_version, song_id)
    values ($1,$2,$3,'complete',$4,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [setId, input.gameNumber, input.stageId, now, input.durationFrames, input.endReason, winnerTeam, input.replayKey ?? null, input.replaySha256 ?? null, input.parserVersion ?? null, song]);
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
        l.damage_taken ?? 0, l.spike_kos, l.item_kos, l.last_standing && expected.size > 2, l.game_win, { shutout: !!l.shutout, comeback: !!l.comeback }, input.source]);
  }
  for (const e of input.events) {
    await db.query(`insert into stock_events (game_id, victim_fighter_id, stock_number, death_frame, death_percent, blast_zone, killer_fighter_id, kill_move_id, is_sd, is_team_kill, is_spike)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [g.id, e.victimFighterId, e.stockNumber, e.frame, e.percent, e.blastZone, e.killerFighterId, e.killMove, e.sd, e.teamKill, e.spike]);
  }
  const homeGames = s.home_games_won + (homeWon ? 1 : 0), awayGames = s.away_games_won + (homeWon ? 0 : 1);
  const need = Math.ceil(s.best_of / 2);
  const done = playsAllGames(s.kind, ls.home_fighters, ls.away_fighters, ls.lineup) ? homeGames + awayGames >= s.best_of : homeGames >= need || awayGames >= need;
  await db.query(`update sets set home_games_won = $2, away_games_won = $3, status = $4, winner_team_id = $5, completed_at = $6 where id = $1`,
    [setId, homeGames, awayGames, done ? 'complete' : 'live', done ? (homeGames > awayGames ? s.home_team_id : s.away_team_id) : null, done ? now : null]);
  if (done && s.kind !== 'exhibition') await scoreSet(db, setId); // practice matches never count
  return { gameId: g.id, setComplete: done, score: [homeGames, awayGames] };
}

export async function rulesetFor(db: Db, cfg: SeasonConfig, gameId: string) {
  const id = cfg.scoringRulesetId;
  const r = id ? await maybe(db, 'select * from scoring_rulesets where id = $1', [id])
    : await maybe(db, `select * from scoring_rulesets where game_id = $1 or game_id is null order by version desc limit 1`, [gameId]);
  if (!r) throw new HttpError(500, 'no_ruleset');
  return r;
}

/** Scores a finished set. A set that was scored before keeps its scoring version, unless it's being moved to the current one. */
export async function scoreSet(db: Db, setId: string, useCurrent = false) {
  const s = await setWithWeek(db, setId);
  const before = useCurrent ? null : await maybe(db, 'select r.* from fighter_set_points p join scoring_rulesets r on r.id = p.ruleset_id where p.set_id = $1 limit 1', [setId]);
  const rs = before ?? await rulesetFor(db, s.config, s.game_id);
  const weights: Weights = { ...V1_WEIGHTS, ...rs.weights };
  const lines = await many(db, `select l.*, g.game_number from game_stat_lines l join match_games g on g.id = l.game_id
    where g.set_id = $1 and g.status = 'complete' order by g.game_number`, [setId]);
  const byFighter = new Map<string, any[]>();
  for (const l of lines) byFighter.set(l.fighter_id, [...(byFighter.get(l.fighter_id) ?? []), l]);
  const ls = await one(db, 'select home_fighters from set_locked_settings where set_id = $1', [setId]);
  await db.query('delete from fighter_set_points where set_id = $1', [setId]);
  for (const [f, games] of byFighter) {
    const onHome = ls.home_fighters.includes(f);
    const won = (s.winner_team_id === s.home_team_id) === onHome;
    const p = setPoints(games.map(g => ({ ...g, shutout: g.extras?.shutout, comeback: g.extras?.comeback })), won, weights, rs.set_win_bonus ?? V1_SET_WIN_BONUS);
    await db.query(`insert into fighter_set_points (set_id, fighter_id, ruleset_id, avg_game_points, set_win_bonus, total, breakdown) values ($1,$2,$3,$4,$5,$6,$7)`,
      [setId, f, rs.id, p.avg_game_points, p.set_win_bonus, p.total, JSON.stringify(p.games.map((g, i) => ({ game: games[i].game_number, ...g })))]);
  }
}

/** The teams and the regular-season results up to a week. Leaves out `without`, to see the table as it was before that match. */
export async function seasonResults(db: Db, seasonId: string, throughWeek: number, without: string | string[] | null = null) {
  const teams = await many(db, `select t.id, d.name division, c.name conference from cpu_teams t join divisions d on d.id = t.division_id
    join conferences c on c.id = d.conference_id where t.season_id = $1`, [seasonId]);
  const results = await many(db, `select s.home_team_id home, s.away_team_id away, s.home_games_won "homeGames", s.away_games_won "awayGames", w.week_number week
    from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and s.kind = 'regular' and s.status = 'complete' and w.week_number <= $2 and s.id <> all($3::uuid[])`, [seasonId, throughWeek, [without ?? []].flat()]);
  // In a manager season fantasy points are the first tiebreaker (R).
  if (await maybe(db, `select 1 from seasons where id = $1 and mode = 'manager'`, [seasonId])) {
    const points = new Map((await many(db, `select case when l.home_fighters ? p.fighter_id::text then s.home_team_id else s.away_team_id end team, sum(p.total)::float points from fighter_set_points p join sets s on s.id = p.set_id
      join season_weeks w on w.id = s.week_id join set_locked_settings l on l.set_id = s.id where s.season_id = $1 and s.kind = 'regular' and s.status = 'complete' and w.week_number <= $2 and s.id <> all($3::uuid[]) group by 1`, [seasonId, throughWeek, [without ?? []].flat()])).map(r => [r.team, Math.round(r.points * 100) / 100]));
    for (const t of teams) t.points = points.get(t.id) ?? 0;
  }
  return { teams, results };
}

export async function computeStandings(db: Db, seasonId: string, throughWeek: number) {
  const { teams, results } = await seasonResults(db, seasonId, throughWeek);
  const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]);
  return rankStandings(teams, results, setting(config, 'standings.tiebreak'));
}

/** Playoff seeds and what each team has clinched. Seeds are set once no regular sets are left. */
export async function clinches(db: Db, seasonId: string, rows: Row[], throughWeek: number) {
  const { config, mode } = await one(db, 'select config, mode from seasons where id = $1', [seasonId]);
  const left = await many(db, `select t.id, count(*)::int n from sets s join season_weeks w on w.id = s.week_id join cpu_teams t on t.id in (s.home_team_id, s.away_team_id)
    where s.season_id = $1 and s.kind = 'regular' and s.status <> 'void' and not (s.status = 'complete' and w.week_number <= $2) group by t.id`, [seasonId, throughWeek]);
  if (mode === 'manager') {
    if (left.length) return { order: [] as string[], clinch: new Map<string, Clinch>() };
    const seat = new Map((await many(db, 'select id, seat from cpu_teams where season_id = $1', [seasonId])).map(t => [t.id, t.seat])), order = managerSeeds(rows, id => seat.get(id), config.manager.places), { byes } = bracketShape(order.length);
    return { order, clinch: new Map<string, Clinch>(rows.map(r => { const seed = order.indexOf(r.id) + 1; return [r.id, !seed ? 'eliminated' : seed <= byes ? 'bye' : 'playoff']; })) };
  }
  const cut = cutFor(config), seeds = playoffSeeds(rows, cut), order = overallSeedOrder(rows, seeds, cut), { byes } = bracketShape(order.length);
  if (left.length) return { order: [] as string[], clinch: earlyClinches(rows, new Map(left.map(r => [r.id, r.n])), cut, byes) };
  const clinch = new Map<string, Clinch>(rows.map(r => {
    const seed = order.indexOf(r.id) + 1;
    return [r.id, !seed ? 'eliminated' : seed <= byes ? 'bye' : cut.from !== 'divisions' && r.divisionRank !== 1 ? 'playoff' : seeds.find(x => x.teamId === r.id)!.via];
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

/** Who meets whom in a round, from the seeds and the results so far. */
export async function roundTeams(db: Db, seasonId: string, round: number): Promise<Array<[string, string]>> {
  const seeds = await many(db, 'select cpu_team_id, seed from playoff_bracket_slots where season_id = $1 and round = 0 order by seed', [seasonId]);
  const seedOf = new Map<string, number>(seeds.map(x => [x.cpu_team_id, x.seed])), { byes, rounds } = bracketShape(seeds.length);
  const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]), fixed = setting(config, 'playoffs.bracket') === 'fixed';
  const teamOf = new Map<number, string>(seeds.map(x => [x.seed, x.cpu_team_id]));
  /** The bracket's own pairs. If an admin moved teams to other matches they can't be made, so the best seed left meets the worst. */
  const pairUp = (alive: string[], waiting = 0) => {
    const own = fixed ? fixedPairs(alive.map(t => seedOf.get(t)!), 2 ** rounds, round) : [];
    return own.length * 2 === alive.length - waiting ? own.map(([a, b]) => [teamOf.get(a)!, teamOf.get(b)!] as [string, string]) : roundPairs(alive.slice(waiting));
  };
  if (round === 1) return pairUp(seeds.map(x => x.cpu_team_id), byes);
  const prev = await many(db, `select s.winner_team_id from playoff_bracket_slots b join sets s on s.id = b.set_id where b.season_id = $1 and b.round = $2`, [seasonId, round - 1]);
  if (prev.some(p => !p.winner_team_id)) throw new HttpError(409, 'round_not_finished');
  const rested = round === 2 ? seeds.slice(0, byes).map(x => x.cpu_team_id) : [];
  return pairUp([...rested, ...prev.map(p => p.winner_team_id)].sort((a, b) => seedOf.get(a)! - seedOf.get(b)!));
}

/**
 * One round of the bracket, best remaining seed against worst. The top seeds skip round 1 when the number of teams isn't a
 * power of two: with six, 1 and 2 wait while 3v6 and 4v5 play. Rounds after the first are created as earlier rounds finish.
 */
export async function createPlayoffRound(db: Db, seasonId: string, round: number) {
  const season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const week = await one(db, 'select * from season_weeks where season_id = $1 and week_number = $2', [seasonId, season.regular_weeks + round]);
  if (round === 1) {
    const { order } = await snapshotStandings(db, seasonId, season.regular_weeks);
    const { rounds } = bracketShape(order.length);
    if (order.length < 2 || rounds !== season.playoff_rounds) throw new HttpError(500, 'bracket', `${order.length} seeds don't fit ${season.playoff_rounds} rounds`);
    for (const [i, t] of order.entries()) {
      await db.query('insert into playoff_bracket_slots (season_id, round, slot, cpu_team_id, seed) values ($1,0,$2,$3,$2)', [seasonId, i + 1, t]);
    }
  }
  const cfg: SeasonConfig = season.config, pairs = await roundTeams(db, seasonId, round), times = cfg.slotTimesEt;
  const firstDay = Math.max(0, Math.min(4, 7 - Math.ceil(pairs.length / times.length))); // Friday, or earlier if they wouldn't fit
  for (const [slot, [hi, lo]] of pairs.entries()) {
    const at = slotPlace(firstDay + Math.floor(slot / times.length), times[slot % times.length]!, false); // a time from 24:00 is after midnight
    const set = await one(db, `insert into sets (season_id, week_id, kind, playoff_round, home_team_id, away_team_id, best_of, scheduled_at, status)
      values ($1,$2,'playoff',$3,$4,$5,$6, ((($7::date + $8::int)::date) + $9::time) at time zone 'America/New_York', 'scheduled') returning id`,
      [seasonId, week.id, round, hi, lo, matchLength(cfg, { kind: 'playoff' }), week.starts_at.toISOString().slice(0, 10), at.day, at.time]);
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
  if (!h.length || !a.length) return { home: 0.5, away: 0.5 }; // a manager season's lineups aren't known yet
  return setOdds(h.map(f => f.effectiveLevel), a.map(f => f.effectiveLevel), s.best_of);
}
