import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GUIDE, guideRules } from '../components/guide';
import { guideFor } from '../components/guide-manager';
import { V1_WEIGHTS } from '../../api/src/domain/scoring';
import type { Season } from '../lib/types';

const season = (config = {}, phase = 'drafting') => ({ name: 'Season 2', phase, starts_on: '2027-01-06', config } as unknown as Season);
const html = (id: string, s: Season | null) => renderToStaticMarkup(<>{GUIDE.find(x => x.id === id)!.body(guideRules(s))}</>);
const text = (id: string, s: Season | null = season()) => html(id, s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('every guide section renders with and without a season, and links only to sections that exist', () => {
  const ids = new Set(GUIDE.map(s => s.id));
  assert.equal(ids.size, GUIDE.length);
  for (const { id } of GUIDE) for (const when of [null, season()]) {
    const page = html(id, when);
    assert.doesNotMatch(page, /undefined|NaN|\[object/, id);
    for (const [, to] of page.matchAll(/href="\/about\/([^"]+)"/g)) assert.ok(ids.has(to!), `${id} links to ${to}`);
  }
});

test('a manager season has its own guide, without votes', () => {
  const r = guideRules({ ...season({ manager: { owners: 8, squads: 4 }, fantasy: { tradeDeadlineWeek: 10 } }), game_id: 'ultimate', regular_weeks: 12, shape: { teams: 32, size: 3, stages: 3, items: 2, conferences: [[4, 4, 4, 4], [4, 4, 4, 4]] } } as unknown as Season);
  const pages = guideFor(r), ids = new Set(pages.map(s => s.id));
  assert.equal(guideFor(guideRules(null)), GUIDE); assert.ok(!ids.has('voting'));
  for (const s of pages) {
    const page = renderToStaticMarkup(<>{s.body(r)}</>), words = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.doesNotMatch(words, /undefined|NaN|\[object|vote|shareholder|doubles/i, s.id);
    for (const [, to] of page.matchAll(/href="\/about\/([^"]+)"/g)) assert.ok(ids.has(to!), `${s.id} links to ${to}`);
    if (s.id === 'fighter-league') assert.match(words, /no two are in the same division.*eight divisions in two conferences/);
    if (s.id === 'playoffs') assert.match(words, /eight division winners.*An owner can have several teams in/);
  }
});

test('the guide lists every scoring rule and its example adds up', () => {
  const t = text('scoring');
  for (const n of Object.values(V1_WEIGHTS)) if (n) assert.ok(t.includes(n > 0 ? `+${n}` : `−${-n}`));
  // 3 + 6 + 1 + 2 + 2.4 − 0.2 + 1, then 3 + 2 + 2 − 2 + 1 + 1.8, averaged, plus 5.
  assert.match(t, /example: 16\.5 points.* 15\.2 points.* 7\.8 points.*average is 11\.5\./);
});

test('match rules follow the season, and leagues close on the Monday before opening night', () => {
  assert.match(text('overview'), /Wednesday, January 6.*Monday, January 4/);
  assert.doesNotMatch(text('overview', season({}, 'regular')), /January/);
  const t = text('fighter-league', season({ stocks: 3, bestOfRegular: 5, levelRange: [4, 8] }));
  assert.match(t, /from 4 to 8/);
  assert.match(t, /3 stocks, 8 minutes/);
  assert.match(t, /Regular matches Best of 5/);
});

test('the guide describes the game of the season it is for', () => {
  const of = (game_id: string, config = {}) => ({ ...season(config), game_id }) as Season;
  for (const game of ['melee', 'ssb64', 'smash-remix', 'brawl', 'smash4', 'smash4-3ds', 'ultimate']) for (const { id } of GUIDE) {
    const page = text(id, of(game));
    assert.doesNotMatch(page, /undefined|NaN|\[object/, `${game} ${id}`);
    if (game !== 'melee') assert.doesNotMatch(page, /Melee/, `${game} ${id}`);
  }
  assert.match(text('fighter-league', of('brawl')), /39 fighters.*13 teams of three.*All 3 games are played.*156 matches/);
  assert.match(text('your-week', of('brawl', { slotTimesEt: ['22:00', '22:30', '23:00'] })), /Two matches: 10:00 and 10:30 PM ET.*Three matches: 10:00, 10:30 and 11:00 PM ET/);
  const late = of('ultimate', { slotTimesEt: ['23:30', '24:00', '24:30', '25:00', '25:30'] });
  assert.match(text('your-week', late), /Four matches: 11:30 PM, 12:00, 12:30 and 1:00 AM ET/);
  assert.match(text('fighter-league', late), /32 teams of three.*384 matches/);
  assert.match(text('playoffs', late), /eight division winners/);
});

test('the guide explains teams’ own Pokémon and Assist Trophies only in seasons that have them', () => {
  const pages = (config: object) => GUIDE.map(({ id }) => text(id, season(config))).join(' ');
  assert.doesNotMatch(pages({}), /Pokémon|team is dealt|undefined/);
  const one = pages({ summons: { pokemon: { on: true, each: 2 }, assist: { on: false, each: null } } });
  assert.match(one, /dealt two Pokémon at random.*opens a Poké Ball, one of its own team’s comes out/);
  assert.match(one, /Pokémon swap/);
  assert.doesNotMatch(one, /Assist Troph|undefined|NaN/);
  assert.match(pages({ summons: { pokemon: { on: true, each: 1 }, assist: { on: true, each: 1 } } }), /dealt one Pokémon and one Assist Trophy at random.*opens a Poké Ball or an Assist Trophy/);
});

test('the guide follows a season an admin shaped', () => {
  const s = { ...season({ playoffs: { from: 'season', teams: 5, seeding: 'record', bracket: 'fixed' }, standings: { tiebreak: 'won,diff,h2h' }, matchDays: [5, 6], matchesPerWeek: 4, slotTimesEt: ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00'] }), game_id: 'melee', regular_weeks: 8,
    shape: { teams: 6, size: 4, stages: 3, items: 1, conferences: [[3], [3]] } } as unknown as Season;
  for (const { id } of GUIDE) assert.doesNotMatch(text(id, s), /undefined|NaN|\[object|week 12|12-week/i, id);
  assert.match(text('overview', s), /24 Melee fighters form 6 doubles teams of four.*8-week season.*Saturday and Sunday/);
  assert.match(text('fighter-league', s), /6 teams of four.*All 3 games are played.*8 weeks.*four times a week: 32 matches.*96 matches.*two conferences with two divisions in all.*Matches won Games won Games won minus/);
  assert.match(text('playoffs', s), /WEEKS 9 TO 11.*Five doubles teams.*best five teams of the season\. Seeds go by record alone.*Seeds 1 to 3 skip the first round\. In it, 4 plays 5.*part of the bracket/);
});

test('the guide of a season without teams', () => {
  const s = { ...season({ singles: true }), shape: { teams: 26, size: 1, stages: 1, items: 0, conferences: [[7, 6], [7, 6]] } } as unknown as Season;
  for (const { id } of GUIDE) assert.doesNotMatch(text(id, s), /undefined|NaN|\[object|doubles|both partners|blind swap|Team trade/i, id);
  assert.match(text('overview', s), /26 Melee fighters compete, each on their own/);
  assert.match(text('fighter-league', s), /There are no teams.*One against one.*Each fighter plays/);
  assert.match(text('stages-items', s), /nobody starts with one/);
  assert.doesNotMatch(text('scoring', s), /assist|partner/i);
});
