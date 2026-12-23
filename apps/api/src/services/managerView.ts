// What one owner of a manager season may see, and the one call that saves a whole week (docs/manager-mode.md, step M.5).
// Everything about other owners here is public: what they own, their record, and lineups of matches that have locked.

import { HttpError, many, maybe, one, tx, type Db } from '../db.js';
import type pg from 'pg';
import { teamSwaps } from '../domain/managerRules.js';
import { unplaced } from '../domain/weekPlan.js';
import { record, type Editor } from './admin.js';
import { claudePart, characterOf, saveNotebook } from './aiOwners.js';
import * as fantasy from './fantasy.js';
import { ownerRecords, ownersOut } from './managerSeason.js';
import { claimsOf, freeThings, tradesOf } from './managerTrades.js';
import { agesOf, copyCards, typesPlayed } from './spirits.js';
import { traitName } from '../domain/spirits.js';
import { sayAhead } from './aiTalk.js';
import { choicesOf, fightersLockAt, openWeekOf, ownedBy, swapsFrom, planOf, PlanError, saveChoices, savePlan, sayOf, teamsOf, weekLocksAt, type Problem } from './managerWeek.js';
import { songsOf } from './music.js';
import { matchRules, setting } from './settings.js';

type Lists = Record<'fighters' | 'items' | 'pokemon' | 'assists', string[]>;
const leagueOf = (db: Db, ownerId: string) => one(db, `select l.*, t.name owner_name, t.user_id, t.auto_pick, s.id sid, s.name season_name, s.game_id, s.config, s.regular_weeks season_weeks, s.playoff_rounds from fantasy_teams t join leagues l on l.id = t.league_id
  join seasons s on s.id = l.season_id where t.id = $1 and l.manager`, [ownerId]);

/** Everything in a season by its id, with what the site shows about it. */
async function catalog(db: Db, l: any) {
  const fighters = await many(db, `select f.id, coalesce(f.nickname, c.name) name, c.slug, f.level, f.home_stage_id, st.name stage,
      (select round(avg(p.total)::numeric, 1)::float from fighter_set_points p join sets x on x.id = p.set_id where p.fighter_id = f.id and x.status = 'complete') average,
      -- Getting Old, once a match has shown it.
      (select (k.fighter_mods->f.id::text->>'age')::int from set_locked_settings k join sets z on z.id = k.set_id where z.season_id = f.season_id and z.status <> 'void' and z.kind <> 'exhibition' and k.fighter_mods->f.id::text ? 'age' order by k.locked_at desc limit 1) age
    from fighters f join characters c on c.id = f.character_id left join stages st on st.id = f.home_stage_id where f.season_id = $1 order by f.level desc, name`, [l.sid]);
  const songs = await songsOf(db, fighters.flatMap(f => f.home_stage_id ?? []));
  const items = await many(db, 'select id, name, slug from items where game_id = $1', [l.game_id]);
  const byId = new Map<string, object>([...items.map(i => [i.id, i] as const),
    ...fighters.map(f => [f.id, { id: f.id, name: f.name, slug: f.slug, level: f.level, averagePoints: f.average, ...(f.age ? { age: f.age } : {}), home: f.home_stage_id && { id: f.home_stage_id, name: f.stage, songs: songs.get(f.home_stage_id) ?? [] } }] as const)]);
  return (o: Lists) => Object.fromEntries((['fighters', 'items', 'pokemon', 'assists'] as const).map(k => [k, o[k].map(id => byId.get(id) ?? { id })]));
}

const s = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

export async function weekView(db: Db, ownerId: string, asked: number | null, now: Date) {
  const l = await leagueOf(db, ownerId), cards = await copyCards(db, l.id, ownerId), last = l.season_weeks + l.playoff_rounds, drafted = !['forming', 'drafting'].includes(l.status);
  if (asked !== null && (!Number.isInteger(asked) || asked < 1 || asked > last)) throw new HttpError(400, 'bad_week');
  const open = await openWeekOf(db, l.id, now), week = asked ?? open ?? last, name = await catalog(db, l), owned = await ownedBy(db, ownerId), mine = await teamsOf(db, ownerId);
  const records = await ownerRecords(db, l.sid, l.season_weeks), size: number = l.config.managerSize;
  const teams = await many(db, `select c.id, c.name, c.seat, c.squad, t.id owner, d.name division from cpu_teams c join fantasy_teams t on t.league_id = $1 and t.seat = c.seat left join divisions d on d.id = c.division_id where c.season_id = $2 order by c.seat, c.squad`, [l.id, l.sid]);
  const teamName = new Map(teams.map(t => [t.id, t]));
  // What a team last played with. It is written when a match locks, so nothing here is a plan.
  const shown = await many(db, `select m.cpu_team_id team, m.fighter_id id, m.from_week from cpu_team_memberships m join cpu_teams c on c.id = m.cpu_team_id where c.season_id = $1 and m.to_week is null order by m.position`, [l.sid]);
  const out = await ownersOut(db, l.sid), trades = await tradesOf(db, l.id, ownerId, now, out), before = setting(l.config, 'gameDayVote.closesMinutesBefore') * 60_000;

  const sets = await many(db, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = $2 and s.kind <> 'exhibition' and s.status <> 'void'
    and (s.home_team_id = any($3) or s.away_team_id = any($3)) order by s.scheduled_at, s.id`, [l.sid, week, mine]);
  const matches = [], claude: any = await claudePart(db, ownerId, now);
  // In the playoffs two teams of one owner can meet. Then the match is here twice, once for each side.
  for (const m of sets) for (const team of [m.home_team_id, m.away_team_id].filter(t => mine.includes(t))) {
    const other = teamName.get(team === m.home_team_id ? m.away_team_id : m.home_team_id)!, c = await choicesOf(db, m.id, team);
    const locksAt = new Date(+m.scheduled_at - before), locked = !['scheduled', 'voting'].includes(m.status) || now >= locksAt;
    matches.push({ id: m.id, at: m.scheduled_at, locksAt, locked, status: m.status, kind: m.kind, team, home: m.home_team_id === team, against: { team: other.id, name: other.name, owner: other.owner }, version: c.version, choices: c.choices, can: c.can, ...(claude.character ? { say: await sayOf(db, m.id, team) } : {}) });
  }
  const plan = drafted ? await planOf(db, ownerId, week) : null, weekAt = await weekLocksAt(db, { id: l.sid, config: l.config }, week), todo: object[] = [];
  const swaps = plan && !plan.locked ? await swapsFrom(db, ownerId, { config: l.config, deadline: l.trade_deadline_week }, week) : null;
  if (plan && !plan.locked && week === open) {
    const free = unplaced(plan.plan, owned), places = mine.length * size - Object.values(plan.plan.teams).reduce((n, t) => n + t.fighters.length, 0), things = free.items.length + free.pokemon.length + free.assists.length;
    const bare = plan.plan.traits ? owned.fighters.filter(f => plan.plan.traits!.find(p => p.fighter === f)?.main === undefined).length : 0;
    const random = [places ? s(places, 'empty place') : '', things ? s(things, 'thing') + ' on no team' : '', bare ? 'the traits of ' + s(bare, 'fighter') : ''].filter(Boolean).join(' and ');
    todo.push({ do: 'week', week, by: weekAt, ifNothing: random ? `The plan is played as it is here. At random: ${random}.` : 'The plan is played as it is here.' });
  }
  for (const m of matches) if (!m.locked) {
    const missing = m.can.filter(k => (m.choices as any)[k] === undefined);
    if (missing.length) todo.push({ do: 'match', match: m.id, team: m.team, by: m.locksAt, missing, ifNothing: missing.some(k => !['songs', 'rival'].includes(k)) ? 'What is missing is drawn at random, except songs and a rival.' : 'The game picks the songs, and there is no new rival.' });
  }
  for (const t of trades) if (t.status === 'offered' && t.to === ownerId) todo.push({ do: 'trade', trade: t.id, by: t.until, ifNothing: t.until ? 'The offer ends.' : 'The offer stays open.' });

  // Where each owner's teams have won and lost games, for bans and protected stages.
  const stages = await many(db, `select c.seat, g.stage_id stage, count(*) filter (where g.winner_team_id = c.id)::int won, count(*) filter (where g.winner_team_id <> c.id)::int lost from match_games g join sets s on s.id = g.set_id
    join cpu_teams c on c.id in (s.home_team_id, s.away_team_id) where s.season_id = $1 and s.kind <> 'exhibition' and s.status = 'complete' and g.status = 'complete' group by 1, 2 order by won desc, stage`, [l.sid]);
  const owners = [], played = owned.spirits ? await typesPlayed(db, l.sid) : null;
  for (const [i, r] of records.entries()) {
    const t = r;
    owners.push({ owner: t.id, name: t.name, computer: t.computer, ...(out.has(t.id) ? { out: true } : {}), place: i + 1, wins: r.wins, losses: r.losses, points: r.points, gamesWon: r.gamesWon, gamesLost: r.gamesLost, owns: { ...name(await ownedBy(db, t.id)), ...(owned.spirits ? { traits: cards.get(t.id) ?? [] } : {}) }, stages: stages.filter(x => x.seat === t.seat).map(({ stage, won, lost }) => ({ stage, won, lost })),
      ...(played ? { typesPlayed: played.get(t.seat) ?? [] } : {}),
      teams: teams.filter(x => x.owner === t.id).map(x => ({ team: x.id, name: x.name, division: x.division, lastPlayed: shown.filter(m => m.team === x.id).map(m => m.id) })) });
  }
  const cast = new Map((await many(db, 'select fantasy_team_id id, character from ai_owners where league_id = $1', [l.id])).map(a => [a.id, characterOf(a.character)]));
  for (const o of owners as any[]) { const c = cast.get(o.owner); if (c) o.character = { title: c.title, about: c.about }; }
  const me = owners.find(o => o.owner === ownerId), yours = name(owned) as Record<string, any[]>, ages = owned.spirits ? await agesOf(db, owned.fighters, week) : {};
  yours.fighters = yours.fighters!.map(({ age: _, ...f }) => ({ ...f, ...(ages[f.id] ? { age: ages[f.id] } : {}) }));
  const sick = owned.spirits ? await maybe(db, `select week, played->'caught' caught from week_plans where fantasy_team_id = $1 and week <= $2 and played is not null order by week desc limit 1`, [ownerId, week]) : null;
  const results = await many(db, `select s.id, w.week_number week, s.home_team_id home, s.away_team_id away, s.home_games_won "homeGames", s.away_games_won "awayGames", s.winner_team_id winner from sets s join season_weeks w on w.id = s.week_id
    where s.season_id = $1 and s.status = 'complete' and s.kind <> 'exhibition' and w.week_number between $2::int - 1 and $2 order by s.scheduled_at`, [l.sid, week]);
  return {
    now, season: { id: l.sid, league: l.id, name: l.season_name, game: l.game_id, status: l.status, week, openWeek: open, weeks: l.season_weeks, playoffRounds: l.playoff_rounds, teamSize: size, fightersLockAt: await fightersLockAt(db, { id: l.sid, deadline: l.trade_deadline_week }),
      rules: { bestOf: l.config.bestOfRegular, ...matchRules(l.config, {} as any) } },
    you: { owner: ownerId, name: l.owner_name, wins: me?.wins ?? 0, losses: me?.losses ?? 0, place: me?.place ?? null, teams: mine },
    todo, plan: plan && { version: plan.version, locked: plan.locked, locksAt: weekAt, teams: Object.entries(plan.plan.teams).map(([team, t]) => ({ team, name: teamName.get(team)?.name, ...t })), leftOut: plan.plan.leftOut, ...(plan.plan.traits ? { traits: plan.plan.traits } : {}), unplaced: unplaced(plan.plan, owned),
      ...(swaps ? { swaps: { most: swaps.most, made: teamSwaps(swaps.before, Object.fromEntries(Object.entries(plan.plan.teams).map(([t, p]) => [t, p.fighters]))), before: swaps.before } } : {}) },
    ...claude,
    matches, ...(sick?.caught ? { caught: { week: sick.week, traits: sick.caught.map((c: any) => ({ ...c, name: traitName(c.trait) })) } } : {}), yours: { ...yours, ...(owned.spirits ? { traits: cards.get(ownerId) ?? [] } : {}) }, owners, free: name(await freeThings(db, l)), trades, claims: await claimsOf(db, ownerId), results,
  };
}

/** Saves a week's plan and match choices together, or nothing. Every mistake is listed at once. */
export async function saveWeek(pool: pg.Pool, ownerId: string, input: any, now: Date) {
  const checked = Symbol('check');
  let view: any, sayRefused: object[] = [];
  try {
    await tx(pool, async c => {
      sayRefused = await saveWeekIn(c, ownerId, input, now);
      view = await weekView(c, ownerId, input.week, now);
      if (input.check === true) throw checked;
    });
  } catch (e) { if (e !== checked) throw e; }
  return { saved: input.check !== true, ...(sayRefused.length ? { sayRefused } : {}), ...view };
}

export async function saveWeekIn(c: Db, ownerId: string, input: any, now: Date) {
  const l = await leagueOf(c, ownerId), week = input?.week, problems: Problem[] = [], sayRefused: object[] = [];
  const bad = (at: string, e: unknown) => {
    if (e instanceof PlanError) problems.push(...e.problems);
    else if (e instanceof HttpError && e.status === 400) problems.push({ at, code: e.code, ...(e.message !== e.code ? { value: e.message } : {}) });
    else throw e;
  };
  if (!input || typeof input !== 'object') throw new HttpError(400, 'bad_plan');
  if (!Number.isInteger(week)) throw new HttpError(400, 'bad_week');
  const { teams, leftOut, traits, matches } = input, list = (v: unknown): v is any[] => Array.isArray(v) && v.length <= 50 && v.every(x => x && typeof x === 'object' && !Array.isArray(x));
  if ((teams !== undefined && !list(teams)) || (matches !== undefined && !list(matches))) throw new HttpError(400, 'bad_plan');
  if (teams !== undefined && new Set(teams.map((t: any) => t.team)).size !== teams.length) throw new HttpError(400, 'bad_plan', 'teams');
  if (teams !== undefined || leftOut !== undefined || traits !== undefined) {
    try { await savePlan(c, ownerId, week, input.version, { teams: Object.fromEntries((teams ?? []).map(({ team, name: _n, ...t }: any) => [team, t])), leftOut, traits }, now); } catch (e) { bad('teams', e); }
  }
  if (input.notebook !== undefined) await saveNotebook(c, ownerId, input.notebook, now);
  for (const [i, { id, version, team, say, ...choices }] of (matches ?? []).entries()) {
    try {
      if (typeof id !== 'string' || !await maybe(c, 'select 1 from sets s join season_weeks w on w.id = s.week_id where s.id::text = $1 and s.season_id = $2 and w.week_number = $3', [id, l.sid, week])) throw new HttpError(400, 'not_your_match');
      if (say === undefined || version !== undefined || Object.keys(choices).length) await saveChoices(c, ownerId, id, version, choices, now, team);
      // A line that can't be used never stops the rest of the week.
      if (say !== undefined) sayRefused.push(...await sayAhead(c, ownerId, id, say, now, team));
    } catch (e) { bad(`matches[${i}]`, e); }
  }
  if (problems.length) throw new PlanError(problems);
  return sayRefused;
}

export async function draftView(db: Db, ownerId: string, now: Date) {
  const l = await leagueOf(db, ownerId), name = await catalog(db, l), queue = (await many(db, 'select fighter_id from draft_queues where fantasy_team_id = $1 order by rank', [ownerId])).map(q => q.fighter_id);
  const d = await maybe(db, 'select 1 from drafts where league_id = $1', [l.id]) ? await fantasy.draftState(db, l.id, now) : null;
  return { now, status: d?.status ?? 'waiting', draftAt: l.draft_at, yourTurn: d?.status === 'live' && d.onTheClock?.fantasy_team_id === ownerId, onTheClock: d?.status === 'live' ? d.onTheClock?.fantasy_team_id ?? null : null, secondsLeft: d?.secondsLeft ?? null,
    pick: d?.current_pick ?? null, picks: (d?.picks ?? []).map((p: any) => ({ pick: p.pick_number, owner: p.fantasy_team_id, name: p.team_name, fighter: p.fighter_id })), list: queue, pickForMe: l.auto_pick, free: name(await freeThings(db, l)).fighters, yours: name(await ownedBy(db, ownerId)).fighters };
}
export async function saveDraft(db: Db, ownerId: string, input: any, now: Date) {
  const l = await leagueOf(db, ownerId);
  if (input.fighters !== undefined) await fantasy.setDraftQueue(db, l.user_id, ownerId, input.fighters);
  if (input.pickForMe !== undefined) await fantasy.setAutoPick(db, l.user_id, ownerId, input.pickForMe, now);
  return draftView(db, ownerId, now);
}
export async function pickNow(db: Db, ownerId: string, fighter: unknown, now: Date) {
  const l = await leagueOf(db, ownerId);
  if (typeof fighter !== 'string') throw new HttpError(400, 'fighter_unavailable');
  await fantasy.makePick(db, l.user_id, l.id, fighter, now);
  return draftView(db, ownerId, now);
}

/** An admin takes an owner's place for a call. The league's chat says so, once a day for looking and once a day for changing. */
export async function stepInFor(db: Db, by: Editor, ownerId: string, changing: boolean): Promise<string> {
  const t = await maybe(db, 'select t.id, t.name, l.id league, l.season_id from fantasy_teams t join leagues l on l.id = t.league_id where t.id::text = $1 and l.manager for update of t', [ownerId]);
  if (!t) throw new HttpError(404, 'not_found');
  const action = changing ? 'league.step_in' : 'league.look_in';
  if (!await maybe(db, `select 1 from audit_log where entity_id = $1 and action = $2 and actor_id is not distinct from $3 and at > $4::timestamptz - interval '1 day'`, [t.id, action, by.id, by.now])) {
    await db.query(`insert into league_messages (league_id, kind, body, created_at) values ($1,'announcement',$2,clock_timestamp())`, [t.league, changing ? `An admin is making choices for ${t.name}.` : `An admin opened the plan of ${t.name}.`]);
    await record(db, by, t.season_id, action, 'fantasy_teams', t.id, {}, { owner: t.name });
  }
  return t.id;
}
