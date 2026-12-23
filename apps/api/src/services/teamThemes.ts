// Gives a season teams that belong together and names that fit them (seed/themes.ts).

import type { Pool } from 'pg';
import { many, maybe, one, tx, type Db } from '../db.js';
import { TEAMS, ULTIMATE_TEAMS } from '../seed/teams.js';
import { HOME_STAGES, THEMES, THINGS, THINGS_ONCE, type Theme } from '../seed/themes.js';
import { openSeason, type Editor } from './admin.js';
import { hasLocked } from './summonAdmin.js';
import { holdable } from './summons.js';
import { editTeams, setOwners, setPartners } from './tools.js';

const PLACEHOLDERS = new Set([...TEAMS, ...ULTIMATE_TEAMS].map(t => t.name));
const key = (slugs: string[]) => [...slugs].sort().join(' ');
const hasPlayed = async (db: Db, seasonId: string) => !!await maybe(db, `select 1 from sets where season_id = $1 and kind <> 'exhibition' and status in ('locked','live','complete') limit 1`, [seasonId]);

/**
 * Only a season whose teams all still have their placeholder names changes, so an admin's own names stay.
 * Teams that already fit a list only get its names. Otherwise fighters move, keeping their levels, but never once a match has been set or played.
 */
export async function themeTeams(db: Db, by: Editor, seasonId: string): Promise<'named' | 'regrouped' | null> {
  const { game_id: game } = await one(db, 'select game_id from seasons where id = $1', [seasonId]);
  const teams: Array<{ id: string; name: string; fighters: Array<{ id: string; slug: string }> }> = await many(db, `select t.id, t.name,
      json_agg(json_build_object('id', f.id, 'slug', c.slug)) fighters
    from cpu_teams t join cpu_team_memberships m on m.cpu_team_id = t.id and m.to_week is null join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id
    where t.season_id = $1 group by t.id order by t.name`, [seasonId]);
  if (!teams.length || !teams.every(t => PLACEHOLDERS.has(t.name))) return null;
  const rosters = new Map(teams.map(t => [key(t.fighters.map(f => f.slug)), t.id]));
  const lists = THEMES[game] ?? [], fits = (l: Theme[]) => l.length === teams.length;
  const played = await hasPlayed(db, seasonId);
  const same = (played ? lists : lists.slice(0, 1)).find(l => fits(l) && l.every(t => rosters.has(key(t.fighters))));
  const look = ({ name, shortName, color }: Theme) => ({ name, shortName, color });
  if (same) {
    await editTeams(db, by, seasonId, { teams: Object.fromEntries(same.map(t => [rosters.get(key(t.fighters))!, look(t)])) });
    await giveHomeStages(db, by, seasonId);
    await giveThings(db, by, seasonId);
    return 'named';
  }
  if (played) return null;
  const list = lists[0], fighterId = new Map(teams.flatMap(t => t.fighters.map(f => [f.slug, f.id] as const)));
  if (!list || !fits(list) || list.flatMap(t => t.fighters).length !== fighterId.size || !list.every(t => t.fighters.every(f => fighterId.has(f)))) return null;

  await editTeams(db, by, seasonId, {
    teams: Object.fromEntries(list.map((t, i) => [teams[i]!.id, look(t)])),
    pairs: Object.fromEntries(list.map((t, i) => [teams[i]!.id, t.fighters.map(f => fighterId.get(f)!)])),
  });
  await giveHomeStages(db, by, seasonId);
  await giveThings(db, by, seasonId);
  return 'regrouped';
}

/** The season's teams by their fighters, or null when they aren't the list's. */
async function themedTeams(db: Db, seasonId: string, list: Theme[]) {
  const teams = await many(db, `select t.id, json_object_agg(c.slug, f.id) fighters from cpu_teams t join cpu_team_memberships m on m.cpu_team_id = t.id and m.to_week is null
    join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id where t.season_id = $1 group by t.id`, [seasonId]);
  const byFighters = new Map(teams.map(t => [key(Object.keys(t.fighters)), t]));
  return teams.length === list.length && list.every(t => byFighters.has(key(t.fighters))) ? byFighters : null;
}

/**
 * Gives themed teams the home stages picked for them, once a season, so an admin's later changes stay.
 * A season that has set or played a match keeps its stages, and so does one whose teams have changed fighters.
 */
export async function giveHomeStages(db: Db, by: Editor, seasonId: string): Promise<boolean> {
  const { game_id: game, config } = await one(db, 'select game_id, config from seasons where id = $1', [seasonId]);
  const list = THEMES[game]?.[0], picks = HOME_STAGES[game];
  if (!list || !picks || config.homeStagesPicked || await hasPlayed(db, seasonId)) return false;
  const byFighters = await themedTeams(db, seasonId, list);
  if (!byFighters) return false;
  const stageId = new Map((await many(db, 'select id, slug from stages where game_id = $1', [game])).map(s => [s.slug as string, s.id as string]));
  const stages: Record<string, string[]> = {}, partners: Record<string, Record<string, string>> = {};
  for (const t of list) {
    const team = byFighters.get(key(t.fighters))!;
    const own = picks[t.shortName]!.split(' ').flatMap((slug, i): Array<[string, string]> => (slug === '-' ? [] : [[stageId.get(slug)!, team.fighters[t.fighters[i]!]]]));
    stages[team.id] = own.map(([id]) => id);
    partners[team.id] = Object.fromEntries(own);
  }
  await editTeams(db, by, seasonId, { stages });
  for (const [team, own] of Object.entries(partners)) await setPartners(db, by, team, own);
  await db.query(`update seasons set config = config || '{"homeStagesPicked": true}' where id = $1`, [seasonId]);
  return true;
}

/**
 * Gives themed teams the items, Pokémon and Assist Trophies picked for them, once a season, so later trades and an admin's changes stay.
 * Every team keeps as many as it has. It is one change in the season's history, which an admin can undo. Not once a match has locked or been played.
 */
export async function giveThings(db: Db, by: Editor, seasonId: string): Promise<boolean> {
  const season = await openSeason(db, seasonId), { game_id: game, config } = season, list = THEMES[game]?.[0], picks = THINGS[game];
  if (!list || !picks || config.manager || config.thingsPicked || await hasPlayed(db, seasonId) || await hasLocked(db, seasonId)) return false;
  const teams = await themedTeams(db, seasonId, list);
  if (!teams) return false;
  const held = await many(db, `select o.item_id, o.cpu_team_id from item_ownerships o where o.season_id = $1 and o.to_week is null order by o.item_id`, [seasonId]);
  const next: Record<string, string | null> = {};
  for (const [n, kind] of ['item', 'pokemon', 'assist'].entries()) {
    // An item in every match, such as the Smash Ball, belongs to nobody.
    const all = (await holdable(db, game, config, [kind])).filter(i => !(config.alwaysItems ?? []).includes(i.slug)), id = new Map(all.map(i => [i.slug as string, i.id as string]));
    const rows = list.map(t => {
      const team = teams.get(key(t.fighters))!.id as string, had = held.filter(o => o.cpu_team_id === team && all.some(i => i.id === o.item_id)).map(o => o.item_id as string);
      const best = picks[t.shortName]![n]!.split(' ').map(slug => id.get(kind === 'item' ? slug : `${kind}-${slug}`)).filter(x => x !== undefined);
      return { team, had, gets: best.slice(0, had.length) };
    });
    const taken = new Set(rows.flatMap(r => r.gets));
    const give = (r: typeof rows[number], from: string[]) => { for (const x of from) if (r.gets.length < r.had.length && !taken.has(x)) { taken.add(x); r.gets.push(x); } };
    for (const r of rows) give(r, r.had);
    for (const r of rows) give(r, all.map(i => i.id));
    for (const r of rows) for (const x of r.had) next[x] = null;
    for (const r of rows) for (const x of r.gets) next[x] = r.team;
  }
  await setOwners(db, by, seasonId, next);
  await db.query(`update seasons set config = config || '{"thingsPicked": true}' where id = $1`, [seasonId]);
  return true;
}

/** The seasons made before the list. A fault here never keeps the API from starting. */
export async function giveThingsOnce(pool: Pool, log: (line: string) => void = console.log, seasons = THINGS_ONCE) {
  for (const id of seasons) {
    try {
      if (await tx(pool, async c => !!await maybe(c, 'select 1 from seasons where id = $1', [id]) && giveThings(c, { id: null, now: new Date() }, id))) log(`season ${id}: every team has the items, Pokémon and Assist Trophies that suit it`);
    } catch (e) { console.error(`season ${id}: items that suit its teams failed`, e); }
  }
}
