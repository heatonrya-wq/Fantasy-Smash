import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DraftRoom, openNext, type DraftFighter } from '../components/draft-room';
import { draftFacts } from '../lib/draft-facts';
import type { FighterCard, TeamSheet } from '../lib/types';

const f = (id: string, level: number, teamId: string | null, points: number | null = null): DraftFighter => ({ id, name: id, slug: id.toLowerCase(), level, teamId, points });
const room = (fighters: DraftFighter[], more = {}) => renderToStaticMarkup(<DraftRoom leagueId="l" teamId="me" seasonId="s" myTurn fighters={fighters} teams={{ t1: 'Riptide', t2: 'Sky Comets' }} taken={{ Marth: { id: 'me', name: 'Mine' }, Fox: { id: 'x', name: 'Rivals' } }} queue={[]} {...more} />);

test('the draft list shows partners, marks your own, and leaves out drafted fighters', () => {
  const html = room([f('Marth', 7, 't1'), f('Falco', 5, 't1'), f('Fox', 9, 't2'), f('Samus', 6, 't2')]);
  assert.match(html, /Riptide.*with .*Marth L7 \(yours\)/);
  assert.match(html, /Sky Comets.*with .*Fox L9/);
  assert.ok(!html.includes('Draft Marth') && !html.includes('Draft Fox') && html.includes('Draft Falco'));
  assert.ok(!/Pts\/G|Last/.test(html), 'no points column before anyone has played');
  assert.match(room([f('Marth', 7, 't1', 8.25), f('Falco', 5, 't1')]), /Pts\/G/);
});

test('the open fighter moves on when it is drafted, and stays when it was picked to be read', () => {
  const list = [{ id: 'A' }, { id: 'B' }, { id: 'C' }], me = { id: 'me', name: 'Mine' }, left = (gone: string[]) => list.filter(x => !gone.includes(x.id)), taken = (gone: string[]) => Object.fromEntries(gone.map(x => [x, me]));
  const next = (id: string, was: boolean, gone: string[], shown = left(gone)) => openNext({ id, gone: was }, taken(gone), shown, list);
  assert.equal(next('A', false, ['A']), 'B');
  assert.equal(next('A', false, ['A', 'B']), 'C');
  assert.equal(next('C', false, ['A']), null, 'still available');
  assert.equal(next('A', true, ['A']), null, 'opened after it was drafted');
  assert.equal(next('A', false, ['A'], []), 'B', 'nothing in the list fits the search');
  assert.equal(next('A', false, ['A', 'B', 'C']), null);
});

test('a season without teams shows no partners or CPU teams', () => {
  const html = room([f('Marth', 7, 't1'), f('Samus', 6, 't2')]);
  assert.ok(!/with |CPU team|Partner|Riptide/.test(html));
});

test('facts name each home stage once, and work without the newer team sheets', () => {
  const card = (id: string): FighterCard => ({ id, name: id, character: id, slug: id, game: 'melee', level: 5, picture_url: null, team: { id: 't1', name: 'Riptide', short_name: 'RIP', color: null, conference: 'East', division: 'North' },
    partners: [], home_stages: [{ id: 'c', name: 'Corneria', fighter_id: 'Falco' }, { id: 'y', name: 'Yoshi’s Story', fighter_id: 'Falco' }, { id: 'y', name: 'Yoshi’s Story', fighter_id: 'Marth' }], items: [{ id: 'i', name: 'Bob-omb' }], summons: [], season_points: 40, games: 4, games_won: 2, kos: 6, stocks_left: 4, damage_dealt: 480 });
  const cards = [card('Marth'), card('Falco')], old = draftFacts(cards, []);
  assert.deepEqual(old.teams.t1!.stages, ['Corneria', 'Yoshi’s Story']);
  assert.deepEqual([old.teams.t1!.sheet, old.fighters.Marth!.plays, old.fighters.Marth!.stats], [null, null, [['Games won', '50%'], ['KOs', '1.50'], ['Stocks left', '1.00'], ['Damage', '120%']]]);
  const sheet: TeamSheet = { id: 't1', chemistry: null, sets: 24, homeSets: 12, next: [], fighters: [{ id: 'Marth', playsAt: 4, plays: 'out', last: { season: 'Season 1', games: 9, points: 7 } }] };
  const facts = draftFacts(cards, [sheet]);
  assert.deepEqual([facts.teams.t1!.sheet!.sets, facts.fighters.Marth!.playsAt, facts.fighters.Marth!.last!.points, facts.fighters.Falco!.last], [24, 4, 7, null]);
});
