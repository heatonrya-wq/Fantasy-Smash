// Gives a season teams that belong together and names that fit them (seed/themes.ts).

import { many, maybe, one, type Db } from '../db.js';
import { TEAMS, ULTIMATE_TEAMS } from '../seed/teams.js';
import { HOME_STAGES, THEMES, type Theme } from '../seed/themes.js';
import type { Editor } from './admin.js';
import { editTeams, setPartners } from './tools.js';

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
  return 'regrouped';
}

/**
 * Gives themed teams the home stages picked for them, once a season, so an admin's later changes stay.
 * A season that has set or played a match keeps its stages, and so does one whose teams have changed fighters.
 */
export async function giveHomeStages(db: Db, by: Editor, seasonId: string): Promise<boolean> {
  const { game_id: game, config } = await one(db, 'select game_id, config from seasons where id = $1', [seasonId]);
  const list = THEMES[game]?.[0], picks = HOME_STAGES[game];
  if (!list || !picks || config.homeStagesPicked || await hasPlayed(db, seasonId)) return false;
  const teams = await many(db, `select t.id, json_object_agg(c.slug, f.id) fighters from cpu_teams t join cpu_team_memberships m on m.cpu_team_id = t.id and m.to_week is null
    join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id where t.season_id = $1 group by t.id`, [seasonId]);
  const byFighters = new Map(teams.map(t => [key(Object.keys(t.fighters)), t]));
  if (teams.length !== list.length || !list.every(t => byFighters.has(key(t.fighters)))) return false;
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
