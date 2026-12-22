// The admin's list of seasons and the step that deletes one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { SeasonList } from '../components/season-list';
import type { SeasonRow } from '../lib/types';

const row = (id: string, name: string, more: Partial<SeasonRow> = {}): SeasonRow => ({ id, name, game_id: 'melee', number: 1, phase: 'regular', starts_on: '2026-11-18', test: false, teams: 13, matches: 84, votes: 168, leagues: 1, blocked: null, ...more });
const seasons = [row('a', 'Season 2'), row('b', 'Season 2', { game_id: 'brawl', test: true }), row('c', 'Season 3', { phase: 'setup' }), row('d', 'Season 1', { phase: 'complete', blocked: 'match_is_live' })];
const html = (open: string | null, list = seasons) => renderToStaticMarkup(<SeasonList seasons={list} shown="a" open={open} />);

test('every season is listed with what tells it apart, and nothing can be deleted before a click', () => {
  const list = html(null);
  assert.equal(list.match(/<li>/g)?.length, 4);
  for (const words of ['Melee · started Nov 18, 2026 · Regular season', 'Brawl · started', 'On your site now', '>Test<', '>Hidden<', '>Ended<']) assert.ok(list.includes(words), words);
  assert.doesNotMatch(list, /<form/);
});

test('the delete step says which season, what goes with it, and why it can’t go', () => {
  const step = html('b');
  assert.equal(step.match(/<form/g)?.length, 1);
  for (const words of ['Test season', 'Another season has the same name.', '13 teams, 84 matches, 168 votes and 1 fantasy league.', 'can’t be undone', 'class="copy-name">Season 2<', 'Copy name']) assert.ok(step.includes(words), words);
  assert.match(step, /<button disabled="">Delete this season/);
  const stuck = html('d');
  assert.match(stuck, /One of its matches is being played/);
  assert.doesNotMatch(stuck, /<input|Another season/);
  const { teams, matches, votes, leagues, blocked, ...old } = seasons[0]!; // an API from before the counts
  assert.match(html('a', [old]), /Its teams, matches, votes and fantasy leagues go with it/);
  assert.match(html(null, []), /There are no seasons/);
});
