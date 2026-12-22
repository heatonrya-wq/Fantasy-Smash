// Gives a season teams that belong together and names that fit them (seed/themes.ts).

import { many, maybe, one, type Db } from '../db.js';
import { homeStages } from '../seed/catalog.js';
import { TEAMS, ULTIMATE_TEAMS } from '../seed/teams.js';
import { THEMES, type Theme } from '../seed/themes.js';
import type { Editor } from './admin.js';
import { editTeams, setPartners } from './tools.js';

const PLACEHOLDERS = new Set([...TEAMS, ...ULTIMATE_TEAMS].map(t => t.name));
const key = (slugs: string[]) => [...slugs].sort().join(' ');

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
  const played = !!await maybe(db, `select 1 from sets where season_id = $1 and kind <> 'exhibition' and status in ('locked','live','complete') limit 1`, [seasonId]);
  const same = (played ? lists : lists.slice(0, 1)).find(l => fits(l) && l.every(t => rosters.has(key(t.fighters))));
  const look = ({ name, shortName, color }: Theme) => ({ name, shortName, color });
  if (same) {
    await editTeams(db, by, seasonId, { teams: Object.fromEntries(same.map(t => [rosters.get(key(t.fighters))!, look(t)])) });
    return 'named';
  }
  if (played) return null;
  const list = lists[0], fighterId = new Map(teams.flatMap(t => t.fighters.map(f => [f.slug, f.id] as const)));
  if (!list || !fits(list) || list.flatMap(t => t.fighters).length !== fighterId.size || !list.every(t => t.fighters.every(f => fighterId.has(f)))) return null;

  // Melee's home stages follow the fighters. Other games' stages stay with the team, shared out again among its new fighters.
  const stageId = new Map((await many(db, 'select id, slug from stages where game_id = $1', [game])).map(s => [s.slug as string, s.id as string]));
  const stages = new Map<string, string[]>();
  for (const [i, t] of list.entries()) {
    stages.set(teams[i]!.id, game === 'melee' ? homeStages(t.fighters[0]!, t.fighters[1]!).flat().map(s => stageId.get(s)!)
      : (await many(db, 'select stage_id from home_stage_pool_entries where cpu_team_id = $1 and to_week is null order by stage_id', [teams[i]!.id])).map(s => s.stage_id));
  }
  await editTeams(db, by, seasonId, {
    teams: Object.fromEntries(list.map((t, i) => [teams[i]!.id, look(t)])),
    pairs: Object.fromEntries(list.map((t, i) => [teams[i]!.id, t.fighters.map(f => fighterId.get(f)!)])),
    ...(game === 'melee' ? { stages: Object.fromEntries(stages) } : {}),
  });
  for (const [i, t] of list.entries()) {
    const own = stages.get(teams[i]!.id)!;
    await setPartners(db, by, teams[i]!.id, Object.fromEntries(own.map((s, k) => [s, fighterId.get(t.fighters[Math.floor(k * t.fighters.length / own.length)]!)!])));
  }
  return 'regrouped';
}
