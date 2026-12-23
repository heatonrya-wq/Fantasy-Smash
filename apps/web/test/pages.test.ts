// Checks rendered pages against the database behind the API.
// Needs a running site and its database: WEB_URL and DATABASE_URL (see apps/web/README.md).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const WEB = process.env.WEB_URL ?? 'http://127.0.0.1:3400';
if (!process.env.DATABASE_URL) throw new Error('set DATABASE_URL to the database the API is using');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
let season: any;
before(async () => {
  season = (await q('select * from seasons order by starts_on desc limit 1'))[0];
});
after(() => db.end());
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as any[];

async function page(path: string) {
  const r = await fetch(WEB + path);
  // Drop the streamed data and head so only visible text is checked.
  const html = (await r.text()).replace(/<(script|style|head)\b[\s\S]*?<\/\1>/g, '');
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
  const text = (s: string) => s.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&(amp|lt|gt|quot|#x27);/g, (_, e) => entities[e]!).replace(/\s+/g, ' ').trim();
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(m => ({ html: m[1]!, cells: [...m[1]!.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(c => text(c[1]!)) }));
  return { status: r.status, html, text: text(html), rows };
}
const rowFor = (p: Awaited<ReturnType<typeof page>>, href: string) => p.rows.find(r => r.html.includes(`href="${href}"`)) ?? assert.fail(`no row links to ${href}`);
const one = (n: unknown) => Number(n).toFixed(1);

test('standings match results counted in the database', async () => {
  const p = await page('/standings');
  const teams = await q(`select t.id, t.name,
      count(*) filter (where s.winner_team_id = t.id)::int w, count(*) filter (where s.winner_team_id <> t.id)::int l,
      coalesce(sum(case when s.home_team_id = t.id then s.home_games_won else s.away_games_won end), 0)::int gw,
      coalesce(sum(case when s.home_team_id = t.id then s.away_games_won else s.home_games_won end), 0)::int gl
    from cpu_teams t left join sets s on t.id in (s.home_team_id, s.away_team_id) and s.kind = 'regular' and s.status = 'complete'
    where t.season_id = $1 group by t.id`, [season.id]);
  assert.equal(teams.length, 13);
  for (const t of teams) {
    const cells = rowFor(p, `/teams/${t.id}`).cells;
    assert.ok(cells[0]!.startsWith(t.name)); // a clinched or eliminated label can follow the name
    assert.deepEqual(cells.slice(1, 3), [`${t.w}–${t.l}`, `${t.gw}–${t.gl}`]);
  }
});

test('fighter list and fighter pages match stored points', async () => {
  const p = await page('/fighters');
  const fighters = await q(`select f.id, f.level, c.name, coalesce((select sum(total) from fighter_set_points where fighter_id = f.id), 0) pts,
      (select count(*)::int from fighter_set_points where fighter_id = f.id) sets,
      (select coalesce(sum(l.kos), 0)::int from game_stat_lines l join match_games g on g.id = l.game_id join sets s on s.id = g.set_id where l.fighter_id = f.id and s.status = 'complete' and s.kind <> 'exhibition') kos,
      (select count(*)::int from game_stat_lines l join match_games g on g.id = l.game_id join sets s on s.id = g.set_id where l.fighter_id = f.id and s.status = 'complete' and s.kind <> 'exhibition') games
    from fighters f join characters c on c.id = f.character_id where f.season_id = $1`, [season.id]);
  assert.equal(fighters.length, 26);
  const heads = [...p.html.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(m => m[1]!.replace(/<[^>]+>/g, '').trim()), column = heads.findIndex(h => /^Pts/.test(h));
  assert.ok(column > 0, heads.join());
  await Promise.all(fighters.map(async f => {
    assert.equal(rowFor(p, `/fighters/${f.id}`).cells[column], f.games ? one(f.pts) : '–', f.name);
    const d = await page(`/fighters/${f.id}`);
    assert.equal(d.status, 200);
    assert.ok(d.text.includes(`Season points ${one(f.pts)}`), `${f.name} season points`);
    assert.ok(d.text.includes(`KOs per game ${f.games ? (f.kos / f.games).toFixed(2) : '–'}`), `${f.name} KOs`);
    assert.equal(d.rows.filter(r => r.cells.length).length, f.sets, `${f.name} game log length`);
  }));
});

test('set pages show the stored score, stat lines and points, labelled when simulated', async () => {
  const sets = await q(`select * from sets where season_id = $1 and status = 'complete' order by (kind = 'playoff') desc, scheduled_at desc limit 12`, [season.id]);
  await Promise.all(sets.map(async s => {
    const p = await page(`/sets/${s.id}`);
    assert.ok(p.text.includes(`${s.away_games_won}–${s.home_games_won}`));
    const points = await q('select * from fighter_set_points where set_id = $1', [s.id]);
    const lines = await q('select l.* from game_stat_lines l join match_games g on g.id = l.game_id where g.set_id = $1 order by g.game_number', [s.id]);
    assert.equal(p.text.includes('Simulated result'), lines.some(l => l.source === 'mock'));
    for (const pt of points) {
      const rows = p.rows.filter(r => r.html.includes(`/fighters/${pt.fighter_id}"`)).map(r => r.cells);
      assert.equal(rows[0]!.at(-1), one(pt.total));
      assert.deepEqual(rows.slice(1).map(c => c.slice(1).join()), lines.filter(l => l.fighter_id === pt.fighter_id)
        .map(l => [l.kos, l.ko_assists, l.sds, l.team_kills, l.stocks_remaining, `${Math.round(l.damage_dealt)}%`].join()));
    }
  }));
});

test('every week of the schedule lists exactly its sets', async () => {
  const sets = await q('select s.id, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1', [season.id]);
  for (let w = 1; w <= season.regular_weeks + season.playoff_rounds; w++) {
    const p = await page(`/schedule?week=${w}`);
    const shown = [...new Set([...p.html.matchAll(/href="\/sets\/([^"]+)"/g)].map(m => m[1]))].sort(); // the headliner is linked twice
    assert.deepEqual(shown, sets.filter(s => s.week_number === w).map(s => s.id).sort(), `week ${w}`);
  }
});

test('playoff seeds match the bracket, or follow the standings before it exists', async () => {
  const p = await page('/playoffs');
  const bracket = await q(`select b.seed, t.id, t.name from playoff_bracket_slots b join cpu_teams t on t.id = b.cpu_team_id where b.season_id = $1 and b.round = 0 order by b.seed`, [season.id]);
  const seeds = p.rows.filter(r => r.cells.length).map(r => [Number(r.cells[0]), r.cells[1]]);
  assert.equal(seeds.length, 6);
  if (bracket.length) {
    assert.deepEqual(seeds, bracket.map(b => [b.seed, b.name]));
    // The standings page projects seeds on its own, so a finished season checks that projection too.
    const standings = await page('/standings');
    for (const b of bracket) assert.equal(rowFor(standings, `/teams/${b.id}`).cells[3], String(b.seed));
    const [final] = await q(`select t.name from sets s join cpu_teams t on t.id = s.winner_team_id where s.season_id = $1 and s.playoff_round = 3`, [season.id]);
    if (final) assert.ok(p.text.includes(`League champion ${final.name}`));
  } else assert.ok(p.text.includes('If the season ended today'));
});

test('team pages load with their fighters and full schedule', async () => {
  for (const t of await q('select id, name from cpu_teams where season_id = $1', [season.id])) {
    const p = await page(`/teams/${t.id}`);
    assert.equal(p.status, 200);
    const [{ n }] = await q(`select count(*)::int n from sets where $1 in (home_team_id, away_team_id) and status <> 'void' and kind <> 'exhibition'`, [t.id]);
    assert.equal([...p.html.matchAll(/href="\/sets\//g)].length, n, t.name);
    for (const m of await q(`select c.name from cpu_team_memberships m join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id where m.cpu_team_id = $1 and m.to_week is null`, [t.id]))
      assert.ok(p.text.includes(m.name));
  }
});

test('an upcoming set shows its stages, without results or win chances', async t => {
  const [s] = await q(`select id from sets where season_id = $1 and status = 'scheduled' order by scheduled_at limit 1`, [season.id]);
  if (!s) return t.skip('every set has been played');
  const p = await page(`/sets/${s.id}`);
  assert.ok(p.text.includes('Possible stages') && !/win chance/i.test(p.text));
  assert.ok(!p.text.includes('Simulated result') && !p.text.includes('Fantasy points'));
});

test('league pages match the stored league, and private leagues stay hidden', async t => {
  const list = await page('/leagues');
  assert.equal(list.status, 200);
  const all = await q('select * from leagues where season_id = $1', [season.id]);
  for (const l of all.filter(l => l.visibility === 'private')) {
    assert.ok(!list.html.includes(l.id));
    assert.equal((await page(`/leagues/${l.id}`)).status, 404);
    for (const x of await q('select id from fantasy_teams where league_id = $1', [l.id])) assert.equal((await page(`/fantasy-teams/${x.id}`)).status, 404);
  }
  const open = all.filter(l => l.visibility === 'public');
  if (!open.length) return t.skip('no public league to check');
  for (const l of open) {
    assert.ok(list.html.includes(`href="/leagues/${l.id}"`));
    const p = await page(`/leagues/${l.id}`);
    const teams = await q('select t.id, t.name, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1', [l.id]);
    const ms = await q('select * from fantasy_matchups where league_id = $1', [l.id]);
    for (const x of teams) {
      const mine = ms.filter(m => m.kind === 'regular' && m.home_points !== null && [m.home_team_id, m.away_team_id].includes(x.id));
      const sum = (side: boolean) => one(mine.reduce((n, m) => n + Number((m.home_team_id === x.id) === side ? m.home_points : m.away_points), 0));
      const w = mine.filter(m => m.winner_id === x.id).length, ties = mine.filter(m => !m.winner_id).length;
      assert.deepEqual(rowFor(p, `/fantasy-teams/${x.id}`).cells, [x.name, x.handle, `${w}–${mine.length - w - ties}–${ties}`, sum(true), sum(false)]);

      const d = await page(`/fantasy-teams/${x.id}`);
      const roster = await q('select fighter_id from roster_entries where fantasy_team_id = $1 and released_at is null', [x.id]);
      assert.deepEqual(d.rows.filter(r => r.cells.length).map(r => /fighters\/([^"]+)"/.exec(r.html)?.[1]).sort(), roster.map(r => r.fighter_id).sort(), x.name);
      assert.equal(d.rows.filter(r => r.cells[1] === 'Starter').length, l.starters);
    }
    const name = new Map(teams.map(x => [x.id, x.name]));
    for (const week of new Set(ms.map(m => m.week_number))) {
      const { text } = await page(`/leagues/${l.id}?week=${week}`);
      for (const m of ms.filter(m => m.week_number === week && m.home_points !== null)) {
        assert.ok(text.includes(`${name.get(m.home_team_id)} ${one(m.home_points)} ${name.get(m.away_team_id)} ${one(m.away_points)}`), `week ${week}`);
      }
    }
    const picks = await q('select p.*, t.name from draft_picks p join fantasy_teams t on t.id = p.fantasy_team_id where p.league_id = $1 order by p.pick_number', [l.id]);
    const board = p.rows.filter(r => r.cells.length === 4);
    assert.deepEqual(board.map(r => [/fighters\/([^"]+)"/.exec(r.html)?.[1], ...r.cells.slice(1)]), picks.map(k => [k.fighter_id, k.name, String(k.round), String(k.pick_number)]));
  }
});

test('unknown pages answer 404', async () => {
  for (const path of ['/fighters/nope', '/teams/00000000-0000-0000-0000-000000000000', '/sets/nope', '/leagues/nope', '/fantasy-teams/nope', '/missing']) assert.equal((await page(path)).status, 404, path);
});
