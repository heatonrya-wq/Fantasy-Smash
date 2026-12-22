import { fitRoster, mostPerWeek, shapeIssues, teamRange, turnIssues } from '../../api/src/domain/seasonRules';
import { fightersAtOnce } from '../../api/src/domain/teamSize';
import type { CopiedRules, SeasonShapes } from './types';

/**
 * What a chosen number of teams means: what can't work (the API's own rules), what may surprise, and which sizes and numbers of
 * teams can be picked. `copied` are the rules a copy brings along, as far as the API sent them.
 */
export function shapeNotes(shapes: SeasonShapes, gameId: string, teams: number, size: number, chosen: number, copied: Partial<CopiedRules> = {}) {
  const { stages, items, singles } = shapes.games[gameId]!, { matchDays, matchesPerWeek: perWeek, turns, rosters } = copied, notes: string[] = [];
  const room = { characters: chosen, stages, items, ...(matchDays && perWeek ? { days: matchDays.length, matchesPerWeek: perWeek } : {}) };
  const stops = shapeIssues({ ...room, size, teams: size === 1 ? chosen : teams, turns, singlesReady: size > 1 || singles }).map(i => i.text);
  const range = teamRange({ ...room, size: size > 1 ? size : 2 }), sizes = [2, 3, 4, 5, 6].filter(n => { const r = teamRange({ ...room, size: n }); return r.min <= r.max && (!turns || !turnIssues(n, turns).length); });
  const out = { stops, notes, teams: Array.from({ length: Math.max(0, range.max - range.min + 1) }, (_, i) => range.min + i), sizes };
  if (stops.length) return out;
  const entries = size === 1 ? chosen : teams, fighters = entries * size;
  if (size === 1) {
    if (stages < chosen) notes.push(`There are ${stages} stages for ${chosen} fighters, so some share a home stage.`);
    if (items < chosen) notes.push(`There are ${items} items for ${chosen} fighters, so nobody starts with one.`);
    else if (items < 2 * chosen) notes.push('There aren’t enough items for two each, so each fighter gets one.');
  } else {
    if (fighters < chosen) notes.push(`${chosen - fighters} of the ${chosen} chosen characters won’t play. The site picks which at random.`);
    if (Math.floor(stages / teams) < Math.min(size, 3)) notes.push(`There are ${stages} stages, so each team gets ${Math.floor(stages / teams)}.`);
    if (items < 2 * teams) notes.push('There aren’t enough items for two each, so each team gets one.');
    const many = fightersAtOnce(gameId), word = ['', '', 'two', 'three', 'four'];
    if (size > many) notes.push(`Each game is ${word[many]} against ${word[many]}, so teammates take turns. Everyone plays equally often.`);
    else if (size > 2) notes.push(`Each game is ${word[size]} against ${word[size]}: the whole team plays.`);
  }
  if (perWeek && perWeek > mostPerWeek(entries)) notes.push(`${entries} ${size === 1 ? 'fighters' : 'teams'} play ${mostPerWeek(entries)} matches a week each, not ${perWeek}.`);
  if (matchDays && perWeek && copied.slotTimesEt) {
    const more = Math.ceil(entries * Math.min(perWeek, mostPerWeek(entries)) / 2 / matchDays.length) - copied.slotTimesEt.length;
    if (more > 0) notes.push(`${more} match time${more === 1 ? ' is' : 's are'} added to each match day.`);
  }
  if (rosters?.some((r, i) => fitRoster(r, i + 2, fighters) < r)) notes.push(`Fantasy rosters get smaller, because there are ${fighters} fighters.`);
  return out;
}
