// What the draft room shows about each CPU team besides its fighters' cards (fighterCards.ts): chemistry, who plays, the
// matches ahead, and how the same characters did in the game's previous season.

import { many, one, type Db } from '../db.js';
import { chemistry, hasChemistry } from '../domain/cpuLeague.js';
import { seasonAtOnce } from '../domain/teamSize.js';
import { currentWeek } from './season.js';
import { setting } from './settings.js';

export interface TeamSheet {
  id: string; /** Null for a fighter without partners. */ chemistry: { state: string; setsTogether: number } | null;
  /** In the team's order. `plays`: in every game, taking turns with teammates, or never. `last` is the character's points and games in the game's previous season. */
  fighters: Array<{ id: string; playsAt: number; plays: 'all' | 'turns' | 'out'; last: { season: string; games: number; points: number } | null }>;
  /** Regular season matches, and the first three still to play. */
  sets: number; homeSets: number; next: Array<{ id: string; week: number; home: boolean; opponentId: string; opponent: string }>;
}

export async function teamSheets(db: Db, seasonId: string, now: Date): Promise<TeamSheet[]> {
  const season = await one(db, 'select id, game_id, config, starts_on from seasons where id = $1', [seasonId]);
  const week = (await currentWeek(db, seasonId, now)).week_number, held = `m.from_week <= $2 and (m.to_week is null or m.to_week >= $2)`;
  const rows = await many(db, `with top as (select cpu_team_id, max(from_week) formed from cpu_team_memberships m where ${held} group by 1),
    crew as (select m.cpu_team_id, top.formed, jsonb_agg(m.fighter_id) ids, bool_or(m.joined_via <> 'initial' and m.from_week = top.formed) new_pair,
        case when count(distinct coalesce(m.chemistry_offset, 0)) = 1 then max(coalesce(m.chemistry_offset, 0)) else 0 end shift
      from cpu_team_memberships m join top using (cpu_team_id) where ${held} group by 1, 2),
    -- Test seasons don't count.
    before as (select se.id, se.name from seasons se where se.game_id = $3 and se.id <> $1 and se.test_now is null and se.starts_on < $4
      and exists (select 1 from fighter_set_points p join fighters f on f.id = p.fighter_id where f.season_id = se.id) order by se.starts_on desc limit 1),
    was as (select f.character_id, b.name season, sum(g.n)::int games, sum(p.total)::float / nullif(sum(g.n), 0) points from before b join fighters f on f.season_id = b.id join fighter_set_points p on p.fighter_id = f.id
      join lateral (select count(*) n from game_stat_lines l join match_games mg on mg.id = l.game_id where mg.set_id = p.set_id and l.fighter_id = p.fighter_id) g on true group by 1, 2)
    select t.id, crew.new_pair, crew.shift,
      (select count(*)::int from sets s join season_weeks w on w.id = s.week_id join set_locked_settings l on l.set_id = s.id and (l.home_fighters @> crew.ids or l.away_fighters @> crew.ids)
        where t.id in (s.home_team_id, s.away_team_id) and s.status = 'complete' and w.week_number between crew.formed and $2) played,
      (select json_agg(json_build_object('id', f.id, 'level', f.level, 'last', case when was.games > 0 then json_build_object('season', was.season, 'games', was.games, 'points', was.points) end)
          order by m.position nulls last, m.from_week, m.fighter_id)
        from cpu_team_memberships m join fighters f on f.id = m.fighter_id left join was on was.character_id = f.character_id where m.cpu_team_id = t.id and ${held}) fighters
    from cpu_teams t join crew on crew.cpu_team_id = t.id where t.season_id = $1 order by t.name`, [seasonId, week, season.game_id, season.starts_on]);
  const sets = await many(db, `select s.id, w.week_number week, s.status, s.home_team_id home, s.away_team_id away, h.name home_name, a.name away_name from sets s join season_weeks w on w.id = s.week_id
    join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
    where s.season_id = $1 and s.kind = 'regular' and s.status <> 'void' order by s.scheduled_at, s.id`, [seasonId]);
  const atOnce = seasonAtOnce(season.config, season.game_id), first = setting(season.config, 'lineup.who') === 'first';
  return rows.map(({ id, new_pair, shift, played, fighters }) => {
    const alone = fighters.length === 1, together = alone ? 0 : Math.max(0, played + shift), own = sets.filter(s => s.home === id || s.away === id);
    const chem = (level: number) => chemistry(together, new_pair, level, season.config.chemistry);
    return {
      id, chemistry: alone || !hasChemistry(season.config.chemistry) ? null : { state: chem(1).state, setsTogether: together },
      fighters: fighters.map((f: any, i: number) => ({ id: f.id, last: f.last, playsAt: alone ? f.level : chem(f.level).effectiveLevel, plays: fighters.length <= atOnce ? 'all' : !first ? 'turns' : i < atOnce ? 'all' : 'out' })),
      sets: own.length, homeSets: own.filter(s => s.home === id).length,
      next: own.filter(s => ['scheduled', 'voting', 'locked'].includes(s.status)).slice(0, 3).map(s => ({ id: s.id, week: s.week, home: s.home === id, opponentId: s.home === id ? s.away : s.home, opponent: s.home === id ? s.away_name : s.home_name })),
    };
  });
}
