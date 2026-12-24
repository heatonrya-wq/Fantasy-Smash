// Spirits in a manager season (docs/manager-mode.md, step M.8): owners' copies, their XP and levels, and what a match has.
// Every owner may use any spirit on offer. Only a primary has a level, so only primaries are copies that somebody owns.

import { many, maybe, one, type Db } from '../db.js';
import { ageIn, bringsItem, BUNDLES, carried, FINAL, GETTING_OLD, INJURY_PERCENT, INJURY_PRONE, isExtra, isOff, levelAt, MAX_LEVEL, mostPay, NEGATIVES, nowIs, pointsOf, priceOf, SLOW_LEARNER, SPIRITS, traitName, usableSpirits, xpNeeded, type Caught, type OwnedSpirits, type Pay, type Pick, type Spirit, type Week } from '../domain/spirits.js';
import { against, ATTACKS, takesAttacks } from '../domain/traitPairs.js';
import { effectText } from '../domain/spiritCatalog.js';
import { TRAIT_TYPES as TYPES, type TraitType } from '../domain/traitTypes.js';
import { matchRules, setting } from './settings.js';
import { holdable } from './summons.js';

export interface Held { copy: string; id: number; level: number; supports: number[]; /** What the fighter gives up for points. */ pay?: Pay; /** The one of them it caught from a teammate, for no points. */ caught?: number }
export const hasSpirits = (season: { game_id: string; config: any }) => season.game_id === 'ultimate' && !!season.config.manager && setting(season.config, 'spirits.on') === true;
/** The game's numbers of the items this season can have. */
export async function seasonItems(db: Db, gameId: string, config: any) {
  const list = new Set((await holdable(db, gameId, config, ['item'])).map(i => i.id));
  return new Set((await many(db, `select id, slug, internal_id from items where game_id = $1 and kind = 'item' and internal_id is not null`, [gameId])).filter(i => list.has(i.id) || (config.alwaysItems ?? []).includes(i.slug)).map(i => Number(i.internal_id)));
}
/** XP from matches that count. */
const XP = `(select coalesce(sum(x.xp), 0)::int from spirit_xp x join sets s on s.id = x.set_id and s.status = 'complete' where x.copy_id = c.id)`;

const seasonOf = (db: Db, ownerId: string) => one(db, 'select s.id, s.game_id, s.config, l.id league from fantasy_teams t join leagues l on l.id = t.league_id join seasons s on s.id = l.season_id where t.id = $1', [ownerId]);
async function weekOf(db: Db, ownerId: string, week: number): Promise<Week> {
  const { left } = await one(db, 'select s.regular_weeks + s.playoff_rounds - $2::int as left from fantasy_teams t join leagues l on l.id = t.league_id join seasons s on s.id = l.season_id where t.id = $1', [ownerId, week]);
  const copies = await many(db, `select c.id, c.spirit, ${XP} xp from spirit_copies c where c.fantasy_team_id = $1`, [ownerId]);
  return { more: left > 0, left, full: copies.filter(c => levelAt(c.spirit, c.xp) >= MAX_LEVEL).map(c => c.id) };
}
export async function ownedSpirits(db: Db, ownerId: string, week?: number): Promise<{ spirits?: OwnedSpirits }> {
  const s = await seasonOf(db, ownerId);
  if (!hasSpirits(s as any)) return {};
  const points = pointsOf(s.config), items = await seasonItems(db, s.game_id, s.config), rules = ['regular', 'playoff'].map(kind => matchRules(s.config, { kind }));
  return { spirits: { copies: Object.fromEntries((await many(db, 'select id, spirit from spirit_copies where fantasy_team_id = $1 order by created_at, id', [ownerId])).map(c => [c.id, nowIs(c.spirit)])), usable: usableSpirits(items, { appear: rules.every(r => r.itemFrequency === 'off') ? new Set() : new Set([...items].filter(n => n !== 104 || setting(s.config, 'smashBalls') !== false)), teamAttack: rules.every(r => r.teamAttack) }, !!s.config.oldTraits, points), points,
    levels: Object.fromEntries((await many(db, 'select f.id, f.level from roster_entries r join fighters f on f.id = r.fighter_id where r.fantasy_team_id = $1 and r.released_at is null', [ownerId])).map(f => [f.id, f.level])),
    old: Object.fromEntries((await many(db, 'select a.fighter_id id, a.from_week from fighter_ages a join roster_entries r on r.fighter_id = a.fighter_id where r.fantasy_team_id = $1 and r.released_at is null', [ownerId])).map(a => [a.id, a.from_week])),
    stocks: Math.min(...rules.map(r => r.stocks)), ...(week === undefined ? {} : { week: await weekOf(db, ownerId, week) }) } };
}

/** Begins a copy for every new spirit in a week that locks. */
export async function copiesFor(db: Db, leagueId: string, ownerId: string, picks: Pick[], now: Date): Promise<Pick[]> {
  const out: Pick[] = [];
  for (const p of picks) out.push(typeof p.main !== 'number' ? p : { ...p, main: (await one(db, 'insert into spirit_copies (league_id, fantasy_team_id, spirit, created_at) values ($1,$2,$3,$4) returning id', [leagueId, ownerId, p.main, now])).id as string });
  return out;
}

/** What fighters hold in a match that locks now, each at its level of today. */
export async function heldIn(db: Db, picks: Pick[], fighters: string[], caught: Caught[] = []): Promise<Record<string, Held>> {
  const mine = picks.filter(p => fighters.includes(p.fighter) && typeof p.main === 'string');
  const copies = new Map((await many(db, `select c.id, c.spirit, ${XP} xp from spirit_copies c where c.id = any($1)`, [mine.map(p => p.main)])).map(c => [c.id, c]));
  return Object.fromEntries(mine.flatMap(p => { const c = copies.get(p.main), got = caught.find(x => x.fighter === p.fighter)?.trait; return c ? [[p.fighter, { copy: c.id, id: nowIs(c.spirit), level: levelAt(c.spirit, c.xp), supports: [...(p.extras ?? []), ...(got ? [got] : [])], ...(p.pay ? { pay: p.pay } : {}), ...(got ? { caught: got } : {}) }]] : []; }));
}

/** Gives the copies in a finished match their XP. A match scored again keeps what it gave, and gives nothing twice. */
export async function awardXp(db: Db, setId: string, held: Record<string, Held>, played: string[], config: any) {
  const all = Object.entries(held ?? {}).filter(([f]) => played.includes(f)).map(([, h]) => h), copies = all.map(h => h.copy), slow = all.filter(h => h.supports.includes(SLOW_LEARNER)).map(h => h.copy);
  await db.query('delete from spirit_xp where set_id = $1 and not copy_id = any($2)', [setId, copies]);
  if (copies.length) await db.query('insert into spirit_xp (copy_id, set_id, xp) select c.id, $1, case when c.id = any($4) then $3::int / 2 else $3::int end from spirit_copies c where c.id = any($2) on conflict do nothing', [setId, copies, setting(config, 'spirits.xp'), slow]);
}

/** The fighters whose next match to lock starts them injured: they had Injury Prone in a match their team lost without a win, and no match has locked with that injury since.
 *  So it waits when their next match had already locked, and it stays when the trait is gone or the fighter was traded. */
export async function injured(db: Db, seasonId: string, fighters: string[]): Promise<Record<string, number>> {
  const hurt = await many(db, `select distinct f.id from unnest($2::uuid[]) f(id) join sets s on s.season_id = $1 and s.status = 'complete' and s.kind <> 'exhibition' join set_locked_settings l on l.set_id = s.id
    where l.spirits->f.id::text->'supports' @> to_jsonb($3::int) and case when l.home_fighters ? f.id::text then s.home_games_won when l.away_fighters ? f.id::text then s.away_games_won end = 0
      and not exists (select 1 from sets n join set_locked_settings k on k.set_id = n.id where n.season_id = $1 and n.status <> 'void' and n.kind <> 'exhibition' and n.id <> s.id
        and k.fighter_mods->f.id::text ? 'injury' and k.locked_at >= s.completed_at)`, [seasonId, fighters, INJURY_PRONE]);
  return Object.fromEntries(hurt.map(f => [f.id, INJURY_PERCENT]));
}

/** Fighters whose week locks with Getting Old have it from then on. */
export async function growOld(db: Db, picks: Pick[], week: number) {
  const fighters = picks.filter(p => p.extras?.includes(GETTING_OLD)).map(p => p.fighter);
  if (fighters.length) await db.query('insert into fighter_ages (fighter_id, from_week) select unnest($1::uuid[]), $2 on conflict do nothing', [fighters, week]);
}
/** What Getting Old adds to the percent each of them starts a stock at, in a week. It stays with the fighter, whoever owns it and whatever else it holds. */
export const agesOf = async (db: Db, fighters: string[], week: number): Promise<Record<string, number>> => (isOff(GETTING_OLD) ? {} : Object.fromEntries((await many(db, 'select fighter_id id, from_week from fighter_ages where fighter_id = any($1)', [fighters])).map(a => [a.id, ageIn(week, a.from_week)])));

const typeOf = (id: number): TraitType => TYPES[SPIRITS.get(id)?.type ?? 0]!;
/** Copies no match has shown yet. They begin when the week locks for everyone, and what an owner will play stays hidden until their match locks. */
export const unseenCopies = async (db: Db, leagueId: string): Promise<Set<string>> => new Set((await many(db, `select c.id from spirit_copies c where c.league_id = $1 and c.id::text not in (select h.value->>'copy' from leagues l
  join sets s on s.season_id = l.season_id join set_locked_settings k on k.set_id = s.id cross join lateral jsonb_each(k.spirits) h where l.id = $1 and h.value->>'copy' is not null)`, [leagueId])).map(c => c.id));

/** Every owner's copies in a league as `reader` may see them, the highest level first. Only their own can be `unseen`: the others' are left out. */
export async function copyCards(db: Db, leagueId: string, reader: string) {
  const points = pointsOf((await maybe(db, 'select s.config from leagues l join seasons s on s.id = l.season_id where l.id = $1', [leagueId]))?.config ?? {}), unseen = await unseenCopies(db, leagueId), out = new Map<string, Array<{ id: string; trait: number; name: string; type: TraitType; /** In points. */ price: number; level: number; xp: number; nextAt: number | null; unseen?: true }>>();
  for (const c of await many(db, `select c.id, c.fantasy_team_id owner, c.spirit, ${XP} xp from spirit_copies c where c.league_id = $1 order by xp desc, c.created_at, c.id`, [leagueId])) {
    if (unseen.has(c.id) && c.owner !== reader) continue;
    const level = levelAt(c.spirit, c.xp);
    out.set(c.owner, [...(out.get(c.owner) ?? []), { id: c.id, trait: nowIs(c.spirit), name: SPIRITS.get(nowIs(c.spirit))!.trait!, type: typeOf(c.spirit), price: priceOf(nowIs(c.spirit), points), level, xp: c.xp, nextAt: level < MAX_LEVEL ? xpNeeded(c.spirit, level + 1) : null, ...(unseen.has(c.id) ? { unseen: true as const } : {}) }]);
  }
  for (const list of out.values()) list.sort((a, b) => b.level - a.level || b.xp - a.xp);
  return out;
}

/** The types of the main traits each seat's teams have played, by week, the newest first. Only matches that have locked, which everyone can see. */
export async function typesPlayed(db: Db, seasonId: string): Promise<Map<number, Array<{ week: number; types: Partial<Record<TraitType, number>> }>>> {
  const out = new Map<number, Array<{ week: number; types: Partial<Record<TraitType, number>> }>>();
  for (const r of await many(db, `select distinct c.seat, w.week_number week, x.key fighter, (x.value->>'id')::int id from set_locked_settings l join sets s on s.id = l.set_id and s.kind <> 'exhibition' and s.status <> 'void'
    join season_weeks w on w.id = s.week_id join cpu_teams c on c.id in (s.home_team_id, s.away_team_id) cross join lateral jsonb_each(l.spirits) x
    where s.season_id = $1 and (case when c.id = s.home_team_id then l.home_fighters else l.away_fighters end) ? x.key order by week desc`, [seasonId])) {
    const weeks = out.get(r.seat) ?? [], type = typeOf(r.id);
    if (weeks.at(-1)?.week !== r.week) weeks.push({ week: r.week, types: {} });
    const { types } = weeks.at(-1)!;
    types[type] = (types[type] ?? 0) + 1;
    out.set(r.seat, weeks);
  }
  return out;
}

/** A copy's level at a time, or null for anything that is no copy. */
export async function spiritLevels(db: Db, seasonId: string) {
  const copies = new Map((await many(db, 'select c.id, c.spirit from spirit_copies c join leagues l on l.id = c.league_id where l.season_id = $1', [seasonId])).map(c => [c.id, c.spirit as number]));
  const xp = copies.size ? await many(db, `select x.copy_id, x.xp, s.completed_at at from spirit_xp x join sets s on s.id = x.set_id where s.season_id = $1 and s.status = 'complete'`, [seasonId]) : [];
  return (id: string, at: Date) => { const spirit = copies.get(id); return spirit === undefined ? null : levelAt(spirit, xp.reduce((n, x) => n + (x.copy_id === id && x.at <= at ? x.xp : 0), 0)); };
}

/** Every trait an owner can choose from, for GET /v1/manager/traits. */
export async function spiritList(db: Db, ownerId: string) {
  const { spirits } = await ownedSpirits(db, ownerId), s = await seasonOf(db, ownerId), points = pointsOf(s.config), byName = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name));
  const usable = [...spirits?.usable ?? []], offered = new Set(usable), not = (id: number) => { const list = against(id).filter(x => offered.has(x.id)), stops = takesAttacks(id); return { ...(list.length ? { not: list } : {}), ...(stops.length ? { stops } : {}) }; }, does = (x: Spirit) => (x.idle ? 'Does nothing in our matches' : effectText(x));
  return { on: !!spirits, xpPerMatch: setting(s.config, 'spirits.xp') as number, testPrices: !FINAL, startPoints: points.startPoints, limit: points.limit, itemLimit: points.itemTraits, attacks: ATTACKS,
    pay: Object.fromEntries(Object.entries(points.pay).map(([k, p]) => [k, k === 'levels' ? p : { ...p, max: mostPay(1, spirits?.stocks ?? 1)[k as keyof Pay] }])),
    main: byName(usable.filter(id => !isExtra(id)).map(id => SPIRITS.get(id)!).map(x => ({ id: x.id, name: x.trait!, price: priceOf(x.id, points), item: bringsItem(x.id), class: x.class, type: typeof x.type === 'number' ? TYPES[x.type] : x.type, attack: x.attack, defense: x.defense, effect: does(x), xpAt99: x.xp }))),
    extra: byName(usable.filter(isExtra).map(id => ({ id, name: traitName(id)!, price: priceOf(id, points), item: bringsItem(id), effect: (NEGATIVES.get(id) ?? BUNDLES.get(id))?.effect ?? does(SPIRITS.get(id)!), ...not(id) }))) };
}

/** What a locked match shows. */
export const shownSpirits = (held: Record<string, Held>) => Object.fromEntries(Object.entries(held ?? {}).map(([f, h]) => {
  const { extras, pay } = carried({ extras: h.supports, pay: h.pay });
  return [f, { id: h.id, name: SPIRITS.get(h.id)?.trait ?? '', type: typeOf(h.id), level: h.level, extras: extras.map(x => traitName(x) ?? ''), extraIds: extras, ...(pay ? { pay } : {}), ...(h.caught ? { caught: h.caught } : {}) }];
}));
