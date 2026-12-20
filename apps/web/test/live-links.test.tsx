import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { LiveBanner } from '../components/live-banner';

const team = (name: string, games: number) => ({ id: name, name, shortName: name, color: '#f00', games, items: [], fighters: [] });
const match = (changes: object = {}) => ({ onNow: true, state: 'playing', winner: null, home: team('Foxes', 0), away: team('Bears', 1), stats: null, video: null,
  set: { id: 's', kind: 'regular', week: 1, round: null, bestOf: 3, scheduledAt: '' }, game: { number: 2, stage: null, startedAt: null }, games: [], ...changes }) as any;
const html = (changes?: object) => renderToStaticMarkup(<LiveBanner live={match(changes)} />);

test('the banner names the teams and score and opens the live page', () => {
  const shown = html();
  assert.match(shown, /href="\/live"/);
  assert.match(shown, /Live now.*Bears.*1–0.*Foxes/);
  assert.doesNotMatch(shown, /Practice/);
  assert.match(html({ set: { ...match().set, kind: 'exhibition' } }), /Practice match/);
});

test('the score is left out before the match starts and while the video is behind the game', () => {
  assert.match(html({ state: 'next' }), /Starting soon/);
  for (const changes of [{ state: 'next' }, { video: { delay: 15, since: 'x' } }]) assert.doesNotMatch(html(changes), /1–0/);
});
