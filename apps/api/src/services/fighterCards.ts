// What a fighter's hover card and the draft room show about each fighter: their team, partners, home stages, the team's
// items, Pokémon and Assist Trophies, and season totals. home_stages are the whole team's, since home games draw from all of
// them; fighter_id says which teammate brought each one (null: the team's own). One query for a whole season, or for chosen fighters.
// This is the shared shape (FighterCard in apps/web/lib/types.ts); add fields, never rename them.
import { many, type Db } from '../db.js';
import { SCORED_GAMES, STAT_SUMS } from './queries.js';

/** Cards for every fighter in a season as of `week`, or only `ids`. Totals are null for a fighter who hasn't played; pages divide by games. */
export async function fighterCards(db: Db, seasonId: string, week: number, ids: string[] | null = null) {
  return many(db, `
    with fs as (
      select f.id, coalesce(f.nickname, c.name) name, c.name "character", c.slug, c.game_id game, f.level, f.picture_url,
        (select m.cpu_team_id from cpu_team_memberships m where m.fighter_id = f.id and m.from_week <= $2 and (m.to_week is null or m.to_week >= $2) order by m.from_week desc limit 1) team_id
      from fighters f join characters c on c.id = f.character_id where f.season_id = $1 and ($3::uuid[] is null or f.id = any($3)))
    select fs.id, fs.name, fs."character", fs.slug, fs.game, fs.level, fs.picture_url,
      case when t.id is null then null else json_build_object('id', t.id, 'name', t.name, 'short_name', t.short_name, 'color', t.colors->>'primary', 'conference', co.name, 'division', d.name) end team,
      coalesce((select json_agg(json_build_object('id', p.id, 'name', coalesce(p.nickname, pc.name), 'slug', pc.slug, 'game', pc.game_id, 'level', p.level) order by coalesce(p.nickname, pc.name))
        from cpu_team_memberships pm join fighters p on p.id = pm.fighter_id join characters pc on pc.id = p.character_id
        where pm.cpu_team_id = fs.team_id and pm.fighter_id <> fs.id and pm.from_week <= $2 and (pm.to_week is null or pm.to_week >= $2)), '[]') partners,
      coalesce((select json_agg(json_build_object('id', s.id, 'name', s.name, 'fighter_id', h.source_fighter_id) order by s.name) from home_stage_pool_entries h join stages s on s.id = h.stage_id
        where h.cpu_team_id = fs.team_id and h.from_week <= $2 and (h.to_week is null or h.to_week >= $2)), '[]') home_stages,
      coalesce((select json_agg(json_build_object('id', i.id, 'name', i.name, 'kind', i.kind) order by i.kind, i.name) from item_ownerships o join items i on i.id = o.item_id
        where o.cpu_team_id = fs.team_id and o.from_week <= $2 and (o.to_week is null or o.to_week >= $2)), '[]') held,
      coalesce(pt.points, 0)::float season_points, st.*
    from fs left join cpu_teams t on t.id = fs.team_id left join divisions d on d.id = t.division_id left join conferences co on co.id = d.conference_id
    left join (select fighter_id, sum(total) points from fighter_set_points group by fighter_id) pt on pt.fighter_id = fs.id
    left join lateral (select ${STAT_SUMS} from ${SCORED_GAMES} where l.fighter_id = fs.id) st on true
    order by fs.name`, [seasonId, week, ids]).then(rows => rows.map(({ held, ...r }) => ({
      ...r, items: held.filter((i: any) => i.kind === 'item').map(({ id, name }: any) => ({ id, name })), summons: held.filter((i: any) => i.kind !== 'item'),
    })));
}
