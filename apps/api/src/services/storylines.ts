// What the show has to say about a match: short lines written from the season's own records. Every line that could be said is
// worked out first, then the best few are kept. There are no predictions here, and nothing about fantasy leagues or their owners.

import { isSingles } from '../domain/singles.js';
import { many, maybe, one, type Db } from '../db.js';
import { hasChemistry, bracketShape, earlyClinches, overallSeedOrder, playoffSeeds, standings as rank, type Row, type SetResult, type TeamInfo } from '../domain/cpuLeague.js';
import { cutFor, setting } from './settings.js';
import { gamePoints, V1_WEIGHTS } from '../domain/scoring.js';
import { rulesetFor, seasonResults, teamChemistry } from './matches.js';

export interface Story { key: string; kind: string; text: string }
/** `change` is a trade, swap or anything else new, which always goes first. `team` is who it is about. */
export interface Candidate extends Story { score: number; change?: boolean; team?: string }

/** How many lines a screen has, from the season's settings. */
export const linesOn = (config: any, part: string): number => setting(config, part === 'pregame' ? 'show.storiesPregame' : part === 'wrapup' ? 'show.storiesWrapup' : 'show.storiesGame');
const RECENT_MATCHES = 3; // a change is news for a team's first three matches after it
const MIN_VOTES = 3, MIN_RUN = 3, MIN_HOME = 3, MIN_STAGE_GAMES = 3, MIN_GRUDGE = 5, MIN_FORM = 4, MIN_SDS = 3, MIN_TABLE = 3, MILESTONE = 25;

const poss = (name: string) => `${name}${name.endsWith('s') ? '’' : '’s'}`;
const has = (name: string) => name === 'Ice Climbers' ? 'have' : 'has';
const is = (name: string) => name === 'Ice Climbers' ? 'are' : 'is';
const record = (w: number, l: number) => `${w}–${l}`;
const listed = (names: string[]) => names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const times = (n: number) => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
const avg = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

interface Played { id: string; week: number; home: string; away: string; winner: string; homeGames: number; awayGames: number }

/** Everything the lines are made from, as it stood just before `set`. */
async function facts(db: Db, set: any) {
  const season = await one(db, 'select * from seasons where id = $1', [set.season_id]);
  const week: number = (await one(db, 'select week_number from season_weeks where id = $1', [set.week_id])).week_number;
  const teams = new Map((await many(db, 'select id, name from cpu_teams where season_id = $1', [season.id])).map(t => [t.id as string, t.name as string]));
  const fighters = new Map((await many(db, `select f.id, f.level, coalesce(f.nickname, c.name) name from fighters f join characters c on c.id = f.character_id where f.season_id = $1`, [season.id]))
    .map(f => [f.id as string, f as { id: string; level: number; name: string }]));
  const played: Played[] = await many(db, `select s.id, w.week_number week, s.home_team_id home, s.away_team_id away, s.winner_team_id winner, s.home_games_won "homeGames", s.away_games_won "awayGames"
    from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and s.kind <> 'exhibition' and s.status = 'complete' and s.id <> $2 and s.scheduled_at < $3 order by s.scheduled_at`, [season.id, set.id, set.scheduled_at]);
  const members = await many(db, `select m.* from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1 order by m.from_week`, [season.id]);
  const points = await many(db, `select p.fighter_id, p.total, s.id set_id from fighter_set_points p join sets s on s.id = p.set_id
    where s.season_id = $1 and s.kind <> 'exhibition' and s.id <> $2 and s.scheduled_at < $3 order by s.scheduled_at`, [season.id, set.id, set.scheduled_at]);
  return {
    set: set.id as string, season, week, fighters, played, members, points,
    team: (id: string) => teams.get(id) ?? 'A team',
    /** The right verb after a team's name: teams have, but in a season without teams Mario has. */
    verb: (id: string, many: string, single: string) => (isSingles(season.config) && teams.get(id) !== 'Ice Climbers' ? single : many),
    singles: isSingles(season.config),
    fighter: (id: string) => fighters.get(id)?.name ?? 'A fighter',
    of: (id: string) => played.filter(p => p.home === id || p.away === id),
    wl: (id: string, list: Played[]) => ({ w: list.filter(p => p.winner === id).length, l: list.filter(p => p.winner !== id).length }),
    /** Who is on a team this week. */
    now: (teamId: string) => members.filter(m => m.cpu_team_id === teamId && m.from_week <= week && (m.to_week === null || m.to_week >= week)),
  };
}
type Facts = Awaited<ReturnType<typeof facts>>;

/** How the fans voted, only when enough of them did for a share to mean anything. Never before the vote has closed. */
async function voteShare(db: Db, questionId: string | null) {
  const q = questionId && await maybe(db, `select q.result from vote_questions q join vote_windows w on w.id = q.window_id where q.id = $1 and w.status in ('closed','applied')`, [questionId]);
  const r = q && q.result, all = r?.totals ? Object.values<number>(r.totals).reduce((a, b) => a + b, 0) : 0;
  return r?.optionId && r.votes >= MIN_VOTES && all ? ` The fans’ vote was ${Math.round(100 * r.totals[r.optionId] / all)}% yes.` : '';
}

/** How it has gone since a change that took effect in `week`, or null once it is old news. */
function since(f: Facts, teamId: string, week: number) {
  const list = f.of(teamId).filter(p => p.week >= week), { w, l } = f.wl(teamId, list);
  if (list.length >= RECENT_MATCHES) return null;
  return { first: !list.length, score: 100 - list.length * 3, text: list.length ? ` They’re ${record(w, l)} since.` : ' Tonight is the first match since.' };
}

async function changes(db: Db, f: Facts, teamId: string, rival: string): Promise<Candidate[]> {
  const out: Candidate[] = [], name = f.team(teamId), mine = f.now(teamId), add = (c: Omit<Candidate, 'change' | 'team'>) => out.push({ ...c, change: true, team: teamId });
  for (const m of mine.filter(m => m.from_week > 1)) {
    const s = since(f, teamId, m.from_week), got = f.fighter(m.fighter_id);
    if (!s) continue;
    if (m.joined_via === 'trade') {
      const t = await maybe(db, `select * from cpu_trades where season_id = $1 and status = 'completed' and effective_week = $2 and $3 in (fighter_a_id, fighter_b_id)`, [f.season.id, m.from_week, m.fighter_id]);
      if (!t) continue; // moved by an admin
      const sideA = t.team_a_id === teamId, gave = f.fighter(sideA ? t.fighter_a_id : t.fighter_b_id), other = sideA ? t.team_b_id : t.team_a_id;
      // Once they have met since the trade, there is nothing left to find out.
      if (other === rival && !f.of(teamId).some(p => p.week >= m.from_week && (p.home === rival || p.away === rival))) add({ key: `trade:${t.id}`, kind: 'Trade', score: 110, text: `These two made a trade after week ${m.from_week - 1}: ${got} to ${name}, ${gave} to ${f.team(other)}. Now they find out who got the better deal.` });
      else add({ key: `trade:${t.id}`, kind: 'Trade', score: s.score, text: `${name} sent ${gave} to ${f.team(other)} for ${got} after week ${m.from_week - 1}.${await voteShare(db, sideA ? t.approval_a_question_id : t.approval_b_question_id)}${s.text}` });
    } else if (m.joined_via === 'blind_swap') {
      const e = await maybe(db, `select e.fighter_id, r.id from blind_swap_entries e join blind_swap_rounds r on r.id = e.round_id where r.season_id = $1 and r.week_number = $2 and e.cpu_team_id = $3 and e.received_fighter_id = $4`, [f.season.id, m.from_week - 1, teamId, m.fighter_id]);
      if (e) add({ key: `swap:${e.id}:${teamId}`, kind: 'Blind swap', score: s.score - 1, text: `${name} threw ${f.fighter(e.fighter_id)} into the week ${m.from_week - 1} blind swap and drew ${got}.${s.first ? ' No refunds.' : s.text}` });
    }
  }
  // Facing an old team or an old partner, however long ago that was.
  for (const m of mine) {
    const before = f.members.find(x => x.fighter_id === m.fighter_id && x.cpu_team_id === rival && x.to_week !== null && x.to_week < m.from_week), who = f.fighter(m.fighter_id);
    if (before) add({ key: `return:${m.fighter_id}:${rival}`, kind: 'Old team', score: 98, text: `${who} played for ${f.team(rival)} until week ${before.to_week}. Tonight ${who} ${is(who)} on the other side.` });
    for (const o of f.now(rival)) {
      const until = f.members.filter(a => a.fighter_id === m.fighter_id).flatMap(a => f.members
        .filter(b => b.fighter_id === o.fighter_id && b.cpu_team_id === a.cpu_team_id && a.from_week <= (b.to_week ?? 99) && b.from_week <= (a.to_week ?? 99)).map(b => Math.min(a.to_week ?? 99, b.to_week ?? 99)));
      if (until.length) add({ key: `partners:${[m.fighter_id, o.fighter_id].sort().join(':')}`, kind: 'Old partners', score: 97, text: `${who} and ${f.fighter(o.fighter_id)} were partners until week ${Math.max(...until)}. Tonight they’re on opposite sides.` });
    }
  }
  for (const o of await many(db, `select o.*, i.name, i.kind from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = $1 and o.from_week > 1 and o.from_week <= $2 and (o.to_week is null or o.to_week >= $2)`, [teamId, f.week])) {
    const s = since(f, teamId, o.from_week);
    const q = s && await maybe(db, `select q.id, q.params, g.name gave from vote_questions q join vote_windows w on w.id = q.window_id join items g on g.id::text = q.params->>'give'
      where w.cpu_team_id = $1 and q.type = 'item_roster' and q.result->>'outcome' = 'completed' and q.params->>'get' = $2 and (q.params->>'week')::int = $3`, [teamId, o.item_id, o.from_week - 1]);
    if (!s || !q) continue;
    const the = o.kind === 'item' ? 'the ' : ''; // the Hammer, but Snorlax
    const what = q.params.other ? `${name} traded ${the}${q.gave} to ${f.team(q.params.other)} for ${the}${o.name}.` : `${name} gave up ${the}${q.gave} and picked up ${the}${o.name} from waivers.`;
    add({ key: `item:${q.params.proposal}`, kind: 'Item swap', score: s.score - 2, text: `${what}${await voteShare(db, q.id)}${s.first ? ' It’s in play for the first time tonight.' : s.text}` });
  }
  const lastWeek = await one(db, 'select starts_at from season_weeks where season_id = $1 and week_number = $2', [f.season.id, Math.max(1, f.week - 1)]);
  for (const m of mine) {
    const level = f.fighters.get(m.fighter_id)!.level, who = f.fighter(m.fighter_id);
    // A test season runs ahead of the real dates in this log, so there the line is simply used once.
    const c = f.played.length && await maybe(db, `select before from audit_log where action = 'fighter.level' and entity_id = $1 and undone_by is null and after->>'level' = $3
      and (at > $2 or $4 and not exists (select 1 from show_stories p join sets s on s.id = p.set_id where s.season_id = $5 and p.set_id <> $6 and p.stories @> $7)) order by at desc limit 1`,
      [m.fighter_id, lastWeek.starts_at, String(level), !!f.season.test_now, f.season.id, f.set, JSON.stringify([{ key: `level:${m.fighter_id}:${level}` }])]);
    if (c && c.before.level !== level) add({ key: `level:${m.fighter_id}:${level}`, kind: 'New level', score: 88, text: `${who} ${is(who)} now level ${level}, ${level > c.before.level ? 'up' : 'down'} from ${c.before.level}.` });
  }
  return out;
}

function history(f: Facts, home: string, away: string, rivals: any[]): Candidate[] {
  const out: Candidate[] = [], meetings = f.of(home).filter(p => p.home === away || p.away === away), last = meetings.at(-1);
  if (last && meetings.length > 1 && meetings.every(m => m.winner === last.winner)) {
    out.push({ key: `met:${last.id}`, kind: 'Head to head', score: 78, text: `${f.team(last.winner)} ${f.verb(last.winner, 'have', 'has')} won ${meetings.length === 2 ? 'both' : `all ${meetings.length}`} meetings this season.` });
  } else if (last) {
    const top = f.points.filter(p => p.set_id === last.id).sort((a, b) => b.total - a.total)[0], score = record(Math.max(last.homeGames, last.awayGames), Math.min(last.homeGames, last.awayGames));
    out.push({ key: `met:${last.id}`, kind: 'Head to head', score: 72, text: `They last met in week ${last.week}. ${f.team(last.winner)} won ${score}${top && !f.singles ? `, and ${f.fighter(top.fighter_id)} led with ${top.total.toFixed(1)} points` : ''}.` });
  }
  const named = (a: string, b: string) => rivals.find(r => r.cpu_team_id === a && r.rival_team_id === b), first = named(home, away), second = named(away, home);
  if (first || second) {
    const [a, b] = first ? [home, away] : [away, home];
    out.push({ key: `rivals:${[home, away].sort().join(':')}`, kind: 'Rivals', score: 82, text: first && second ? `${f.team(a)} and ${f.team(b)} have each named the other as their rival.` : `${f.team(a)} named ${f.team(b)} their rival in week ${(first ?? second).declared_week}. The feeling hasn’t been returned.` });
  }
  for (const [id, side] of [[home, 'home'], [away, 'away']] as const) {
    const list = f.of(id), end = list.at(-1), name = f.team(id);
    if (!end) continue;
    const won = end.winner === id, run = runOf(f, id, won), whole = run === list.length;
    if (run >= MIN_RUN) out.push({ key: `run:${id}`, kind: won ? 'On a roll' : 'Losing run', team: id, score: Math.min(80, 62 + run * 3), text: won
      ? `${name} ${f.verb(id, 'have', 'has')} won ${run} in a row${whole ? ` and ${f.verb(id, 'are', 'is')} still unbeaten` : ''}.` : `${name} ${f.verb(id, 'have', 'has')} lost ${run} in a row${whole ? ` and ${f.verb(id, 'are', 'is')} still looking for their first win` : ''}.` });
    const here = list.filter(p => p[side] === id), { w, l } = f.wl(id, here);
    if (here.length >= MIN_HOME && (w / here.length >= 0.75 || w / here.length <= 0.25)) out.push({ key: `${side}:${id}`, kind: side === 'home' ? 'At home' : 'On the road', team: id, score: 55, text: `${name} ${f.verb(id, 'are', 'is')} ${record(w, l)} ${side === 'home' ? 'at home' : 'away from home'} this season.` });
  }
  return out;
}

/** How many matches a team has won (or lost) in a row. */
function runOf(f: Facts, id: string, won: boolean) {
  let n = 0;
  for (const p of [...f.of(id)].reverse()) { if ((p.winner === id) !== won) break; n++; }
  return n;
}

type Table = { teams: TeamInfo[]; results: SetResult[] };
/** The table, and what each team is already sure of, given how many matches each still has. */
export function sureOf({ teams, results }: Table, left: Map<string, number>, config: any) {
  const cut = cutFor(config), rows = rank(teams, results, setting(config, 'standings.tiebreak')), order = overallSeedOrder(rows, playoffSeeds(rows, cut), cut);
  if ([...left.values()].some(n => n > 0)) return { rows, clinch: earlyClinches(rows, left, cut, bracketShape(order.length).byes) as Map<string, string> };
  return { rows, clinch: new Map<string, string>(rows.map(r => [r.id, order.includes(r.id) ? 'playoff' : 'eliminated'])) };
}

/** The table before and after a match, whether or not it has been played. */
export async function aroundMatch(db: Db, seasonId: string, week: number, set: any, config: any) {
  const table = await seasonResults(db, seasonId, week, set.id), both = [set.home_team_id, set.away_team_id] as string[];
  // Matches still to play are the ones the table leaves out: unfinished, or finished in a later week (a night looked at afterwards).
  const left = new Map((await many(db, `select t.id, count(*) n from sets s join season_weeks w on w.id = s.week_id join cpu_teams t on t.id in (s.home_team_id, s.away_team_id)
    where s.season_id = $1 and s.kind = 'regular' and s.status <> 'void' and (s.status <> 'complete' or w.week_number > $3) and s.id <> $2 group by t.id`, [seasonId, set.id, week])).map(r => [r.id as string, r.n as number]));
  const before = sureOf(table, new Map([...new Set([...left.keys(), ...both])].map(id => [id, (left.get(id) ?? 0) + Number(both.includes(id))])), config);
  const after = (homeGames: number, awayGames: number) => sureOf({ teams: table.teams, results: [...table.results, { home: both[0]!, away: both[1]!, week, homeGames, awayGames }] }, left, config);
  return { before, after };
}

async function stakes(db: Db, f: Facts, set: any): Promise<Candidate[]> {
  const out: Candidate[] = [], home: string = set.home_team_id, away: string = set.away_team_id;
  if (set.kind === 'playoff') {
    const seeds = new Map((await many(db, 'select cpu_team_id, seed from playoff_bracket_slots where season_id = $1 and round = 0', [f.season.id])).map(s => [s.cpu_team_id, s.seed]));
    const pair = `seed ${seeds.get(home)} ${f.team(home)} against seed ${seeds.get(away)} ${f.team(away)}.`;
    return [{ key: `playoff:${set.id}`, kind: 'Playoffs', score: 92, text: set.playoff_round === f.season.playoff_rounds ? `One match for the championship: ${pair}` : `It’s ${pair} The loser’s season is over.` }];
  }
  const { before, after } = await aroundMatch(db, f.season.id, f.week, set, f.season.config), need = Math.ceil(set.best_of / 2);
  // The closest result either way, so whatever is true after it is true after any other score.
  const homeWins = after(need, need - 1).clinch, awayWins = after(need - 1, need).clinch;
  for (const id of [home, away]) {
    const had = before.clinch.get(id), win = (id === home ? homeWins : awayWins).get(id), loss = (id === home ? awayWins : homeWins).get(id), name = f.team(id);
    const add = (key: string, score: number, text: string) => out.push({ key: `${key}:${id}`, kind: 'Playoff race', team: id, score, text });
    if (had === 'eliminated') add('out', 60, `${name} ${f.verb(id, 'are', 'is')} out of the playoff race. That never stopped anyone from ruining someone else’s.`);
    else if (had) add('in', 58, `${name} already ${f.verb(id, 'have', 'has')} a playoff spot.`);
    else if (win && win !== 'eliminated') add('win', 91, `A win tonight puts ${name} in the playoffs.`);
    else if (loss === 'eliminated') add('lose', 90, `A loss tonight ends ${poss(name)} playoff hopes.`);
  }
  const [h, a] = [home, away].map(id => before.rows.find(r => r.id === id)!) as [Row, Row], enough = (r: Row) => r.wins + r.losses >= MIN_TABLE;
  if (enough(h) && enough(a)) {
    for (const [where, key] of [['conference', 'conferenceRank'], ['division', 'divisionRank']] as const) {
      if (h[where] !== a[where] || h[key]! + a[key]! !== 3) continue;
      const [top, next] = h[key] === 1 ? [h, a] : [a, h];
      out.push({ key: `top:${h[where]}`, kind: 'Standings', score: 86, text: `First against second in ${h[where]}: ${f.team(top.id)} (${record(top.wins, top.losses)}) and ${f.team(next.id)} (${record(next.wins, next.losses)}).` });
      break;
    }
    for (const r of [h, a]) if (r.conferenceRank === 1) out.push({ key: `lead:${r.id}`, kind: 'Standings', team: r.id, score: 56, text: `${f.team(r.id)} ${f.verb(r.id, 'are', 'is')} top of ${r.conference} at ${record(r.wins, r.losses)}.` });
  }
  return out;
}

async function chemistryLines(db: Db, f: Facts, teamId: string): Promise<Candidate[]> {
  const p = f.season.config.chemistry, c = (await teamChemistry(db, teamId, f.week, f.season.config))[0], pair = f.now(teamId);
  if (!c || f.singles || !hasChemistry(p)) return [];
  const formed = Math.max(...pair.map(m => m.from_week)), fresh = pair.some(m => m.from_week === formed && m.joined_via !== 'initial');
  const built = c.setsTogether - (fresh ? p.penaltySets : 0), names = listed(pair.map(m => f.fighter(m.fighter_id)));
  const line = (score: number, text: string): Candidate[] => [{ key: `chemistry:${teamId}:${c.state}`, kind: 'Chemistry', team: teamId, score, text }];
  if (c.state === 'penalty') return line(50, `${names} are still getting used to each other, so ${f.team(teamId)} play below their level.`);
  if (built === p.fullAtSets) return line(76, `${names} reach full chemistry tonight.`);
  if (built === p.halfAtSets) return line(64, `${names} reach half chemistry tonight.`);
  if (built === p.fullAtSets - 1) return line(54, `After tonight, ${names} have full chemistry.`);
  return [];
}

async function fighterLines(db: Db, f: Facts, set: any): Promise<Candidate[]> {
  const out: Candidate[] = [], home = f.now(set.home_team_id).map(m => m.fighter_id as string), away = f.now(set.away_team_id).map(m => m.fighter_id as string), here = [...home, ...away];
  const add = (who: string, c: Omit<Candidate, 'team'>) => out.push({ ...c, team: home.includes(who) ? set.home_team_id : set.away_team_id });
  const before = `s.season_id = $1 and s.kind <> 'exhibition' and s.status = 'complete' and s.id <> $2 and s.scheduled_at < $3`, args = [f.season.id, set.id, set.scheduled_at];
  const sums = await many(db, `select l.fighter_id id, sum(l.kos)::int kos, sum(l.sds)::int sds from game_stat_lines l join match_games g on g.id = l.game_id join sets s on s.id = g.set_id where ${before} group by 1 order by 3 desc`, args);
  const pairs = await many(db, `select e.killer_fighter_id killer, e.victim_fighter_id victim, e.is_team_kill team, count(*) n from stock_events e join match_games g on g.id = e.game_id join sets s on s.id = g.set_id
    where ${before} and e.killer_fighter_id = any($4) and e.victim_fighter_id = any($4) and not e.is_sd group by 1, 2, 3`, [...args, here]);
  const kos = (a: string, b: string, team: boolean): number => pairs.find(p => p.killer === a && p.victim === b && p.team === team)?.n ?? 0;
  for (const [mine, theirs] of [[home, away], [away, home]] as const) {
    for (const a of mine) for (const b of theirs) {
      const n = kos(a, b, false), back = kos(b, a, false), [x, y] = [f.fighter(a), f.fighter(b)];
      if (n >= MIN_GRUDGE && n >= back * 2) add(a, { key: `grudge:${a}:${b}`, kind: 'Grudge', score: 68 + Math.min(6, n - MIN_GRUDGE), text: `${x} ${has(x)} knocked out ${y} ${times(n)} this season. ${back ? `${y} ${has(y)} managed it ${times(back)}.` : `${y} ${is(y)} still waiting to return the favor.`}` });
    }
    for (const x of mine) for (const y of mine) {
      if (x === y) continue;
      const n = kos(x, y, true);
      if (n >= 2) add(x, { key: `friendly:${x}:${y}`, kind: 'Friendly fire', score: 66, text: `${f.fighter(x)} ${has(f.fighter(x))} knocked out partner ${f.fighter(y)} ${times(n)} this season. We’re told it was an accident.` });
    }
  }
  for (const id of here) {
    const s = sums.find(x => x.id === id), name = f.fighter(id);
    if (!s) continue;
    const goal = (Math.floor(s.kos / MILESTONE) + 1) * MILESTONE, left = goal - s.kos;
    if (left <= 4) add(id, { key: `milestone:${id}:${goal}`, kind: 'Milestone', score: 63, text: `${name} ${is(name)} ${left} ${left === 1 ? 'knockout' : 'knockouts'} away from ${goal} this season.` });
    if (s.sds >= MIN_SDS && sums[0]!.id === id && s.sds > (sums[1]?.sds ?? 0)) add(id, { key: `sds:${id}`, kind: 'Gravity', score: 59, text: `Nobody has self-destructed more this season than ${name}: ${times(s.sds)} so far. Mind the edge.` });
    const mine = f.points.filter(p => p.fighter_id === id).map(p => p.total as number);
    if (mine.length < MIN_FORM) continue;
    const all = avg(mine), lately = avg(mine.slice(-3)), text = (how: string) => `${name} ${has(name)} averaged ${lately.toFixed(1)} points over the last three matches, ${how} ${all.toFixed(1)} for the season.`;
    if (all > 0 && lately >= all * 1.25) add(id, { key: `hot:${id}`, kind: 'In form', score: 61, text: text('against') });
    if (all > 0 && lately <= all * 0.65) add(id, { key: `cold:${id}`, kind: 'Out of form', score: 53, text: text('down from') });
  }
  return out;
}

/** Every line that could be said before a match. */
export async function pregameLines(db: Db, set: any): Promise<Candidate[]> {
  const f = await facts(db, set), home: string = set.home_team_id, away: string = set.away_team_id;
  const rivals = await many(db, 'select * from rivalries where season_id = $1 and declared_week < $2 order by declared_week desc', [f.season.id, f.week]);
  // A trade between these two also makes old teams and old partners. One line about it is enough.
  const all = [...await changes(db, f, home, away), ...await changes(db, f, away, home)], traded = all.some(c => c.score === 110), back = all.some(c => c.kind === 'Old team');
  const out = all.filter(c => !(traded && ['Old team', 'Old partners'].includes(c.kind)) && !(back && c.kind === 'Old partners'));
  out.push(...history(f, home, away, rivals), ...await stakes(db, f, set), ...await chemistryLines(db, f, home), ...await chemistryLines(db, f, away), ...await fighterLines(db, f, set));
  for (const s of await many(db, `select p.id, s.name, p.from_week from home_stage_pool_entries p join stages s on s.id = p.stage_id where p.cpu_team_id = $1 and p.from_week > 1 and p.from_week <= $2 and (p.to_week is null or p.to_week >= $2)`, [home, f.week])) {
    if (since(f, home, s.from_week)) out.push({ key: `stage:${s.id}`, kind: 'New stage', change: true, team: home, score: 86, text: `${s.name} is new to ${poss(f.team(home))} home stages.` });
  }
  // There is little history early on, so these keep the first weeks from being empty.
  if (!f.of(home).length && !f.of(away).length) out.push({ key: 'opener', kind: 'First match', score: 45, text: `It’s the first match of the season for both ${f.singles ? 'fighters' : 'teams'}.` });
  for (const id of [home, away]) {
    const own = f.now(id).map(m => f.fighters.get(m.fighter_id)!).sort((x, y) => y.level - x.level), a = own[0], b = own.at(-1);
    if (a && b && a.level - b.level >= 3) out.push({ key: `gap:${id}`, kind: own.length > 2 ? 'The team' : 'The pair', team: id, score: 30, text: `${f.team(id)} ${own.length > 2 ? 'have' : 'pair'} level ${a.level} ${a.name} ${own.length > 2 ? 'and' : 'with'} level ${b.level} ${b.name}.` });
  }
  return out;
}

/** Every line that could be said after a game, about that game. */
export async function gameLines(db: Db, set: any, number: number): Promise<Candidate[]> {
  const f = await facts(db, set), out: Candidate[] = [];
  const g = await one(db, 'select g.*, st.name stage from match_games g join stages st on st.id = g.stage_id where g.set_id = $1 and g.game_number = $2', [set.id, number]);
  const weights = { ...V1_WEIGHTS, ...(await rulesetFor(db, f.season.config, f.season.game_id)).weights };
  const lines: any[] = (await many(db, 'select l.*, m.cpu_team_id from game_stat_lines l join game_participants m on m.game_id = l.game_id and m.fighter_id = l.fighter_id where l.game_id = $1', [g.id]))
    .map(l => ({ ...l, points: gamePoints({ ...l, ...l.extras }, weights).total, name: f.fighter(l.fighter_id) }));
  const most = (key: string) => [...lines].sort((a, b) => b[key] - a[key])[0]!;
  const add = (kind: string, score: number, text: string) => out.push({ key: `${kind}:${set.id}`, kind, score, text }), won = f.team(g.winner_team_id), best = most('points'), verb = (many: string, single: string) => f.verb(g.winner_team_id, many, single);
  const first = lines.filter(l => l.points.toFixed(1) === best.points.toFixed(1)); // a shared lead is nobody's best game
  const arrived = f.now(best.cpu_team_id).find(m => m.fighter_id === best.fighter_id);
  if (first.length === 1 && arrived?.joined_via === 'trade' && best.cpu_team_id === g.winner_team_id && since(f, best.cpu_team_id, arrived.from_week)) add('Trade', 90, `${best.name} arrived in a trade and just had the best game of the four. ${won} will take that.`);
  if (lines.some(l => l.extras?.shutout)) add('Shutout', 88, `${won} won that without losing a single stock.`);
  if (lines.some(l => l.extras?.comeback)) add('Comeback', 86, `${won} ${verb('were', 'was')} down to their last stock and still won it.`);
  const fell = most('sds'), careless = most('team_kills'), item = most('item_kos'), spike = most('spike_kos');
  if (fell.sds >= 2) add('Gravity', 80 + fell.sds, `${fell.name} self-destructed ${times(fell.sds)} in that game. Gravity is undefeated.`);
  if (careless.team_kills) add('Friendly fire', 78, `${careless.name} knocked out partner ${lines.find(l => l.cpu_team_id === careless.cpu_team_id && l !== careless).name}${careless.team_kills > 1 ? ` ${times(careless.team_kills)}` : ''}. They’ll talk about it later.`);
  if (lines.reduce((n, l) => n + l.stocks_remaining, 0) === 1) add('Last stock', 76, 'It came down to the very last stock.');
  if (best.kos >= 5) add('Knockouts', 74, `${best.name} had ${best.kos} of the knockouts in that game.`);
  if (item.item_kos >= 2) add('Items', 72, `${item.name} got ${item.item_kos} knockouts with items. Finders keepers.`);
  const here = await many(db, `select g.winner_team_id winner from match_games g join sets s on s.id = g.set_id where s.season_id = $1 and s.kind <> 'exhibition' and g.stage_id = $2 and $3 in (s.home_team_id, s.away_team_id)
    and (s.id = $4 and g.game_number <= $5 or s.id <> $4 and s.scheduled_at < $6)`, [f.season.id, g.stage_id, g.winner_team_id, set.id, number, set.scheduled_at]);
  if (here.length >= MIN_STAGE_GAMES && here.every(x => x.winner === g.winner_team_id)) add('This stage', 70, `${won} ${verb('have', 'has')} won all ${here.length} of their games on ${g.stage} this season.`);
  if (spike.spike_kos) add('Spike', 66, `${spike.name} got ${spike.spike_kos > 1 ? `${spike.spike_kos} knockouts` : 'a knockout'} with ${spike.spike_kos > 1 ? 'spikes' : 'a spike'} in that game.`);
  const seconds = Math.round(g.duration_frames / 60);
  if (seconds < 150) add('Quick one', 64, `That took ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}. Blink and you missed it.`);
  if (seconds > 390) add('Long one', 60, `${Math.round(seconds / 60)} minutes. Everyone stretch.`);
  add(f.singles ? 'Top score' : 'Best of the four', 20, first.length === 1 ? `${best.name} led ${f.singles ? '' : 'everyone '}with ${best.points.toFixed(1)} points.` : `${listed(first.map(l => l.name))} shared the lead with ${best.points.toFixed(1)} points each.`);
  return out;
}

/** Every line that could sum up a night. `sets` are its finished matches. */
export async function nightLines(db: Db, sets: any[]): Promise<Candidate[]> {
  const out: Candidate[] = [], ids = sets.map(s => s.id as string);
  for (const set of sets) {
    const f = await facts(db, set), winner: string = set.winner_team_id, loser: string = winner === set.home_team_id ? set.away_team_id : set.home_team_id, [won, lost] = [f.team(winner), f.team(loser)];
    const add = (kind: string, score: number, text: string) => out.push({ key: `night:${kind}:${set.id}`, kind, score, text });
    if (set.kind === 'playoff') add('Playoffs', 95, set.playoff_round === f.season.playoff_rounds ? `${won} ${f.verb(winner, 'are the champions', 'is the champion')}.` : `${won} ${f.verb(winner, 'move', 'moves')} on. ${poss(lost)} season is over.`);
    else {
      const { before, after } = await aroundMatch(db, f.season.id, f.week, set, f.season.config), then = after(set.home_games_won, set.away_games_won);
      if (then.clinch.has(winner) && then.clinch.get(winner) !== 'eliminated' && !before.clinch.has(winner)) add('Playoff race', 94, `${won} ${f.verb(winner, 'are', 'is')} in the playoffs.`);
      else if (then.clinch.get(loser) === 'eliminated' && before.clinch.get(loser) !== 'eliminated') add('Playoff race', 89, `${poss(lost)} playoff hopes ended tonight.`);
      const row = then.rows.find(r => r.id === winner)!;
      const { teams, results } = await seasonResults(db, f.season.id, f.week, ids), led = rank(teams, results).find(r => r.id === winner)!.conferenceRank === 1; // before any of tonight's matches
      if (row.conferenceRank === 1 && !led && row.wins + row.losses >= MIN_TABLE) add('Standings', 85, `${won} ${f.verb(winner, 'are the new leaders', 'is the new leader')} of ${row.conference}.`);
    }
    const wins = runOf(f, loser, true), losses = runOf(f, winner, false), got = f.now(winner).find(m => m.from_week > 1 && ['trade', 'blind_swap'].includes(m.joined_via));
    if (wins >= MIN_RUN) add('Streak over', 80 + wins, `${won} ended ${poss(lost)} run of ${wins} wins.`);
    if (losses >= MIN_RUN) add('Finally', 78 + losses, `${won} won after ${losses} losses in a row. Worth the wait.`);
    if (got && !f.of(winner).some(p => p.week >= got.from_week && p.winner === winner)) add('First win', 84, `${won} got their first win since ${f.fighter(got.fighter_id)} arrived.`);
    const top = await maybe(db, 'select fighter_id, total from fighter_set_points where set_id = $1 order by total desc limit 1', [set.id]);
    // The night's other matches count too, whichever order they were played in.
    const others = f.points.length >= 20 ? [...f.points.map(p => p.total), ...(await many(db, 'select total from fighter_set_points where set_id = any($1) and set_id <> $2', [ids, set.id])).map(p => p.total)] : [];
    if (top && others.length && top.total > Math.max(...others)) add('Season high', 82, `${poss(f.fighter(top.fighter_id))} ${top.total.toFixed(1)} points are the most by anyone in a match this season.`);
    const { n } = await one(db, 'select coalesce(sum(l.sds),0)::int n from game_stat_lines l join match_games g on g.id = l.game_id where g.set_id = $1', [set.id]);
    if (n >= 5) add('Gravity', 60 + n, `${won} and ${lost} self-destructed ${n} times between them. Gravity gets the rest of the night off.`);
    // Teams of three always play every game, so the number of games says nothing about how close it was.
    const games = await many(db, `select winner_team_id = $2 won from match_games where set_id = $1 and status = 'complete' order by game_number`, [set.id, winner]);
    const winsIn = (list: any[]) => list.filter(g => g.won).length, total = games.length, taken = winsIn(games), early = games.slice(0, -1);
    if (total > 1 && winsIn(early) * 2 === early.length) add('Last game', 50, `${won} and ${lost} were level going into the last game. ${won} took it.`);
    else if (total > 1 && taken === total) add('Clean sweep', 40, `${won} won ${total === 2 ? 'both' : `all ${total}`} games against ${lost}.`);
    else add('Result', 30, `${won} beat ${lost} ${record(Math.max(set.home_games_won, set.away_games_won), Math.min(set.home_games_won, set.away_games_won))}.`);
  }
  return out;
}

/** Keeps the best lines. Changes go first. After those, one line of each kind at most, and two about one team at most. */
export function choose(all: Candidate[], limit: number, said: Set<string> = new Set(), stale: Set<string> = new Set()): Story[] {
  const score = (c: Candidate) => c.score - (stale.has(c.key) && !c.change ? 15 : 0);
  const order = all.filter(c => !said.has(c.key)).sort((a, b) => Number(!!b.change) - Number(!!a.change) || score(b) - score(a) || a.key.localeCompare(b.key)), out: Candidate[] = [];
  for (const c of order) {
    if (out.length === limit) break;
    if (out.some(o => o.key === c.key)) continue;
    if (!c.change && (out.some(o => o.kind === c.kind) || (c.team && out.filter(o => o.team === c.team).length >= 2))) continue;
    out.push(c);
  }
  return out.map(({ key, kind, text }) => ({ key, kind, text }));
}

const JOKES = new Set(['Friendly fire', 'Gravity']);

/** The lines for one screen: 'pregame', 'game 1' or 'wrapup'. Chosen once and then kept. `night` is every match of the night, so nothing is said twice.
 *  This only reads. When the lines are new, `isNew` gets them, and the caller saves them with keepStories once its snapshot is over. */
export async function storiesFor(db: Db, set: any, part: string, night: any[], isNew: (chosen: NewStories) => void): Promise<Story[]> {
  const before = await savedStories(db, set.id, part);
  if (before) return before;
  const ids = night.map(n => n.id), rows = await many(db, `select p.stories, p.set_id from show_stories p join sets s on s.id = p.set_id
    where p.set_id = any($1) or (s.season_id = $2 and s.scheduled_at < $3 and s.scheduled_at > $3::timestamptz - interval '10 days')`,
    [ids, set.season_id, set.scheduled_at]);
  const of = (tonight: boolean) => rows.filter(r => ids.includes(r.set_id) === tonight).flatMap(r => r.stories as Story[]), said = of(true), game = /^game (\d+)$/.exec(part)?.[1];
  let all = part === 'pregame' ? await pregameLines(db, set) : game ? await gameLines(db, set, +game) : await nightLines(db, night.filter(n => n.status === 'complete'));
  // The same kind of line about another game is nearly the same sentence, so it goes to the back.
  // Before a match that matters less, and the wrap-up is about how things turned out. The playoffs always matter. A joke only works once in ten days.
  const recent = of(false);
  all = all.filter(c => !JOKES.has(c.kind) || ![...said, ...recent].some(s => s.kind === c.kind))
    .map(c => said.some(s => s.kind === c.kind) ? { ...c, score: c.score - (game ? 70 : part === 'pregame' && !c.kind.startsWith('Playoff') ? 15 : 0) } : c);
  const picked = choose(all, linesOn(set.config, part), new Set(said.map(s => s.key)), new Set(recent.map(s => s.key)));
  isNew({ setId: set.id, part, stories: picked });
  return picked;
}

export interface NewStories { setId: string; part: string; stories: Story[] }

const savedStories = async (db: Db, setId: string, part: string) => (await maybe(db, 'select stories from show_stories where set_id = $1 and part = $2', [setId, part]))?.stories as Story[] | undefined;

/** Saves the lines for one screen and returns the ones to show. If another viewer's were saved first, everyone gets those. */
export async function keepStories(db: Db, { setId, part, stories }: NewStories): Promise<Story[]> {
  await db.query('insert into show_stories (set_id, part, stories) values ($1,$2,$3) on conflict do nothing', [setId, part, JSON.stringify(stories)]);
  return (await savedStories(db, setId, part)) ?? stories;
}
