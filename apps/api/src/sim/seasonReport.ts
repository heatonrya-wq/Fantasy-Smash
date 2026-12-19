// Summarize games played by the real runner during realSeason.ts. It can be run while the season is still in progress.
// Usage: DATABASE_URL=... node --import tsx apps/api/src/sim/seasonReport.ts <state folder>

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPool, many } from '../db.js';

const state = process.argv[2];
if (!state || !process.env.DATABASE_URL) throw new Error('Set DATABASE_URL and pass the state folder');
const pool = createPool(process.env.DATABASE_URL);
const table = async (title: string, sql: string) => { console.log(`\n${title}`); console.table(await many(pool, sql)); };

const path = join(state, 'games', 'games.jsonl');
const entries: any[] = existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
const played = entries.filter(e => !e.error);
const failed = entries.filter(e => e.error);
const mismatched = entries.filter(e => e.mismatches?.length);
const has = (e: any, ids: number[]) => e.settings.fighters.some((f: any) => ids.includes(f.character));
const seconds = played.map(e => e.seconds).sort((a, b) => a - b);
console.log(`games uploaded: ${played.length}; attempts replayed: ${failed.length}; attempts with mismatches: ${mismatched.length}`);
console.log(`games with Zelda: ${played.filter(e => has(e, [18])).length}; with Sheik: ${played.filter(e => has(e, [19])).length}; stages used: ${new Set(played.map(e => e.settings.stage)).size} of 29`);
console.log(`seconds per game: median ${seconds[Math.floor(seconds.length / 2)]}, longest ${seconds.at(-1)}; total ${(seconds.reduce((a, b) => a + b, 0) / 3600).toFixed(1)} h`);
for (const e of mismatched) console.log(`MISMATCH ${e.replay}: ${e.mismatches.join('; ')}`);
for (const e of failed) console.log(`REPLAYED set ${e.set} game ${e.game}: ${e.error}`);

await table('Sets by week', `select w.week_number week, count(*) filter (where s.status = 'complete')::int done, count(*)::int scheduled,
  count(*) filter (where s.status = 'complete' and s.home_games_won > s.away_games_won)::int home_wins from sets s join season_weeks w on w.id = s.week_id
  where w.phase = 'regular' group by 1 order by 1`);
await table('Fighters by chemistry', `select m.value->>'chemistry' state, count(*)::int fighter_sets from set_locked_settings l, jsonb_each(l.fighter_mods) m group by 1 order by 2 desc`);
await table('Game endings', `select end_reason, count(*)::int games, round(avg(duration_frames) / 60)::int avg_seconds, round(max(duration_frames) / 60)::int longest from match_games group by 1`);
await table('Win rate by effective level', `select p.effective_level level, count(*)::int games, round(100.0 * avg(l.game_win::int))::int win_pct, round(avg(l.damage_dealt))::int damage,
  round(avg(l.kos), 2)::float kos, round(avg(l.sds), 2)::float sds from game_participants p join game_stat_lines l on l.game_id = p.game_id and l.fighter_id = p.fighter_id group by 1 order by 1`);
await table('Fighters', `select c.name, f.level, count(*)::int games, round(100.0 * avg(l.game_win::int))::int win_pct, round(avg(l.kos), 2)::float kos, round(avg(l.stocks_lost), 2)::float lost,
  round(avg(l.sds), 2)::float sds, round(avg(l.damage_dealt))::int damage from game_stat_lines l join fighters f on f.id = l.fighter_id join characters c on c.id = f.character_id group by 1, 2 order by 4 desc, 5 desc`);
await pool.end();
