import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeNotes } from '../lib/season-shape';
import type { SeasonShapes } from '../lib/types';

const shapes: SeasonShapes = { limits: { teams: [4, 48], size: [2, 6], fighters: 12 }, games: { melee: { characters: [], stages: 29, items: 20 } }, sources: {} };
const notes = (teams: number, size: number, chosen = 26) => shapeNotes(shapes, 'melee', teams, size, chosen);

test('the new season form says what is missing and what teams get', () => {
  assert.deepEqual(notes(13, 2).stops, []);
  assert.match(notes(14, 2).stops[0]!, /need 28 characters. You have 26, so choose 2 more/);
  assert.match(notes(8, 3).notes[0]!, /2 of the 26 chosen characters won’t play/);
  assert.match(notes(13, 2).notes.join(' '), /each team gets one/); // 20 items for 13 teams
  assert.match(notes(12, 3, 40).notes.join(' '), /29 stages, so each team gets 2/);
  assert.match(notes(30, 2, 96).stops.join(' '), /29 stages.*20 items/);
  assert.match(notes(4, 2).stops[0]!, /at least 12 fighters/);
  for (const [teams, size] of [[3, 4], [49, 2], [6, 0], [6, 7], [NaN, 2], [6.5, 2]] as const) assert.equal(notes(teams, size).stops.length, 1, `${teams} of ${size}`);
});

test('a season without teams', () => {
  assert.deepEqual(notes(26, 1).stops, []);
  assert.match(notes(26, 1).notes.join(' '), /20 items for 26 fighters, so nobody starts with one.*one against one/);
  assert.match(notes(40, 1, 40).notes[0]!, /29 stages for 40 fighters, so some share/);
  assert.match(notes(11, 1, 11).stops[0]!, /12 to 96 fighters. You have 11/);
});
