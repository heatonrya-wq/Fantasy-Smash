import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Inbox, type VotingWindow } from '../app/votes/inbox';
import { Songs } from '../components/songs';

const ballot = (count: number): VotingWindow => ({
  id: 'w', test_clock: false, server_now: '2026-12-22T15:00:00Z', season_name: 'Friends', team_name: 'Comets', cpu_team_id: 'a', shares: 2,
  cadence: 'weekly', set_id: null, closes_at: '2026-12-27T20:00:00Z',
  questions: [{ id: 'q', type: 'stage_music', prompt: 'Which song should play on Temple?', myOptionId: 's1',
    options: Array.from({ length: count }, (_, i) => ({ id: `s${i}`, label: `Song ${i}` })) }],
});
const page = (count: number) => renderToStaticMarkup(<Inbox windows={[ballot(count)]} history={[]} cast={async () => null} />);

test('a few songs are buttons, and the carried vote shows as saved', () => {
  const html = page(2);
  for (const expected of ['Stage song', 'Which song should play on Temple?', 'Song 0', 'Saved · Song 1', 'aria-pressed="true"', 'until you change it']) assert.ok(html.includes(expected), expected);
  assert.ok(!html.includes('aria-label="Which song'));
});

test('a long list is one menu with every song in it', () => {
  const html = page(101);
  assert.match(html, /<select aria-label="Which song should play on Temple\?"/);
  assert.equal(html.match(/<option value="s\d+"/g)?.length, 101);
  assert.match(html, /<option value="s1" selected=""/);
});

const songs = (n: number, used: Record<number, [number | null, number]> = {}, chance: number | null = null) =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Song ${i}`, chance: used[i]?.[0] ?? chance, played: used[i]?.[1] ?? 0 }));

test('a stage shows each song’s share and how often it played', () => {
  const html = renderToStaticMarkup(<Songs songs={songs(2, { 0: [0.25, 1], 1: [0.75, 4] })} />);
  assert.match(html, /Song 1.*75% · played 4 times.*Song 0.*25% · played 1 time</);
});

test('with no votes the game picks, and no odds are shown', () => {
  const html = renderToStaticMarkup(<Songs songs={songs(2)} />);
  assert.match(html, /no votes yet/);
  assert.ok(!html.includes('%'));
});

test('a long list folds the songs nobody voted for or heard', () => {
  const html = renderToStaticMarkup(<Songs songs={songs(40, { 7: [1, 2] }, 0)} />);
  assert.match(html, /Song 7.*100% · played 2 times.*<summary>39 more songs/);
});

test('one song is nothing to vote on', () => assert.equal(renderToStaticMarkup(<Songs songs={songs(1)} />), ''));

test('live totals of a long list show only the songs with votes', () => {
  const w = ballot(101);
  w.questions[0]!.options = w.questions[0]!.options.map((o, i) => ({ ...o, votes: i === 3 ? 2 : 0 }));
  const html = renderToStaticMarkup(<Inbox windows={[w]} history={[]} cast={async () => null} />);
  assert.equal(html.match(/class="vote-count"/g)?.length, 1);
});
