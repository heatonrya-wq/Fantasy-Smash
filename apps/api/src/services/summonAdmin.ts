// Admin edits to a season's Pokémon and Assist Trophies: on or off, how many each team gets, which are left out, and dealing them
// again. All of it ends when the season's first match locks. Moving one works like items, in admin.ts and tools.ts.

import { randomInt } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { rng } from '../domain/odds.js';
import { checkHolders, editWeek, moveItems, only, openSeason, record, undoers, type Change, type Editor, type ItemMove } from './admin.js';
import { deal, holdable, kindsOf, kindsOn, mostEach, outOfPool, readRules, type SummonRules } from './summons.js';

/** Whether a league match has locked. Practice matches don't count. */
export const hasLocked = async (db: Db, seasonId: string) => !!await maybe(db, `select 1 from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1 and s.kind <> 'exhibition' limit 1`, [seasonId]);

const shuffled = <T>(list: T[], rand: () => number) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

/** Saves the rules and moves what changes hands, as one change that can be undone. */
async function save(db: Db, by: Editor, season: any, next: SummonRules, moves: ItemMove[]): Promise<Change> {
  const old: SummonRules | null = season.config.summons ?? null;
  if (!moves.length && isDeepStrictEqual(old, next)) return { id: null };
  await db.query('update seasons set config = config || $2::jsonb where id = $1', [season.id, { summons: next }]);
  await moveItems(db, season.id, moves, await editWeek(db, season.id));
  await checkHolders(db, season.id);
  return record(db, by, season.id, 'season.summons', 'seasons', season.id, { summons: old, moves: [] }, { summons: next, moves });
}

/**
 * Changes the rules, and with `redeal` deals the kinds that are on again. Turning a kind on or changing how many each team gets deals
 * it. Leaving some out only replaces those. `fit` is for rules saved in another season.
 */
export async function setSummons(db: Db, by: Editor, seasonId: string, input: any, fit = false, rand: () => number = rng(randomInt(2 ** 31))): Promise<Change> {
  const season = await openSeason(db, seasonId), { redeal, ...change } = input ?? {};
  if (redeal !== undefined && typeof redeal !== 'boolean') throw new HttpError(400, 'bad_summons');
  if (!kindsOf(season.game_id).length) throw new HttpError(409, 'no_summons');
  const teams = (await many(db, 'select id from cpu_teams where season_id = $1 order by name', [seasonId])).map(t => t.id as string);
  const old: SummonRules = season.config.summons ?? {}, next = readRules(season.game_id, Math.max(1, teams.length), old, change, fit);
  if (isDeepStrictEqual(old, next) && !redeal) return { id: null };
  if (await hasLocked(db, seasonId)) throw new HttpError(409, 'season_has_started');

  const owned = await many(db, 'select o.item_id, o.cpu_team_id, i.kind, i.slug from item_ownerships o join items i on i.id = o.item_id where o.season_id = $1 and o.to_week is null order by i.slug', [seasonId]);
  const moves: ItemMove[] = [];
  for (const kind of kindsOf(season.game_id)) {
    const before = owned.filter(o => o.kind === kind), now = next[kind]!;
    const free = shuffled((await holdable(db, season.game_id, { summons: next }, [kind])).map(i => i.id as string), rand);
    const after = new Map<string, string>();
    if (now.on && (redeal || !old[kind]?.on || old[kind]!.each !== now.each)) for (const d of deal(free, teams, now.each!)) after.set(d.item, d.team);
    else if (now.on) {
      for (const o of before) if (free.includes(o.item_id)) after.set(o.item_id, o.cpu_team_id);
      const left = free.filter(i => !before.some(o => o.item_id === i));
      for (const o of before) if (!free.includes(o.item_id) && left.length) after.set(left.pop()!, o.cpu_team_id);
    }
    const was = new Map(before.map(o => [o.item_id as string, o.cpu_team_id as string]));
    for (const item of new Set([...was.keys(), ...after.keys()])) {
      const from = was.get(item) ?? null, to = after.get(item) ?? null;
      if (from !== to) moves.push({ item, from, to });
    }
  }
  // Poké Balls, Assist Trophies and Master Balls belong to nobody now, so whoever had one gets another item.
  const gone = owned.filter(o => o.kind === 'item' && outOfPool({ summons: next }).includes(o.slug));
  const spare = shuffled((await holdable(db, season.game_id, { summons: next }, ['item'])).filter(i => !owned.some(o => o.item_id === i.id) && !(season.config.alwaysItems ?? []).includes(i.slug)).map(i => i.id as string), rand);
  for (const o of gone) {
    moves.push({ item: o.item_id, from: o.cpu_team_id, to: null });
    if (spare.length) moves.push({ item: spare.pop()!, from: null, to: o.cpu_team_id });
  }
  return save(db, by, season, next, moves);
}

undoers['season.summons'] = async (db, by, c, still) => {
  const season = await openSeason(db, c.entity_id);
  still({ summons: season.config.summons ?? null, moves: c.after.moves });
  if (await hasLocked(db, season.id)) throw new HttpError(409, 'season_has_started');
  return save(db, by, season, c.before.summons ?? readRules(season.game_id, 1, undefined), c.after.moves.map((m: ItemMove) => ({ item: m.item, from: m.to, to: m.from })));
};

/** What the admin page shows, or null for a game without them. */
export async function summonsView(db: Db, season: any) {
  const kinds = kindsOf(season.game_id);
  if (!kinds.length) return null;
  const { teams } = await one(db, 'select greatest(count(*), 1)::int teams from cpu_teams where season_id = $1', [season.id]), on = kindsOn(season.config);
  const all = await many(db, 'select id, name, slug, kind from items where game_id = $1 and kind = any($2) order by name', [season.game_id, kinds]);
  return {
    locked: await hasLocked(db, season.id),
    kinds: kinds.map(kind => {
      const rule = season.config.summons?.[kind], leftOut: string[] = rule?.leftOut ?? [], most = mostEach(season.game_id, kind, teams, leftOut);
      return { kind, on: on.includes(kind), each: (rule?.each ?? Math.min(2, most)) as number, teams, leftOut, list: all.filter(i => i.kind === kind) };
    }),
  };
}
