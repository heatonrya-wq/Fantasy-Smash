// The Fighters list and a fighter's game log: per-game numbers, dashes for fighters who haven't played, and headings that explain themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { FighterTable } from '../components/fighter-table';
import { GameLog } from '../components/game-log';
import { count, perGame, show } from '../lib/stats';
import type { FighterRow, LogEntry } from '../lib/types';

const row = (id: string, more: Partial<FighterRow>): FighterRow & { team: null } => ({
  id, level: 5, name: id, slug: 'fox', picture_url: null, cpu_team_id: null, season_points: 0, team: null, conference: 'East', division: 'North', ...more,
});

test('per-game numbers divide by games played, and nothing played is a dash, not zero', () => {
  const t = { games: 4, games_won: 3, kos: 6, damage_dealt: 402, season_points: 30 };
  assert.equal(show('kos', perGame(t, 'kos')), '1.50');
  assert.equal(show('damage_dealt', perGame(t, 'damage_dealt')), '101%');
  assert.equal(show('win_rate', perGame(t, 'win_rate')), '75%');
  assert.equal(show('points', perGame(t, 'points')), '7.5');
  assert.equal(show('kos', perGame({ games: 0, kos: null }, 'kos')), '–');
  assert.equal(show('kos', perGame({}, 'kos')), '–', 'an older API sends no totals');
  assert.equal(count(1, 'self-destruct'), '1 self-destruct');
  assert.equal(count(2, 'match', 'matches'), '2 matches');
});

test('the Fighters list shows conference, division and per-game stats, with explained headings and no projection', () => {
  const html = renderToStaticMarkup(<FighterTable alone rows={[
    row('Fox', { games: 4, sets: 2, games_won: 3, kos: 6, ko_assists: 1, sds: 0, team_kills: 0, stocks_lost: 5, stocks_left: 3, damage_dealt: 400, damage_taken: 300, spike_kos: 0, item_kos: 1, season_points: 30 }),
    row('Falco', { games: 0, kos: null, season_points: 0, conference: 'West', division: 'South' }),
  ]} />);
  assert.match(html, /East/); assert.match(html, /South/);
  assert.match(html, /<td class="n">7\.5<\/td>/, 'points per game');
  assert.match(html, /<td class="n">–<\/td>/, 'a fighter who has not played shows a dash');
  assert.match(html, /class="tip-host th-tip"/, 'short headings carry a tooltip');
  assert.match(html, /All of East/, 'filter by conference');
  assert.doesNotMatch(html, /Proj/);
});

test('a fighter’s game log averages each match per game and opens into games', () => {
  const e: LogEntry = { set_id: 's1', week: 1, points: 12.4, avg_game_points: 10.4, set_win_bonus: 2, games: [
    { game: 1, kos: 3, sds: 0, team_kills: 0, stocks_lost: 1, damage: 300, win: true, stage: 'Battlefield', points: 12, ko_assists: 1, spike_kos: 0, item_kos: 0, stocks_left: 3, damage_taken: 150 },
    { game: 2, kos: 2, sds: 1, team_kills: 0, stocks_lost: 4, damage: 200, win: false, stage: 'Dream Land', points: 8.8 },
  ] };
  const html = renderToStaticMarkup(<GameLog alone={false} rows={[{ entry: e, week: '1', match: 'AAA at BBB' }]} />);
  assert.match(html, /<td class="n">2\.5<\/td>/, 'KOs per game in the match');
  assert.match(html, /250%/, 'damage per game');
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /Open all games/);
  assert.match(html, /<td>L 1–1<\/td>/, 'a split match is not a win');
});
