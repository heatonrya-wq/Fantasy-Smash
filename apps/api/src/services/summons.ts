// Teams' own Pokémon and Assist Trophies: which a season uses, how many each team gets, and which items that takes out of the
// teams' pool (docs/pokemon-assists-plan.md). They are rows in `items` with their own kind. A season without `config.summons`
// has none of this and keeps Poké Balls and Assist Trophies as ordinary team items.

import { HttpError, many, type Db } from '../db.js';
import { BRINGS, OPENED_BY, SUMMONS, type SummonKind } from '../seed/summons/index.js';

export type { SummonKind };
export const SUMMON_KINDS: SummonKind[] = ['pokemon', 'assist'];
/** `each` is how many every team is dealt, and null means the most that fits, up to two. `leftOut` are slugs nobody can have. */
export interface SummonRule { on: boolean; each: number | null; leftOut: string[] }
export type SummonRules = Partial<Record<SummonKind, SummonRule>>;
type WithSummons = { summons?: SummonRules };

const listOf = (gameId: string, kind: SummonKind) => (SUMMONS[gameId] ?? []).filter(s => s[1] === kind);
/** The kinds a game has. None until its code works. */
export const kindsOf = (gameId: string) => SUMMON_KINDS.filter(kind => listOf(gameId, kind).length);
/** What a new season starts with: everything its game has. Undefined for a game that isn't ready. */
export const defaultSummons = (gameId: string): SummonRules | undefined => kindsOf(gameId).length
  ? Object.fromEntries(kindsOf(gameId).map(kind => [kind, { on: true, each: null, leftOut: [] }])) : undefined;

export const kindsOn = (config: WithSummons) => SUMMON_KINDS.filter(kind => config.summons?.[kind]?.on);
/** The items that bring them out. They are in every match and belong to nobody. */
export const openers = (config: WithSummons) => kindsOn(config).flatMap(kind => OPENED_BY[kind]);
/** Items no team can own while this is on. Master Balls are off too, since Poké Balls already bring out the legendaries. */
export const outOfPool = (config: WithSummons) => [...openers(config), ...(config.summons?.pokemon?.on ? ['master-ball'] : [])];
/** Whether a team can have this one in this season. */
export const canHold = (config: WithSummons, one: { kind: string; slug: string }) => {
  if (one.kind === 'item') return !outOfPool(config).includes(one.slug);
  const rule = config.summons?.[one.kind as SummonKind];
  return !!rule?.on && !rule.leftOut.includes(one.slug);
};
/** The most every team can get, with none shared. */
export const mostEach = (gameId: string, kind: SummonKind, teams: number, leftOut: string[] = []) =>
  Math.floor(listOf(gameId, kind).filter(s => !leftOut.includes(s[2])).length / teams);

/**
 * A season's rules with a change on top, checked. `fit` is for rules made for another season: it gives each team fewer, or turns a
 * kind off, when they don't go round here.
 */
export function readRules(gameId: string, teams: number, base: SummonRules | undefined, input: unknown = {}, fit = false): SummonRules {
  if (typeof input !== 'object' || !input || Array.isArray(input)) throw new HttpError(400, 'bad_summons');
  const kinds = kindsOf(gameId), change = input as Record<string, any>;
  if (Object.keys(change).some(k => !kinds.includes(k as SummonKind))) throw new HttpError(400, 'bad_summons');
  return Object.fromEntries(kinds.map(kind => {
    const given = change[kind] ?? {}, rule: SummonRule = { on: false, each: null, leftOut: [], ...base?.[kind] }, slugs = listOf(gameId, kind).map(s => s[2]);
    for (const k of ['on', 'each', 'leftOut'] as const) if (given[k] !== undefined) (rule as any)[k] = given[k];
    if (typeof rule.on !== 'boolean' || !Array.isArray(rule.leftOut)) throw new HttpError(400, 'bad_summons');
    if (fit) rule.leftOut = rule.leftOut.filter(s => slugs.includes(s));
    if (new Set(rule.leftOut).size !== rule.leftOut.length || rule.leftOut.some(s => !slugs.includes(s))) throw new HttpError(400, 'bad_summons');
    rule.leftOut = [...rule.leftOut].sort();
    const most = mostEach(gameId, kind, teams, rule.leftOut);
    if (fit && rule.on && !most) rule.on = false;
    if (rule.on) {
      if (!most) throw new HttpError(409, 'too_few_summons');
      if (rule.each !== null && !(Number.isInteger(rule.each) && rule.each >= 1)) throw new HttpError(400, 'bad_summons');
      rule.each = fit ? Math.min(rule.each ?? 2, most) : rule.each ?? Math.min(2, most);
      if (rule.each > most) throw new HttpError(409, 'too_few_summons', `at most ${most} each`);
    }
    return [kind, rule];
  }));
}

/** Deals `each` to every team, none twice. The rest stay with nobody. */
export function deal(shuffled: string[], teamIds: string[], each: number): Array<{ item: string; team: string }> {
  return shuffled.slice(0, each * teamIds.length).map((item, k) => ({ item, team: teamIds[k % teamIds.length]! }));
}

/** Everything of the given kinds that teams can have in a season. */
export async function holdable(db: Db, gameId: string, config: WithSummons, kinds: string[] = ['item', ...SUMMON_KINDS]) {
  return (await many(db, 'select id, slug, name, kind from items where game_id = $1 and kind = any($2) and internal_id is not null order by slug', [gameId, kinds])).filter(i => canHold(config, i));
}

/** Writes every game's list into `items`. Runs when the API starts, so a game added later needs no migration. */
export async function seedSummons(db: Db) {
  for (const [gameId, list] of Object.entries(SUMMONS)) {
    await db.query(`insert into items (game_id, slug, name, internal_id, kind)
      select g.id, x.slug, x.name, x.number, x.kind from games g, jsonb_to_recordset($2::jsonb) x(number int, kind text, slug text, name text) where g.id = $1
      on conflict (game_id, slug) do update set name = excluded.name, internal_id = excluded.internal_id, kind = excluded.kind
      where (items.name, items.internal_id, items.kind) is distinct from (excluded.name, excluded.internal_id, excluded.kind)`,
      [gameId, JSON.stringify(list.map(([number, kind, slug, name]) => ({ number, kind, slug, name })))]);
  }
}

/**
 * What can come out in one match, for the lock. `picks` are the two teams' own, `own` is what an admin chose for this match.
 * Nobody's are the ones no team in the season has. A team left with none gets one of those, so its balls always open to something.
 * One that leaves items stays away unless they are all in `items`, the match's own.
 */
export async function matchSummons(db: Db, season: { id: string; game_id: string; config: WithSummons }, picks: Array<{ id: string; kind: string; owner: 'home' | 'away' }>,
  own: Partial<Record<SummonKind, { home: string[]; away: string[] }>> | undefined, week: number, random: (below: number) => number, owned: string[] = [], items: string[] = []) {
  const brings = BRINGS[season.game_id] ?? {}, there = new Set((await many(db, 'select slug from items where id = any($1)', [items])).map(r => r.slug as string));
  const away = new Set((await many(db, 'select id, slug from items where game_id = $1 and slug = any($2)', [season.game_id, Object.keys(brings)])).filter(r => !brings[r.slug]!.every(x => there.has(x))).map(r => r.id as string));
  const out: Array<{ id: string; owner: 'home' | 'away' | null }> = [];
  for (const kind of kindsOn(season.config)) {
    const chosen = own?.[kind];
    const held = (chosen ? (['home', 'away'] as const).flatMap(owner => chosen[owner].map(id => ({ id, owner }))) : picks.filter(p => p.kind === kind).map(({ id, owner }) => ({ id, owner }))).filter(h => !away.has(h.id));
    const taken = new Set((await many(db, `select item_id from item_ownerships where season_id = $1 and from_week <= $2 and (to_week is null or to_week >= $2)`, [season.id, week])).map(r => r.item_id).concat(owned));
    const spare = (await holdable(db, season.game_id, season.config, [kind])).map(i => i.id as string).filter(id => !taken.has(id) && !away.has(id) && !held.some(h => h.id === id));
    for (const owner of ['home', 'away'] as const) {
      if (!held.some(h => h.owner === owner) && spare.length) held.push({ id: spare.splice(random(spare.length), 1)[0]!, owner });
    }
    out.push(...held, ...spare.map(id => ({ id, owner: null })));
  }
  return out;
}

/** What each side of a match has: as locked, or before that as it stands now, with anything an admin chose for this match. */
export async function picksOf(db: Db, s: { season_id: string; home_team_id: string; away_team_id: string; overrides?: any }, week: number, locked: Array<{ id: string; owner: string | null }> | null | undefined) {
  if (locked) return summonNames(db, locked);
  const [season] = await many(db, 'select config from seasons where id = $1', [s.season_id]), on = kindsOn(season!.config);
  if (!on.length || (season!.config as any).manager) return []; // an owner's are hidden until the match locks
  const held = await many(db, `select i.id, i.kind, o.cpu_team_id from item_ownerships o join items i on i.id = o.item_id
    where o.cpu_team_id = any($1) and i.kind = any($2) and o.from_week <= $3 and (o.to_week is null or o.to_week >= $3)`, [[s.home_team_id, s.away_team_id], on, week]);
  return summonNames(db, on.flatMap(kind => {
    const own = s.overrides?.summons?.[kind];
    if (own) return (['home', 'away'] as const).flatMap(owner => (own[owner] as string[]).map(id => ({ id, owner })));
    return held.filter(h => h.kind === kind).map(h => ({ id: h.id as string, owner: h.cpu_team_id === s.home_team_id ? 'home' : 'away' }));
  }));
}

/** The names of a match's Pokémon and Assist Trophies, by team. */
export async function summonNames(db: Db, locked: Array<{ id: string; owner: string | null }> | null | undefined): Promise<Array<{ id: string; kind: SummonKind; name: string; owner: 'home' | 'away' }>> {
  const mine = (locked ?? []).filter(s => s.owner);
  if (!mine.length) return [];
  const rows = await many(db, 'select id, kind, name from items where id = any($1) order by kind desc, name', [mine.map(s => s.id)]);
  return rows.map(r => ({ id: r.id, kind: r.kind, name: r.name, owner: mine.find(s => s.id === r.id)!.owner as 'home' | 'away' }));
}
