import { fightersAtOnce } from '../../api/src/domain/teamSize';
import type { SeasonShapes } from './types';

/** What a chosen number of teams means: what's missing, and what teams get. */
export function shapeNotes(shapes: SeasonShapes, gameId: string, teams: number, size: number, chosen: number) {
  const { stages, items } = shapes.games[gameId]!, need = teams * size, { limits } = shapes, stops: string[] = [], notes: string[] = [];
  const inside = (n: number, [lo, hi]: [number, number]) => Number.isInteger(n) && n >= lo && n <= hi;
  if (size === 1) {
    const [least, most] = limits.singles ?? [limits.fighters, 96];
    if (!inside(chosen, [least, most])) stops.push(`A season without teams has ${least} to ${most} fighters. You have ${chosen}.`);
    if (stages < chosen) notes.push(`There are ${stages} stages for ${chosen} fighters, so some share a home stage.`);
    notes.push(items < chosen ? `There are ${items} items for ${chosen} fighters, so nobody starts with one. They wait on waivers.` : `Each fighter gets ${items < 2 * chosen ? 'one item' : 'two items'}.`);
    notes.push('Every game is one against one. There is no chemistry, and there are no trades or swaps between teams.', 'If a week has more matches than times, the site adds later times.');
    return { stops, notes };
  }
  if (!inside(teams, limits.teams)) stops.push(`A season has ${limits.teams[0]} to ${limits.teams[1]} teams.`);
  if (!inside(size, limits.size)) stops.push(`Teams have ${limits.size[0]} to ${limits.size[1]} fighters.`);
  if (stops.length) return { stops, notes };
  if (need > chosen) stops.push(`${teams} teams of ${size} need ${need} characters. You have ${chosen}, so choose ${need - chosen} more or make fewer or smaller teams.`);
  else if (need < chosen) notes.push(`${chosen - need} of the ${chosen} chosen characters won’t play. The site picks which at random.`);
  if (need < limits.fighters) stops.push(`A season needs at least ${limits.fighters} fighters, so leagues can draft.`);
  if (stages < teams) stops.push(`This game has ${stages} stages, and every team needs its own.`);
  else if (Math.floor(stages / teams) < Math.min(size, 3)) notes.push(`There are ${stages} stages, so each team gets ${Math.floor(stages / teams)}.`);
  if (items < teams) stops.push(`This game has ${items} items, and every team needs one.`);
  else if (items < 2 * teams) notes.push('There aren’t enough items for two each, so each team gets one.');
  notes.push('If a week has more matches than times, the site adds later times.');
  const many = fightersAtOnce(gameId), word = ['', 'One', 'Two', 'Three', 'Four'];
  if (size > many) notes.push(`Teams of ${size}: each game is ${many} against ${many}, so ${size - many === 1 ? 'one sits' : `${word[size - many]!.toLowerCase()} sit`} out each game. They take turns, and everyone plays equally often.`);
  else if (size > 2) notes.push(`Each game is ${size} against ${size}. Everyone plays, and nobody takes turns.`);
  return { stops, notes };
}
