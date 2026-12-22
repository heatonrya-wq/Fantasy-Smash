import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeNotes } from '../lib/season-shape';
import type { CopiedRules, SeasonShapes } from '../lib/types';

const shapes: SeasonShapes = { limits: { teams: [4, 48], size: [2, 6], fighters: 12 }, games: { melee: { characters: [], stages: 29, items: 20, singles: true } }, sources: {} };
const copied: CopiedRules = { matchDays: [2, 3, 4, 5, 6], slotTimesEt: ['19:00', '19:30', '20:00'], matchesPerWeek: 2, turns: { atOnce: 2, bestOf: 3, who: 'turns', playAll: true }, rosters: [12, 8, 6, 4, 4, 3, 3, 2, 2, 2, 2] };
const notes = (teams: number, size: number, chosen = 26, more?: Partial<CopiedRules>) => shapeNotes(shapes, 'melee', teams, size, chosen, more);

test('the new season form says what is wrong with the numbers, and what teams get', () => {
  assert.deepEqual(notes(13, 2).stops, []);
  assert.deepEqual(notes(14, 2, 21).stops, ['Only 21 characters: 10 teams of 2 at most']);
  assert.match(notes(8, 3).notes[0]!, /2 of the 26 chosen characters won’t play/);
  assert.match(notes(13, 2).notes.join(' '), /each team gets one/); // 20 items for 13 teams
  assert.match(notes(12, 3, 40).notes.join(' '), /29 stages, so each team gets 2/);
  assert.deepEqual(notes(30, 2, 96).stops, ['Only 20 items: 20 teams at most']);
  assert.deepEqual(notes(4, 2).stops, ['Leagues need 12 fighters: 6 teams of 2 at least']);
  for (const [teams, size] of [[3, 4], [49, 2], [6, 0], [6, 7], [NaN, 2], [6.5, 2]] as const) assert.equal(notes(teams, size).stops.length, 1, `${teams} of ${size}`);
});

test('only numbers that work can be picked, and they follow the other settings', () => {
  const range = (size: number, chosen: number, more?: Partial<CopiedRules>) => { const { teams } = notes(8, size, chosen, more); return [teams[0], teams.at(-1)]; };
  assert.deepEqual(range(2, 21), [6, 10]);
  assert.deepEqual(range(3, 21), [4, 7]);
  assert.deepEqual(range(2, 96), [6, 20]);
  assert.deepEqual(range(2, 96, { ...copied, matchDays: [6], matchesPerWeek: 4 }), [6, 10]);
  assert.deepEqual(notes(6, 2, 21).sizes, [2, 3, 4, 5]);
  assert.deepEqual(notes(6, 2, 26, { ...copied, turns: { ...copied.turns, bestOf: 1 } }).sizes, [2]);
  assert.deepEqual(notes(6, 2, 9).teams, []);
  for (const chosen of [12, 21, 26, 96]) for (const size of notes(6, 2, chosen, copied).sizes) for (const teams of notes(6, size, chosen, copied).teams) assert.deepEqual(notes(teams, size, chosen, copied).stops, [], `${teams} of ${size} from ${chosen}`);
});

test('what a copy brings along that the new shape changes', () => {
  const text = (...a: Parameters<typeof notes>) => notes(...a).notes.join(' ');
  assert.doesNotMatch(text(13, 2, 26, copied), /added|smaller|a week each/);
  assert.match(text(20, 2, 40, copied), /1 match time is added to each match day/);
  assert.match(text(4, 6, 26, { ...copied, matchesPerWeek: 6 }), /4 teams play 2 matches a week each, not 6/);
  assert.match(text(6, 2, 26, copied), /Fantasy rosters get smaller, because there are 12 fighters/);
});

test('a season without teams', () => {
  assert.deepEqual(notes(26, 1).stops, []);
  assert.match(notes(26, 1).notes.join(' '), /20 items for 26 fighters, so nobody starts with one/);
  assert.match(notes(40, 1, 40).notes[0]!, /29 stages for 40 fighters, so some share/);
  assert.deepEqual(notes(11, 1, 11).stops, ['Leagues need 12 fighters']);
});
