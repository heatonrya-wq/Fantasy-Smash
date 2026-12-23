import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Live } from '../lib/types';

// Node cannot import the components' style sheets.
register('data:text/javascript,' + encodeURIComponent("export const load = (url, context, next) => url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context);"));

const team = (name: string, shortName: string, color: string, fighters: string[]) => ({
  id: shortName, name, shortName, color, games: 1, items: ['Bob-omb', 'Beam Sword'],
  fighters: fighters.map((f, i) => ({ id: f, name: f, level: 7 + i, points: null })),
});
const live = (gameId: string) => ({
  state: 'playing', video: null, onNow: true, winner: null, show: null,
  home: team('Cyclone Club', 'Cyclone', '#ff5a67', ['Pokémon Trainer Charizard', 'Captain Falcon', 'Mario']),
  away: team('Ghost Lights', 'Ghost', '#5aa2ff', ['Pyra', 'Mythra', 'King K. Rool']),
  set: { id: 's', gameId, kind: 'regular', week: 3, round: null, bestOf: 3, scheduledAt: '2026-12-21T20:00:00Z' },
  game: { number: 3, stage: 'Smashville', startedAt: '2026-12-21T20:10:00Z' },
  games: [{ number: 1, stage: 'Battlefield', winner: 'home' }, { number: 2, stage: 'Final Destination', winner: 'away' }],
  stats: { game: 3, fighters: ['Pokémon Trainer Charizard', 'Captain Falcon', 'Mario', 'Pyra', 'Mythra', 'King K. Rool'].map((id, i) => ({ id, points: 12.5 + i, stocks: 3 - i % 2, percent: 48 + i * 31 })), knockouts: [] },
}) as unknown as Live;

test('a 16:9 game takes the wide layout, and a 4:3 game keeps its own', async () => {
  const { Scoreboard } = await import('../components/scoreboard'), { PopUps } = await import('../components/pop-ups');
  const wide = renderToStaticMarkup(<Scoreboard first={live('ultimate')} tv />), usual = renderToStaticMarkup(<Scoreboard first={live('melee')} tv />);
  assert.match(wide, /data-wide/);
  assert.equal(wide.match(/live-fighter/g)?.length, 6, 'all six of three against three');
  assert.doesNotMatch(usual, /data-wide/);
  assert.match(renderToStaticMarkup(<PopUps first={live('ultimate')} keyed />), /class="pops keyed wide"/);
  assert.match(renderToStaticMarkup(<PopUps first={live('melee')} keyed />), /class="pops keyed"/);
  if (process.env.WIDE_HTML) writeFileSync(process.env.WIDE_HTML, wide);
});
