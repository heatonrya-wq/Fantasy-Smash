import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { SeasonView, StoryList, WeekView } from '../components/past-seasons';
import { facePath } from '../lib/faces';
import { gameAnchor, lineOf, PAST_SEASONS, pastSeason, STORIES, storyParts, topStories, weeklyWins, type PastSeason } from '../lib/past-seasons';

const games = (s: PastSeason) => s.weeks.filter(w => w.id !== 'playoffs').flatMap(w => w.games ?? []);
const words = (s: PastSeason) => JSON.stringify(s);

test('records add up: every win is somebody’s loss, and the games give the standings', () => {
  for (const s of PAST_SEASONS) {
    const rows = s.standings.flatMap(d => d.rows), lost14 = s.id === 'melee-2012' ? 1 : 0;
    assert.equal(rows.reduce((n, r) => n + r.won - r.lost, 0), 0, s.id);
    for (const r of rows) {
      const mine = games(s).filter(g => g.away === r.fighter || g.home === r.fighter), won = mine.filter(g => g[g.won] === r.fighter).length;
      assert.equal(mine.length + lost14, r.won + r.lost, `${s.id} ${r.fighter}`);
      assert.ok(r.won - won >= 0 && r.won - won <= lost14, `${s.id} ${r.fighter}`);
    }
    for (const w of s.weeks) for (const g of w.games ?? []) if (s.id !== 'ultimate-2020' && g.score) {
      const [away, home] = g.score as [number, number];
      if (away !== home) assert.equal(g.won, away > home ? 'away' : 'home', `${s.id} ${w.name} ${gameAnchor(g)}`);
    }
  }
});

test('the counts the documents give themselves', () => {
  assert.deepEqual(PAST_SEASONS.map(s => games(s).length), [180, 36, 193, 144]);
  assert.deepEqual(weeklyWins(pastSeason('melee-2012')!), [['Corydon', 9], ['Cade', 4]]);
  assert.deepEqual(weeklyWins(pastSeason('smash-64')!).map(w => w[1]), [2, 2, 2]);
  assert.deepEqual(Object.fromEntries(weeklyWins(pastSeason('melee-ultimate-2023')!)), { Andrew: 4, Ryan: 4, Cade: 3, Jacob: 1 });
});

test('no left-out line, last name or bare date slips through', () => {
  for (const s of PAST_SEASONS) {
    assert.doesNotMatch(words(s), /asian|hit a girl|"\d{5}"/i, s.id);
    assert.doesNotMatch(words(s), /\b(Cade|CADE|Corydon|CORYDON|Ryan|RYAN|Andrew|ANDREW|Jacob|JACOB) [A-Z][A-Za-z]+/, `${s.id}: a first name with a last name`);
  }
  assert.match(words(pastSeason('melee-2012')!), /The Captain crushes Peach 24-5/);
  assert.equal(pastSeason('melee-2012')!.weeks[5]!.games![0]!.words, undefined);
});

test('every fighter has a picture in the right game', () => {
  for (const s of PAST_SEASONS) for (const r of s.standings.flatMap(d => d.rows)) assert.ok(facePath(r.fighter, s.game), `${s.id} ${r.fighter}`);
});

test('every story links to a page that has it, and quotes that page', () => {
  assert.ok(topStories().length >= 8);
  for (const st of STORIES) {
    const { season, week, game } = storyParts(st);
    if (st.week) assert.ok(week?.games, st.title);
    if (st.game) assert.ok(game, st.title);
    if (st.top) assert.ok(st.quote, st.title);
    if (st.quote) assert.ok((game?.words ?? week?.extra?.words ?? '').includes(st.quote), `${st.title}: quote`);
    for (const f of st.fighters) assert.ok(lineOf(season, f), `${st.title}: ${f}`);
  }
});

test('the numbers in the stories', () => {
  const s = pastSeason('melee-ultimate-2023')!, peach = games(s).filter(g => [g.away, g.home].includes('peach')).map(g => g.score![g.away === 'peach' ? 0 : 1]!);
  assert.deepEqual([peach.reduce((a, b) => a + b), peach.filter(p => p === 0).length], [53, 5]);
  const bowser = s.weeks.flatMap(w => w.games ?? []).filter(g => [g.away, g.home].includes('bowser')).map(g => g[g.won] === 'bowser');
  assert.deepEqual([bowser.lastIndexOf(false), bowser.length], [2, 16]);
  assert.deepEqual(PAST_SEASONS.filter(x => x.id !== 'smash-64').map(x => { const r = lineOf(x, 'captain-falcon')!; return [r.won, r.lost]; }), [[9, 7], [7, 5], [5, 7]]);
  const w3 = pastSeason('melee-2012')!.weeks[2]!.owners!;
  assert.deepEqual(w3.map(o => [o.name, o.points, o.sum]), [['Cade', 144, undefined], ['Corydon', 153, 133]]);
});

test('every season and week renders, gaps say Missing, and each game keeps its own anchor', () => {
  for (const s of PAST_SEASONS) {
    const html = renderToStaticMarkup(<SeasonView season={s} />);
    assert.equal(html.match(/Missing/g)?.length ?? 0, s.weeks.filter(w => w.missing).length);
    for (const w of s.weeks.filter(w => w.games)) {
      const page = renderToStaticMarkup(<WeekView season={s} week={w} />), ids = [...page.matchAll(/<article id="([^"]+)"/g)].map(m => m[1]);
      assert.equal(new Set(ids).size, w.games!.length, `${s.id} ${w.name}`);
      assert.doesNotMatch(page, /undefined|NaN|null/);
    }
  }
  assert.match(renderToStaticMarkup(<SeasonView season={pastSeason('melee-2012')!} />), /Luigi<\/b>, according to a later blog/);
  assert.match(renderToStaticMarkup(<SeasonView season={pastSeason('smash-64')!} />), /Never finished: 6 of 14 weeks\. Cade’s asshole brother took the N64\./);
  assert.deepEqual(PAST_SEASONS.map(s => s.year), ['2012', '2015', '2020', '2023–24']);
  assert.doesNotMatch(renderToStaticMarkup(<StoryList stories={STORIES} />), /club/i);
});

test('both menus lead here', () => {
  for (const f of ['menu', 'mobile-nav']) assert.match(readFileSync(new URL(`../components/${f}.tsx`, import.meta.url), 'utf8'), /'\/past-seasons'/);
});
