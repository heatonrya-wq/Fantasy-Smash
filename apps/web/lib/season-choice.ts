// Which seasons the menu at the top lists, and which one shows when nothing is picked.
import type { SeasonListing } from './types';

const rank = (s: SeasonListing) => (s.phase === 'complete' ? 3 : s.paused ? 2 : ['regular', 'playoffs'].includes(s.phase) ? 0 : 1);

/**
 * Every season open to everyone, the one to show first. Those being played come first, then those still to start, soonest first,
 * then paused ones. An ended season is only there while its game has no other, and then only the last one.
 */
export function openSeasons(list: SeasonListing[]): SeasonListing[] {
  const open = list.filter(s => s.phase !== 'setup' && !s.test), later = (a: SeasonListing, b: SeasonListing) => b.starts_on.localeCompare(a.starts_on);
  const ended = open.filter(s => s.phase === 'complete').sort(later);
  // Seasons that start on the same day keep the API's order, Melee first.
  return open.filter(s => s.phase !== 'complete' || (!open.some(o => o.game_id === s.game_id && o.phase !== 'complete') && ended.find(e => e.game_id === s.game_id) === s))
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? later(b, a) : later(a, b)));
}

/** The menu's lines. The API lists test seasons for admins only. A season an admin looks at while it is hidden is there too, so the menu never names another one. */
export function seasonMenu(list: SeasonListing[], current: string): Array<{ id: string; name: string }> {
  const open = openSeasons(list), tests = list.filter(s => s.test), shown = [...open, ...tests], now = list.find(s => s.id === current);
  return [...(now && !shown.includes(now) ? [now] : []), ...shown].map(s => ({ id: s.id, name: s.test ? `${s.name} (test)` : s.name }));
}
