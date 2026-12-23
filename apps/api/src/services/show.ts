// The match-night show: which screen is on, worked out from the schedule and the match being played. Nothing about the order is
// stored, so it is right again after a restart, a match that runs long or one that is cancelled.

import { hasChemistry } from '../domain/cpuLeague.js';
import { isSingles } from '../domain/singles.js';
import { many, maybe, one, type Db } from '../db.js';
import { gamePoints, V1_WEIGHTS } from '../domain/scoring.js';
import { matchups } from '../domain/traitTypes.js';
import { rulesetFor, teamChemistry } from './matches.js';
import { setting } from './settings.js';
import { billings, specialName } from './specials.js';
import { shownSpirits } from './spirits.js';
import { aroundMatch, linesOn, storiesFor, type NewStories } from './storylines.js';

const PARTS = ['opening', 'pregame', 'break', 'postgame', 'between', 'wrapup'] as const;
/** How long each part lasts, in seconds, from the season's settings. The opening and the first pregame count back from the first match. */
export const showTimes = (config: any) => Object.fromEntries(PARTS.map(p => [p, setting(config, `show.${p}`)])) as Record<typeof PARTS[number], number>;
const NIGHT_GAP = 2 * 3600; // matches further apart than this are different shows
const LATE = 3 * 3600; // a match this late isn't coming
const NEXT = 3;

export type Screen = 'opening' | 'pregame' | 'game' | 'break' | 'postgame' | 'wrapup';
export interface Show { screen: Screen; set: any; until: Date | null; night: any[] }

/** Test and paused seasons are never on screen. Reading the row as JSON also works before those columns exist. */
export const SHOWN = `to_jsonb(se)->>'test_now' is null and to_jsonb(se)->>'paused_at' is null`;
export const plus = (at: Date, seconds: number) => new Date(+at + seconds * 1000);
const later = (a: Date, b: Date) => a > b ? a : b;

/** When a match may begin: on time, or once the one before it has had its postgame and this one a short pregame. */
export async function startsAt(db: Db, set: { id: string; season_id: string; kind: string; scheduled_at: Date }): Promise<Date> {
  if (set.kind === 'exhibition') return set.scheduled_at;
  const { last, config } = await one(db, `select (select config from seasons where id = $1) config, max(completed_at) last from sets where season_id = $1 and kind <> 'exhibition' and id <> $2 and status = 'complete'`, [set.season_id, set.id]);
  return last ? later(set.scheduled_at, plus(last, showTimes(config).postgame + showTimes(config).between)) : set.scheduled_at;
}

/** The game being played: which set, and the runner's announcement of it. An announcement for a recorded game is out of date. */
export async function gameOn(db: Db, seasonId: string | null) {
  if (seasonId) {
    const { test_game: g } = await one(db, 'select test_game from seasons where id = $1', [seasonId]);
    return g ? { setId: g.setId as string, game: g.game as number, stageId: g.stageId as string, at: new Date(g.startedAt) } : null;
  }
  const e = await maybe(db, `select j.set_id, e.at, e.data, (select count(*) from match_games g where g.set_id = j.set_id) played from runner_jobs j join runner_events e on e.job_id = j.id join sets s on s.id=j.set_id join seasons se on se.id=s.season_id
    where se.test_now is null and j.status in ('claimed','running') and e.type = 'game_started' order by j.claimed_at desc, e.id desc limit 1`);
  return e && e.data.game === e.played + 1 ? { setId: e.set_id as string, game: e.data.game as number, stageId: e.data.stageId as string | undefined, at: e.at as Date } : null;
}

const SETS = `select s.*, w.week_number, se.config, (select count(*)::int from match_games g where g.set_id = s.id) games, (select max(g.ended_at) from match_games g where g.set_id = s.id) last_game
  from sets s join seasons se on se.id = s.season_id left join season_weeks w on w.id = s.week_id`;
const isDone = (s: any) => s.status === 'complete', isLeft = (s: any) => !['complete', 'void'].includes(s.status);

/** The matches of the show that is on, or else of the next one. */
export async function nightOf(db: Db, now: Date, seasonId: string | null): Promise<any[]> {
  const playing = seasonId ? null : await maybe(db, `select s.id from runner_jobs j join sets s on s.id = j.set_id join seasons se on se.id=s.season_id where se.test_now is null and j.status in ('claimed','running') and s.status in ('locked','live') and s.kind <> 'exhibition' order by j.claimed_at desc limit 1`);
  const near = await many(db, `${SETS} where s.kind <> 'exhibition' and se.phase <> 'setup' and ${seasonId ? 's.season_id = $1' : `$1::uuid is null and (s.id = $4::uuid or ${SHOWN})`}
    and (s.id = $4::uuid or s.scheduled_at > $2 and s.scheduled_at < coalesce((select min(n.scheduled_at) from sets n join seasons se on se.id = n.season_id where n.scheduled_at > $3 and n.kind <> 'exhibition' and n.status not in ('complete','void')
      and se.phase <> 'setup' and ${seasonId ? 'n.season_id = $1' : SHOWN}), $3) + interval '12 hours') order by s.scheduled_at, s.id`, [seasonId, plus(now, -12 * 3600), now, playing?.id ?? null]);
  const nights: any[][] = [];
  for (const s of near) {
    const last = nights.at(-1)?.at(-1);
    if (last && last.season_id === s.season_id && +s.scheduled_at - +last.scheduled_at <= NIGHT_GAP * 1000) nights.at(-1)!.push(s); else nights.push([s]);
  }
  const ended = (n: any[]) => Math.max(0, ...n.filter(isDone).map(s => +s.completed_at));
  return nights.find(n => n.some(s => s.id === playing?.id)) ?? nights.find(n => n.some(s => isLeft(s) && (s.status === 'live' || +s.scheduled_at > +now - LATE * 1000)) || +now < ended(n) + (showTimes(n[0].config).postgame + showTimes(n[0].config).wrapup) * 1000) ?? [];
}

/** What is on at a moment, or null when there is no show. */
export async function showAt(db: Db, now: Date, seasonId: string | null = null): Promise<Show | null> {
  const night = await nightOf(db, now, seasonId);
  if (!night.length) return null;
  const SHOW = showTimes(night[0].config);
  const on = await gameOn(db, seasonId), current = night.find(s => s.id === on?.setId);
  if (current) return { screen: 'game', set: current, until: null, night };
  const started = night.find(s => isLeft(s) && s.games > 0);
  if (started) return { screen: 'break', set: started, until: plus(started.last_game, SHOW.break), night };
  const last = night.filter(isDone).sort((a, b) => +b.completed_at - +a.completed_at)[0], since = last && (+now - +last.completed_at) / 1000;
  if (last && since < SHOW.postgame) return { screen: 'postgame', set: last, until: plus(last.completed_at, SHOW.postgame), night };
  const next = night.find(isLeft);
  if (!next) return last && since < SHOW.postgame + SHOW.wrapup ? { screen: 'wrapup', set: last, until: plus(last.completed_at, SHOW.postgame + SHOW.wrapup), night } : null;
  if (!last && now < plus(night[0].scheduled_at, -SHOW.opening)) return null;
  const until = await startsAt(db, next);
  return { screen: !last && now < plus(next.scheduled_at, -SHOW.pregame) ? 'opening' : 'pregame', set: next, until, night };
}

const TEAM = (t: string) => `json_build_object('id', ${t}.id, 'name', ${t}.name, 'shortName', ${t}.short_name, 'color', ${t}.colors->>'primary')`;

/** Matches of one season as a list for the screen. A special match carries its name. */
async function listed(db: Db, season: string, ids: string[]) {
  const bills = await billings(db, season, ids);
  return (await many(db, `select s.id, s.scheduled_at "scheduledAt", s.status, s.kind, s.playoff_round round, s.home_games_won "homeGames", s.away_games_won "awayGames", ${TEAM('h')} home, ${TEAM('a')} away,
    case when s.winner_team_id = h.id then 'home' when s.winner_team_id = a.id then 'away' end winner
    from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id where s.id = any($1) order by s.scheduled_at, s.id`, [ids])).map(m => ({ ...m, special: specialName(bills.get(m.id)) }));
}

const NAMES: Record<string, string> = { stage_protect: 'Protect a stage', stage_ban: 'Ban a stage', item_frequency: 'How many items', smash_ball: 'Smash Balls' };

/** The votes about this match. While they are open: only what is being asked and until when. Once they have closed: what won. */
async function votesOn(db: Db, set: any) {
  const qs = await many(db, `select q.id, q.type, q.result, w.status, w.closes_at, w.cpu_team_id team from vote_questions q join vote_windows w on w.id = q.window_id where w.set_id = $1 order by q.type`, [set.id]);
  if (!qs.length) return null;
  const side = (q: any) => q.team === set.home_team_id ? 'home' as const : 'away' as const, open = qs.filter(q => q.status === 'open');
  if (open.length) return { closesAt: open[0].closes_at as Date, open: open.map(q => ({ side: side(q), question: NAMES[q.type] ?? 'Vote' })), results: [] };
  const options = await many(db, 'select question_id, label, value from vote_options where question_id = any($1)', [qs.map(q => q.id)]);
  return {
    closesAt: null, open: [], results: qs.map(q => {
      const won: any[] = q.result?.values ?? (q.result?.value ? [q.result.value] : []);
      const labels = won.map(v => options.find(o => o.question_id === q.id && JSON.stringify(o.value) === JSON.stringify(v))?.label).filter(Boolean) as string[];
      return { side: side(q), question: q.type as string, won: labels };
    }),
  };
}

/** The regular-season table, best first in each conference. */
async function table(db: Db, set: any) {
  const season = await one(db, 'select config, regular_weeks from seasons where id = $1', [set.season_id]);
  const { before } = await aroundMatch(db, set.season_id, Math.min(set.week_number, season.regular_weeks), set, season.config);
  const { rows } = isDone(set) && set.kind === 'regular' ? (await aroundMatch(db, set.season_id, set.week_number, set, season.config)).after(set.home_games_won, set.away_games_won) : before;
  const teams = new Map((await many(db, `select t.id, ${TEAM('t')} team from cpu_teams t where season_id = $1`, [set.season_id])).map(t => [t.id, t.team]));
  return [...new Set(rows.map(r => r.conference))].sort().map(conference => ({ conference, teams: rows.filter(r => r.conference === conference).map(r => ({ ...teams.get(r.id), wins: r.wins, losses: r.losses })) }));
}

const PLACE = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

/** Home, then away: each fighter's main trait type and the opponents it hits harder. Null until the match locks, and without traits. */
async function typesIn(db: Db, setId: string) {
  const ls = await maybe(db, 'select home_fighters, away_fighters, spirits from set_locked_settings where set_id = $1', [setId]);
  if (!Object.keys(ls?.spirits ?? {}).length) return null;
  const traits = shownSpirits(ls!.spirits), names = new Map((await many(db, 'select f.id, coalesce(f.nickname, c.name) name from fighters f join characters c on c.id = f.character_id where f.id = any($1)', [[...ls!.home_fighters, ...ls!.away_fighters]])).map(f => [f.id, f.name as string]));
  return matchups([ls!.home_fighters, ls!.away_fighters].map((ids: string[]) => ids.filter(f => traits[f]).map(f => ({ fighter: names.get(f)!, type: traits[f]!.type }))));
}

/** Each team's record, form and chemistry before a match. */
async function cards(db: Db, set: any) {
  const season = await one(db, 'select config, regular_weeks from seasons where id = $1', [set.season_id]), week = Math.min(set.week_number, season.regular_weeks);
  const { rows } = (await aroundMatch(db, set.season_id, week, set, season.config)).before;
  const types = await typesIn(db, set.id);
  const card = async (id: string) => {
    const r = rows.find(x => x.id === id)!, chem = (await teamChemistry(db, id, set.week_number, season.config))[0];
    const form = await many(db, `select winner_team_id = $1 won from sets where $1 in (home_team_id, away_team_id) and status = 'complete' and kind <> 'exhibition' and id <> $2 order by scheduled_at desc limit 5`, [id, set.id]);
    return { record: `${r.wins}–${r.losses}`, place: r.wins + r.losses ? `${PLACE(r.divisionRank!)} in ${r.division}` : r.division, form: form.reverse().map(f => f.won ? 'W' : 'L'), chemistry: isSingles(season.config) || !hasChemistry(season.config.chemistry) ? null : chem?.state ?? 'neutral', ...(types ? { types: types[id === set.home_team_id ? 0 : 1] } : {}) };
  };
  return { home: await card(set.home_team_id), away: await card(set.away_team_id) };
}

const FIGHTER = `f.id, coalesce(f.nickname, c.name) name, c.slug, c.game_id game`;

/** The last game's fighters, best first, with the points the official score gives them. */
async function lastGame(db: Db, set: any) {
  const season = await one(db, 'select config, game_id from seasons where id = $1', [set.season_id]), weights = { ...V1_WEIGHTS, ...(await rulesetFor(db, season.config, season.game_id)).weights };
  const lines = await many(db, `select l.*, ${FIGHTER}, m.cpu_team_id = $2 home from game_stat_lines l join game_participants m on m.game_id = l.game_id and m.fighter_id = l.fighter_id join fighters f on f.id = l.fighter_id
    join characters c on c.id = f.character_id where l.game_id = (select id from match_games where set_id = $1 order by game_number desc limit 1)`, [set.id, set.home_team_id]);
  return lines.map(l => ({ id: l.fighter_id, name: l.name, slug: l.slug, game: l.game, side: l.home ? 'home' : 'away', points: gamePoints({ ...l, ...l.extras }, weights).total, kos: l.kos, falls: l.stocks_lost })).sort((a, b) => b.points - a.points);
}

/** Who scored most across some finished matches: official points. */
async function topScorers(db: Db, ids: string[], homeTeam: string | null, limit: number) {
  return many(db, `select ${FIGHTER}, p.total points, t.name team, t.colors->>'primary' color, case when m.cpu_team_id = $2::uuid then 'home' else 'away' end side, sum(l.kos)::int kos, sum(l.stocks_lost)::int falls
    from fighter_set_points p join match_games g on g.set_id = p.set_id join game_stat_lines l on l.game_id = g.id and l.fighter_id = p.fighter_id join game_participants m on m.game_id = g.id and m.fighter_id = p.fighter_id
    join cpu_teams t on t.id = m.cpu_team_id join fighters f on f.id = p.fighter_id join characters c on c.id = f.character_id
    where p.set_id = any($1) group by f.id, f.nickname, c.name, c.slug, c.game_id, p.total, t.name, t.colors, m.cpu_team_id order by p.total desc, f.id limit $3`, [ids, homeTeam, limit]);
}

/** What a finished match did to each team's record and place. Nothing for playoffs, which don't change the table. */
async function moves(db: Db, set: any) {
  if (set.kind !== 'regular') return [];
  const { config } = await one(db, 'select config from seasons where id = $1', [set.season_id]), { before, after } = await aroundMatch(db, set.season_id, set.week_number, set, config), then = after(set.home_games_won, set.away_games_won);
  return (['home', 'away'] as const).map(side => {
    const id = set[`${side}_team_id`], was = before.rows.find(r => r.id === id)!, now = then.rows.find(r => r.id === id)!, sure = then.clinch.get(id), news = sure && sure !== before.clinch.get(id) && (sure === 'eliminated' || !before.clinch.has(id));
    return { side, record: `${now.wins}–${now.losses}`, place: `${PLACE(now.divisionRank!)} in ${now.division}`, change: was.wins + was.losses ? was.divisionRank! - now.divisionRank! : 0, news: news ? sure === 'eliminated' ? 'Out of the playoff race' : 'In the playoffs' : null };
  });
}

/** Everything the screen shows besides the match itself. It only reads: `isNew` gets lines that still have to be saved. */
export async function details(db: Db, show: Show, isNew: (chosen: NewStories) => void) {
  const { screen, set, night, until } = show, base = { screen, until, stories: [] as Array<{ kind: string; text: string }> };
  const on = (key: string) => setting(set.config, `show.${key}`), message = on('message') as string | null;
  // Lines are chosen once and kept, so a lower number also cuts those.
  const say = async (part: string) => (await storiesFor(db, set, part, night, isNew)).slice(0, linesOn(set.config, part)).map(({ kind, text }) => ({ kind, text })), ids = night.map(s => s.id);
  switch (screen) {
    case 'opening': return { ...base, message, tonight: await listed(db, set.season_id, ids), standings: on('standings') ? await table(db, set) : [] };
    case 'pregame': return { ...base, cards: on('cards') ? await cards(db, set) : null, votes: on('votes') ? await votesOn(db, set) : null, stories: await say('pregame') };
    case 'break': return { ...base, message, fighters: await lastGame(db, set), stories: await say(`game ${set.games}`) };
    case 'postgame': return { ...base, fighters: await topScorers(db, [set.id], set.home_team_id, 4), moves: await moves(db, set) };
    case 'wrapup': return {
      ...base, message, tonight: await listed(db, set.season_id, ids), fighters: await topScorers(db, night.filter(isDone).map(s => s.id), null, on('topFighters')), standings: on('standings') ? await table(db, set) : [], stories: await say('wrapup'),
      next: await listed(db, set.season_id, (await many(db, `select id from sets where season_id = $1 and kind <> 'exhibition' and status not in ('complete','void') and scheduled_at > $2 order by scheduled_at limit ${NEXT}`, [set.season_id, set.scheduled_at])).map(s => s.id)),
    };
    default: return base;
  }
}
