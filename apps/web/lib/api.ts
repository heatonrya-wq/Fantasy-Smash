// Server-side client for the API. Signed-in visitors send their session token, so they also see their private leagues. Pages call this; the browser never talks to the API directly.
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { sessionToken } from './auth';
import type { BracketSlot, Draft, FantasyTeam, Fighter, FighterRow, League, LeagueListing, Matchup, Me, ScheduledSet, Season, SeasonListing, SetDetail, Standing, Team } from './types';

/** Longer where the API sleeps when idle and needs time to wake. */
const TIMEOUT = Number(process.env.API_TIMEOUT_MS) || 10_000;
const BASE = (process.env.API_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');

async function call(path: string, init: RequestInit = {}) {
  const token = await sessionToken();
  return fetch(`${BASE}${path}`, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT), headers: { ...init.headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
}

const get = cache(async (path: string): Promise<unknown> => {
  const r = await call(path);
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

/** The signed-in user, or why there isn't one. */
export const getMe = cache(async (): Promise<Me | 'signed-out' | 'unverified' | 'suspended'> => {
  const r = await call('/v1/me');
  if (r.ok) return r.json();
  if (r.status === 401) return 'signed-out';
  const { error } = await r.json();
  if (error === 'email_not_verified') return 'unverified';
  if (error === 'account_suspended') return 'suspended';
  throw new Error(`API ${r.status} for /v1/me`);
});

/** Returns a message to show when the change was refused. */
export async function saveProfile(change: Record<string, string>): Promise<string | null> {
  const r = await call('/v1/me', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) });
  if (r.ok) return null;
  const messages: Record<string, string> = {
    bad_handle: 'Handles use 3 to 20 letters, numbers or underscores.', handle_taken: 'That handle is taken.',
    bad_display_name: 'Display names use 1 to 40 characters.', session_expired: 'Your session has ended. Sign in again.',
  };
  return messages[((await r.json().catch(() => ({}))) as { error?: string }).error ?? ''] ?? 'Your profile couldn’t be saved. Try again.';
}

export const isMock = (s: SetDetail) => s.games.some(g => g.lines.some(l => l.source === 'mock'));

/** The API has no season-wide source flag, so the latest finished set decides the header label. */
export const seasonIsMock = cache(async (season: string) => {
  const last = (await getSchedule(season)).findLast(s => s.status === 'complete');
  return last ? isMock(await getSet(last.id)) : false;
});
