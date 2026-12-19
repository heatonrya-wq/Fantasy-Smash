// Server-side client for the public read API. Pages call this; the browser never talks to the API directly.
import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { BracketSlot, Draft, FantasyTeam, Fighter, FighterRow, League, LeagueListing, Matchup, ScheduledSet, Season, SeasonListing, SetDetail, Standing, Team } from './types';

const BASE = (process.env.API_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');

const get = cache(async (path: string): Promise<unknown> => {
  const r = await fetch(`${BASE}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  // The API answers 404 for an unknown ID, 400 for one that is not a UUID and 403 for a private league.
  if ([400, 403, 404].includes(r.status)) return null;
  if (!r.ok) throw new Error(`API ${r.status} for ${path}`);
  return r.json();
});
const need = async <T>(path: string) => ((await get(path)) ?? notFound()) as T;
const id = encodeURIComponent;

/** The newest season that has been set up, or null when there is none. */
export const currentSeason = cache(async (): Promise<Season | null> => {
  const list = (await get('/v1/seasons')) as SeasonListing[];
  const s = list.find(x => x.phase !== 'setup');
  return s ? need<Season>(`/v1/seasons/${s.id}`) : null;
});
export const requireSeason = async () => (await currentSeason()) ?? notFound();

export const getStandings = (season: string) => need<Standing[]>(`/v1/seasons/${id(season)}/standings`);
export const getSchedule = (season: string) => need<ScheduledSet[]>(`/v1/seasons/${id(season)}/schedule`);
export const getBracket = (season: string) => need<BracketSlot[]>(`/v1/seasons/${id(season)}/bracket`);
export const getFighters = (season: string) => need<FighterRow[]>(`/v1/seasons/${id(season)}/fighters`);
export const getTeam = (team: string) => need<Team>(`/v1/cpu-teams/${id(team)}`);
export const getFighter = (fighter: string) => need<Fighter>(`/v1/fighters/${id(fighter)}`);
export const getSet = (set: string) => need<SetDetail>(`/v1/sets/${id(set)}`);
export const getItems = (game: string) => need<Array<{ id: string; name: string }>>(`/v1/games/${id(game)}/items`);

export const getLeagues = (season: string) => need<LeagueListing[]>(`/v1/leagues?season=${id(season)}`);
export const getLeague = (league: string) => need<League>(`/v1/leagues/${id(league)}`);
export const getMatchups = (league: string, week: number) => need<Matchup[]>(`/v1/leagues/${id(league)}/matchups?week=${week}`);
/** Null until the draft has started. */
export const getDraft = (league: string) => get(`/v1/leagues/${id(league)}/draft`) as Promise<Draft | null>;
export const getFantasyTeam = (team: string) => need<FantasyTeam>(`/v1/fantasy-teams/${id(team)}`);

export const isMock = (s: SetDetail) => s.games.some(g => g.lines.some(l => l.source === 'mock'));

/** The API has no season-wide source flag, so the latest finished set decides the header label. */
export const seasonIsMock = cache(async (season: string) => {
  const last = (await getSchedule(season)).findLast(s => s.status === 'complete');
  return last ? isMock(await getSet(last.id)) : false;
});
