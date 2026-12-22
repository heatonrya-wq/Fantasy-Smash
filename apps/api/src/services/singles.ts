// Keeps the entries of a season without teams named after their fighters.

import { many, one, type Db } from '../db.js';
import { entryColor, isSingles, shortNames } from '../domain/singles.js';

/** Names every entry after its fighter. Run after anything that changes a fighter's name. `colors` also gives each its first color. */
export async function nameEntries(db: Db, seasonId: string, colors = false) {
  const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]);
  if (!isSingles(config)) return;
  const rows = await many(db, `select t.id, coalesce(f.nickname, c.name) name from cpu_teams t join cpu_team_memberships m on m.cpu_team_id = t.id and m.to_week is null
    join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id where t.season_id = $1 order by c.name, t.id`, [seasonId]);
  const short = shortNames(rows.map(r => r.name));
  for (const [i, r] of rows.entries()) {
    await db.query(`update cpu_teams set name = $2, short_name = $3, colors = case when $4::text is null then colors else colors || jsonb_build_object('primary', $4::text) end where id = $1`,
      [r.id, r.name, short[i], colors ? entryColor(i) : null]);
  }
}
