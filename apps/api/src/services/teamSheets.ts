// Every CPU team of a season with what matters to someone choosing one of its fighters: partners, chemistry, home stages,
// items and matches. One read for the draft room (all teams) and the fighter card (one team).

import { many, one, type Db } from '../db.js';
import { chemistry } from '../domain/cpuLeague.js';
import { seasonAtOnce } from '../domain/teamSize.js';
import { currentWeek } from './season.js';
import { setting } from './settings.js';

/** `plays`: in every game, taking turns with teammates, or never. `last` is the same character in the game's previous season. */
export interface SheetFighter { id: string; name: string; slug: string; game: string; level: number; playsAt: number; plays: 'all' | 'turns' | 'out'; last: { season: string; games: number; points: number } | null }
export interface TeamSheet {
  id: string; name: string; short_name: string; color: string | null; conference: string; division: string;
  /** In the team's order. A fighter's partners are the others. */
  fighters: SheetFighter[]; /** Null for a fighter without partners. */ chemistry: { state: string; setsTogether: number } | null;
  stages: Array<{ id: string; name: string; partnerId: string | null }>; items: Array<{ id: string; name: string }>; summons: Array<{ id: string; name: string; kind: string }>;
  /** Regular season matches, and the first three still to play. */
  sets: number; homeSets: number; next: Array<{ id: string; week: number; home: boolean; opponentId: string; opponent: string }>;
}

export async function teamSheets(db: Db, seasonId: string, now: Date, teamId: string | null = null): Promise<TeamSheet[]> {
  const season = await one(db, 'select id, game_id, config, starts_on from seasons where id = $1', [seasonId]);
  const week = (await currentWeek(db, seasonId, now)).week_number, held = (x: string) => `${x}.from_week <= $2 and (${x}.to_week is null or ${x}.to_week >= $2)`;
  const rows = await many(db, `with crew as (
      select m.cpu_team_id, max(m.from_week) formed, jsonb_agg(m.fighter_id) ids, coalesce(bool_or(m.joined_via <> 'initial' and m.from_week = top.week), false) new_pair,
        case when count(distinct m.chemistry_offset) = 1 then min(m.chemistry_offset) else 0 end shift
      from cpu_team_memberships m join (select cpu_team_id, max(from_week) week from cpu_team_memberships m where ${held('m')} group by 1) top using (cpu_team_id) where ${held('m')} group by 1),
    -- The game's previous season, by character. Test seasons don't count.
    before as (select se.id, se.name from seasons se where se.game_id = $3 and se.id <> $1 and se.test_now is null and se.starts_on < $4
      and exists (select 1 from fighter_set_points p join fighters f on f.id = p.fighter_id where f.season_id = se.id) order by se.starts_on desc limit 1),
    was as (select f.character_id, b.name season, sum(g.n)::int games, sum(p.total)::float / nullif(sum(g.n), 0) points from before b join fighters f on f.season_id = b.id join fighter_set_points p on p.fighter_id = f.id
      join lateral (select count(*) n from game_stat_lines l join match_games mg on mg.id = l.game_id where mg.set_id = p.set_id and l.fighter_id = p.fighter_id) g on true group by 1, 2)
    select t.id, t.name, t.short_name, t.colors->>'primary' color, co.name conference, d.name division, crew.new_pair, crew.shift,
      (select count(*)::int from sets s join season_weeks w on w.id = s.week_id join set_locked_settings l on l.set_id = s.id and (l.home_fighters @> crew.ids or l.away_fighters @> crew.ids)
        where t.id in (s.home_team_id, s.away_team_id) and s.status = 'complete' and w.week_number between crew.formed and $2) played,
      (select json_agg(json_build_object('id', f.id, 'name', coalesce(f.nickname, c.name), 'slug', c.slug, 'game', c.game_id, 'level', f.level,
          'last', case when was.games > 0 then json_build_object('season', was.season, 'games', was.games, 'points', was.points) end) order by m.position nulls last, m.from_week, m.fighter_id)
        from cpu_team_memberships m join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id left join was on was.character_id = f.character_id where m.cpu_team_id = t.id and ${held('m')}) fighters,
      (select coalesce(json_agg(json_build_object('id', x.id, 'name', x.name, 'partnerId', p.source_fighter_id) order by x.name), '[]') from home_stage_pool_entries p join stages x on x.id = p.stage_id where p.cpu_team_id = t.id and ${held('p')}) stages,
      (select coalesce(json_agg(json_build_object('id', i.id, 'name', i.name, 'kind', i.kind) order by i.kind desc, i.name), '[]') from item_ownerships o join items i on i.id = o.item_id where o.cpu_team_id = t.id and ${held('o')}) owned
    from cpu_teams t join divisions d on d.id = t.division_id join conferences co on co.id = d.conference_id join crew on crew.cpu_team_id = t.id
    where t.season_id = $1 and ($5::uuid is null or t.id = $5) order by t.name`, [seasonId, week, season.game_id, season.starts_on, teamId]);
  const sets = await many(db, `select s.id, w.week_number week, s.status, s.home_team_id home, s.away_team_id away, h.name home_name, a.name away_name from sets s join season_weeks w on w.id = s.week_id
    join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
    where s.season_id = $1 and s.kind = 'regular' and s.status <> 'void' and ($2::uuid is null or $2 in (s.home_team_id, s.away_team_id)) order by s.scheduled_at, s.id`, [seasonId, teamId]);
  const atOnce = seasonAtOnce(season.config, season.game_id), first = setting(season.config, 'lineup.who') === 'first';
  return rows.map(({ new_pair, shift, played, owned, fighters, ...t }) => {
    const alone = fighters.length === 1, together = alone ? 0 : Math.max(0, played + (shift ?? 0)), own = sets.filter(s => s.home === t.id || s.away === t.id);
    const chem = (level: number) => chemistry(together, new_pair, level, season.config.chemistry);
    return {
      ...t, chemistry: alone ? null : { state: chem(1).state, setsTogether: together },
      fighters: fighters.map((f: any, i: number) => ({ ...f, playsAt: alone ? f.level : chem(f.level).effectiveLevel, plays: fighters.length <= atOnce ? 'all' : !first ? 'turns' : i < atOnce ? 'all' : 'out' })),
      items: owned.filter((i: any) => i.kind === 'item').map(({ id, name }: any) => ({ id, name })), summons: owned.filter((i: any) => i.kind !== 'item'),
      sets: own.length, homeSets: own.filter(s => s.home === t.id).length,
      next: own.filter(s => ['scheduled', 'voting', 'locked'].includes(s.status)).slice(0, 3).map(s => ({ id: s.id, week: s.week, home: s.home === t.id, opponentId: s.home === t.id ? s.away : s.home, opponent: s.home === t.id ? s.away_name : s.home_name })),
    };
  }) as TeamSheet[];
}
