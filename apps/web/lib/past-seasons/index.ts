// The seasons played by hand before this website. The JSON is made by tools/past-seasons/build.py from the old documents; docs/past-seasons.md says how to correct one.
import melee2012 from './melee-2012.json';
import smash64 from './smash-64.json';
import ultimate2020 from './ultimate-2020.json';
import meleeUltimate from './melee-ultimate-2023.json';
import { STORIES } from './stories';

type Side = 'away' | 'home';
export interface PastGame {
  away: string; home: string; won: Side; score: (number | null)[] | null; when?: string; stage?: string; levels?: string[]; round?: string; overtime?: boolean; neutral?: boolean;
  stats?: { kos: number; falls: number; damage: number; hit: number }[]; /** As written at the time. */ words?: string;
}
export interface PastPick { fighter: string; points: number; level?: number | string; /** With the bonus for being listed first, second or third. */ counted?: number }
export interface PastOwner { name: string; points: number; /** What the starters add up to, where the total was written down wrong. */ sum?: number; starters: PastPick[]; bench: PastPick[] }
export interface PastWeek {
  id: string; name: string; /** Its document is lost. */ missing?: boolean; games?: PastGame[]; owners?: PastOwner[]; free?: PastPick[];
  best?: string[]; worst?: string[]; bestWords?: string; worstWords?: string; extra?: { title: string; words: string };
}
export interface PastSeason {
  id: string; game: string; name: string; year: string; owners: string[]; champion: { fighter: string; note?: string } | null; planned?: number; /** Why it stopped. */ ended?: string;
  standings: { name: string; rows: { fighter: string; won: number; lost: number }[] }[]; weeks: PastWeek[];
}

/** Oldest first. */
export const PAST_SEASONS = [melee2012, smash64, ultimate2020, meleeUltimate] as unknown as PastSeason[];
export const pastSeason = (id: string) => PAST_SEASONS.find(s => s.id === id);

const SHORT: Record<string, string> = { 'dr-mario': 'Dr. Mario', 'mr-game-and-watch': 'Mr. Game & Watch', 'pac-man': 'Pac-Man', 'king-k-rool': 'King K. Rool', 'bowser-jr': 'Bowser Jr.', 'mii-swordfighter': 'Mii Swordfighter' };
export const pastName = (slug: string) => SHORT[slug] ?? slug.split('-').map(w => w[0]!.toUpperCase() + w.slice(1)).join(' ');

export const seasonHref = (s: { id: string }) => `/past-seasons/${s.id}`;
export const weekHref = (s: { id: string }, w: { id: string }) => `${seasonHref(s)}/${w.id}`;
/** Where a game stands on its week's page. Two fighters can meet twice in the playoffs, at each other's home. */
export const gameAnchor = (g: PastGame) => `${g.away}-${g.home}`;
export const played = (s: PastSeason) => s.weeks.filter(w => w.games && w.id !== 'playoffs').length;

export const lineOf = (s: PastSeason, fighter: string) => {
  for (const d of s.standings) for (const [i, r] of d.rows.entries()) if (r.fighter === fighter) return { ...r, division: d.name, place: i + 1 };
  return null;
};
/** Weeks each owner won, most first. */
export function weeklyWins(s: PastSeason) {
  const wins = new Map(s.owners.map(o => [o, 0]));
  let any = false;
  for (const { owners } of s.weeks) if (owners?.length) {
    any = true;
    const best = owners.reduce((a, b) => (b.points > a.points ? b : a));
    wins.set(best.name, wins.get(best.name)! + 1);
  }
  return any ? [...wins].sort((a, b) => b[1] - a[1]) : [];
}

export interface Story {
  season: string; week?: string; /** gameAnchor of the game it is about. */ game?: string; title: string; text: string; fighters: string[];
  /** Copied from the page it links to. */ quote?: string; /** Can stand on top of the page. */ top?: boolean;
}
export function storyParts(st: Story) {
  const season = pastSeason(st.season)!, week = season.weeks.find(w => w.id === st.week), game = week?.games?.find(g => gameAnchor(g) === st.game);
  return { season, week, game, href: week ? weekHref(season, week) + (st.game ? `#${st.game}` : '') : seasonHref(season),
    where: [season.name, season.year, week?.name].filter(Boolean).join(' · ') };
}
/** What the browser needs to show a story. */
export const storyView = (st: Story) => {
  const { season, game, href, where } = storyParts(st);
  return { ...st, href, where, play: season.game, names: st.fighters.map(pastName),
    score: game?.score && game.score.every(n => n !== null) ? { away: pastName(game.away), home: pastName(game.home), points: game.score as number[] } : null };
};
export type StoryView = ReturnType<typeof storyView>;
export const topStories = () => STORIES.filter(s => s.top).map(storyView);
export { STORIES };
