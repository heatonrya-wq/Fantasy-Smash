// Server-side client for the API. Signed-in visitors send their session token, so they also see their private leagues. Pages call this; the browser never talks to the API directly.
import type { TraitList } from './traits';
import type { OwnerKey, OwnerRecord, OwnerWeek } from './manager';
import { cache } from 'react';
import { createHmac } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { Look } from '../../api/src/domain/look';
import { openSeasons } from './season-choice';
import type { Announcement } from './types';
import { AUTH_ON, sessionToken } from './auth';
import type { AdminLeagueRow, AdminVote, BracketSlot, Draft, DraftNow, Editor, LeagueChange, FantasyTeam, Fighter, FighterCard, FighterRow, GuideView, RunView, League, LeagueListing, Live, RunnerView, Matchup, Me, ScheduledSet, Season, SeasonListing, SeasonRow, SeasonShapes, SetDetail, SiteChange, Stage, StageMine, Standing, Team, TeamSheet, TestView, Tools, UserRow, LeagueEditor } from './types';

/** Longer where the API sleeps when idle and needs time to wake. */
const TIMEOUT = Number(process.env.API_TIMEOUT_MS) || 10_000;
const BASE = (process.env.API_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');

export const API_ADDRESS = BASE;

// Must match webKey in apps/api/src/limits.ts. Both services already have Clerk's secret, so neither needs a new setting.
const WEB_KEY = process.env.CLERK_SECRET_KEY && createHmac('sha256', process.env.CLERK_SECRET_KEY).update('fantasy-smash web to api').digest('hex');
/** Tells the API which visitor a request is for, so one person's limit isn't shared by everyone on the site. */
async function visitor(): Promise<Record<string, string>> {
  if (!WEB_KEY) return {};
  const h = await headers(), address = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim();
  return address ? { 'x-web-key': WEB_KEY, 'x-visitor': address } : {};
}

async function call(path: string, init: RequestInit = {}) {
  const token = await sessionToken();
  return fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(TIMEOUT), ...init, cache: 'no-store', headers: { ...init.headers, ...await visitor(), ...(token ? { authorization: `Bearer ${token}` } : {}) } });
}

const get = cache(async (path: string): Promise<unknown> => {
  const r = await call(path);
  // The API answers 404 for an unknown ID, 400 for one that is not a UUID and 403 for a private league.
  if ([400, 403, 404].includes(r.status)) return null;
  if (!r.ok) throw new Error(`API ${r.status} for ${path}`);
  return r.json();
});
export const need = async <T>(path: string) => ((await get(path)) ?? notFound()) as T;
const id = encodeURIComponent;

export const getSeasons = async () => (await get('/v1/seasons')) as SeasonListing[];
/** Holds the season an admin chose to see instead of the current one. */
export const VIEW_COOKIE = 'view_season';
/** Holds the season a visitor picked when more than one is on, such as Melee and Smash Remix at once. */
export const PICK_COOKIE = 'season';
/** The season a visitor picked, else the first one of `openSeasons`, or the one an admin chose to see. Null when there is none. */
export const currentSeason = cache(async (): Promise<Season | null> => {
  const list = await getSeasons(), jar = await cookies();
  const chosen = jar.get(VIEW_COOKIE)?.value, picked = jar.get(PICK_COOKIE)?.value, open = openSeasons(list);
  const s = (chosen && (await viewer())?.isAdmin && list.find(x => x.id === chosen)) || open.find(x => x.id === picked) || open[0];
  return s ? need<Season>(`/v1/seasons/${s.id}`) : null;
});
/** Whether a season is a manager season, where owners choose and nobody votes. */
export const isManaged = cache(async (season: string): Promise<boolean> => {
  const now = await currentSeason();
  return !!(now?.id === season ? now : (await get(`/v1/seasons/${id(season)}`)) as Season | null)?.config.manager;
});
/** Without a season, Home says so. */
export const requireSeason = async () => (await currentSeason()) ?? redirect('/');

export const getStandings = (season: string) => need<Standing[]>(`/v1/seasons/${id(season)}/standings`);
export const getSchedule = (season: string) => need<ScheduledSet[]>(`/v1/seasons/${id(season)}/schedule`);
export const getPractice = (season: string) => need<ScheduledSet[]>(`/v1/seasons/${id(season)}/practice`);
export const getBracket = (season: string) => need<BracketSlot[]>(`/v1/seasons/${id(season)}/bracket`);
export const getFighters = (season: string) => need<FighterRow[]>(`/v1/seasons/${id(season)}/fighters`);
/** Null when the API is older than the website. */
export const getFighterCards = async (season: string) => (await get(`/v1/seasons/${id(season)}/fighter-cards`)) as FighterCard[] | null;
export const getTeamSheets = async (season: string) => (await get(`/v1/seasons/${id(season)}/team-sheets`)) as TeamSheet[] | null;
export const getTeam = (team: string) => need<Team>(`/v1/cpu-teams/${id(team)}`);
export const getFighter = (fighter: string) => need<Fighter>(`/v1/fighters/${id(fighter)}`);
/** A fighter's hover card in one query. Null from an older API without it. */
export const getFighterCard = async (fighter: string): Promise<FighterCard | null> => { const r = await call(`/v1/fighters/${id(fighter)}/card`); return r.ok ? r.json() : null; };
export const getSet = (set: string) => need<SetDetail>(`/v1/sets/${id(set)}`);
export const getLive = async () => {
  // An admin looking at a test season sees its stream, which they can step through.
  const test = (await cookies()).get(VIEW_COOKIE)?.value ? await currentSeason() : null;
  return need<Live>(test?.test_now ? `/v1/live?season=${id(test.id)}` : '/v1/live');
};
/** The match a runner is playing or about to start, for links to the live page. Null when there is none or the API can't say, so it never breaks a page. */
export const getOnNow = cache(async () => {
  const live = await getLive().catch(() => null);
  return live && live.state !== 'none' && live.onNow ? live : null;
});
/** Stays open for as long as someone is watching, so it has no time limit. */
export const openLiveStream = async (signal: AbortSignal) => fetch(`${BASE}/v1/live/stream`, { cache: 'no-store', signal, headers: await visitor() });
/** The video's ID for people in a league, or why there is none to show. */
export async function getVideo(): Promise<{ id: string | null } | { why: 'sign-in' | 'join' }> {
  const r = await call('/v1/live/video');
  if (r.ok) return r.json();
  if (r.status === 401) return { why: 'sign-in' };
  if (r.status === 403) return { why: (await r.json()).error === 'not_in_a_league' ? 'join' : 'sign-in' };
  throw new Error(`API ${r.status} for /v1/live/video`);
}
export const getItems = (game: string) => need<Array<{ id: string; name: string }>>(`/v1/games/${id(game)}/items`);
export const getStages = (game: string) => need<Array<{ id: string; slug: string; name: string }>>(`/v1/games/${id(game)}/stages`);
/** Nothing for a visitor. */
export const getStageMine = async (stage: string, season: string) => (await viewer() ? need<StageMine>(`/v1/seasons/${id(season)}/stages/${id(stage)}/mine`) : null);
export const getStage = (stage: string, season: string) => need<Stage>(`/v1/seasons/${id(season)}/stages/${id(stage)}`);

export const getLeagues = (season: string) => need<LeagueListing[]>(`/v1/leagues?season=${id(season)}`);
export const getLeague = (league: string) => need<League>(`/v1/leagues/${id(league)}`);
export const getMatchups = (league: string, week: number) => need<Matchup[]>(`/v1/leagues/${id(league)}/matchups?week=${week}`);
/** Null until the draft has started. */
export const getDraft = (league: string) => get(`/v1/leagues/${id(league)}/draft`) as Promise<Draft | null>;
/** Everything on the draft page that changes, in one request. An API older than the website sends only the draft. */
export async function getDraftNow(league: string): Promise<DraftNow | null> {
  const d = (await get(`/v1/leagues/${id(league)}/draft?talk=1`)) as (Draft & Partial<DraftNow>) | null;
  return d && { ...d, messages: d.messages ?? [], queue: d.queue ?? null, claudeReads: d.claudeReads ?? false };
}
export const getFantasyTeam = (team: string) => need<FantasyTeam>(`/v1/fantasy-teams/${id(team)}`);

/** For admins only. */
export const getEditor = (season: string) => need<Editor>(`/admin/seasons/${id(season)}/editor`);
export const getChanges = (season: string) => need<LeagueChange[]>(`/admin/seasons/${id(season)}/changes`);

export const getTools = (season: string) => need<Tools>(`/admin/seasons/${id(season)}/tools`);
/** Every season with what goes with it. Without the counts while the API is still on an older version. */
export const getSeasonRows = async () => ((await get('/admin/seasons').catch(() => null)) ?? await getSeasons()) as SeasonRow[];
/** Null while the API is still on an older version, which happens for a few minutes after an update. The rest of the page must still show. */
export const getShapes = async () => (await get('/admin/seasons/shapes').catch(() => null)) as SeasonShapes | null;
export const getTest = (season: string) => need<TestView>(`/admin/seasons/${id(season)}/test`);
export const getRun = async (season: string) => (await need<{ run: RunView | null }>(`/admin/seasons/${id(season)}/run`)).run;
export const getCanRun = async () => (await need<{ canRun: boolean }>('/admin/test-runs')).canRun;
export const getGuide = (season: string) => need<GuideView>(`/admin/seasons/${id(season)}/test/guide`);
export const getAdminLeagues = (season: string) => need<AdminLeagueRow[]>(`/admin/seasons/${id(season)}/leagues`);
export const getVotes = (season: string) => need<{ now: string; windows: AdminVote[] }>(`/admin/seasons/${id(season)}/votes`);
export const getLeagueEditor = (league: string, week?: number) => need<LeagueEditor>(`/admin/leagues/${id(league)}${week ? `?week=${week}` : ''}`);
export const findUsers = (q: string, page = 1) => need<{ users: UserRow[]; more?: boolean; changes: SiteChange[] }>(`/admin/users?q=${id(q)}&page=${page}`);

/** The site's name, logo, colors, menu and home page. Empty when nothing is set, or while the API can't answer. Asked without the session: the app's description is read outside of it. */
export const getLook = cache(async (): Promise<Look> => {
  try {
    const r = await fetch(`${BASE}/v1/look`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT), headers: await visitor() });
    return r.ok ? await r.json() as Look : {};
  } catch { return {}; }
});
export const getAnnouncement = async () => ((await get('/v1/announcement')) as { announcement: Partial<Announcement> & { text: string } | null } | null)?.announcement ?? null;
/** For admins: the saved announcement, also before it shows. While the API is older than the site, the one showing now. */
export const getSavedAnnouncement = async () => ((await get('/admin/announcement').catch(() => null)) ?? await getAnnouncement()) as Partial<Announcement> | null;
export const getRunner = () => need<RunnerView>('/admin/runners/connection');

/** The signed-in user, or why there isn't one. */
export const getMe = cache(async (): Promise<Me | 'signed-out' | 'unverified' | 'suspended'> => {
  if (!(await sessionToken())) return 'signed-out';
  const r = await call('/v1/me');
  if (r.ok) return r.json();
  if (r.status === 401) return 'signed-out';
  const { error } = await r.json();
  if (error === 'email_not_verified') return 'unverified';
  if (error === 'account_suspended') return 'suspended';
  throw new Error(`API ${r.status} for /v1/me`);
});

/** The signed-in user on pages that also work without one. */
export const viewer = cache(async (): Promise<Me | null> => {
  const me = AUTH_ON ? await getMe() : null;
  return typeof me === 'object' ? me : null;
});
/** An address of the owner calls of a manager season. `stepIn` is an admin in that owner's place. */
export const ownerPath = (as: { owner: string; stepIn: boolean }, path: string) => `/v1/manager/${path}?owner=${id(as.owner)}${as.stepIn ? '&stepIn=1' : ''}`;
export const getOwnerWeek = (as: { owner: string; stepIn: boolean }, week?: number) => need<OwnerWeek>(ownerPath(as, 'week') + (week ? `&week=${week}` : ''));
/** The week with the owner's next open matches. The API's own choice is the next week that can still be planned, and the week before it can have matches to choose for. */
export async function getMatchWeek(as: { owner: string; stepIn: boolean }) {
  const next = await getOwnerWeek(as), now = next.season.week > 1 ? await getOwnerWeek(as, next.season.week - 1) : null;
  return now?.matches.some(m => !m.locked) ? now : next;
}
/** The signed-in person's place among a manager season's owners. */
export const myOwner = async (season: string) => (await viewer().catch(() => null))?.teams.find(t => t.manager && t.season_id === season) ?? null;
/** The same, when this CPU team is one of theirs. */
export async function ownerOf(season: string, team: string) {
  const mine = await myOwner(season);
  return mine && (await getOwners(season)).find(o => o.id === mine.id)?.teams.includes(team) ? mine : null;
}
/** Where an owner plans the week. */
export const managePath = (league: string) => `/leagues/${id(league)}/manage`;
export const getTraits = (as: { owner: string; stepIn: boolean }) => need<TraitList>(ownerPath(as, 'traits'));
export const getOwnerKeys = (as: { owner: string; stepIn: boolean }) => need<OwnerKey[]>(ownerPath(as, 'keys'));
export const getOwners = (season: string) => need<OwnerRecord[]>(`/v1/seasons/${id(season)}/owners`);
export const getDraftQueue = async (team: string) => ((await get(`/v1/fantasy-teams/${id(team)}/draft-queue`)) as { fighterIds: string[] } | null)?.fighterIds ?? [];

export interface ItemBoard {
  shares: number;
  closes: string | null;
  items: { id: string; name: string; kind?: 'item' | 'pokemon' | 'assist'; owner: string | null; team: string | null }[];
  questions: { id: string; prompt: string; choice: string | null; options: { id: string; label: string }[] }[];
  history: { week: string; prompt: string; outcome: string }[];
}
export const getItemBoard = (team: string) => need<ItemBoard>(`/v1/cpu-teams/${id(team)}/item-votes`);

const REFUSED: Record<string, string> = {
  too_many_requests: 'That was a lot of requests. Wait a minute and try again.', too_large: 'That is too much to send at once.',
  trades_off: 'Fighter trades are disabled for this season.', no_open_weekly_window: 'Both teams need an open weekly ballot.',
  fighter_not_on_team: 'The roster changed. Choose fighters from the updated list.', bad_trade: 'Choose one fighter from each team.',
  window_closed: 'Voting has closed for this week.', already_proposed: 'This exchange is already on the ballot.',
  invalid_item_pair: 'Choose one of your items and one from another team or waivers.',
  different_kind: 'Items swap for items, Pokémon for Pokémon, and Assist Trophies for Assist Trophies.',
  not_a_shareholder: 'You have no voting shares for this team this week.',
  bad_handle: 'Handles use 3 to 20 letters, numbers or underscores.', handle_taken: 'That handle is taken.',
  bad_display_name: 'Display names use 1 to 40 characters.', sign_in_required: 'Sign in first.', session_expired: 'Your session has ended. Sign in again.',
  email_not_verified: 'Verify your email address first.', account_suspended: 'This account is suspended.',
  bad_name: 'League names use 1 to 40 characters.', bad_team_name: 'Team names use 1 to 40 characters.', bad_league_size: 'Leagues have 2 to 12 teams.',
  bad_draft_time: 'The draft must be set for before the season starts.', draft_in_past: 'That draft time has passed.', season_started: 'This season has started, so new leagues are closed.',
  league_closed: 'This league has already started drafting.', league_full: 'This league is full.', already_asked: 'You already asked. An admin hasn’t answered yet.', not_let_in: 'An admin didn’t let you into this league.', invite_required: 'That invite code isn’t right.',
  not_found: 'That invite code isn’t right.', conflict: 'You already have a team in this league.', too_many_teams: 'More teams than that have already joined.',
  commissioner_only: 'Only the commissioner can do that.', draft_started: 'The draft has started, so this can’t change.', already_started: 'The draft has already started.',
  need_two_teams: 'The draft needs at least two teams.', not_your_pick: 'It isn’t your pick.', pick_time_expired: 'Time ran out, so this pick is being made for you.',
  fighter_unavailable: 'That fighter has just been taken.', draft_not_live: 'The draft isn’t running.', fighter_locked: 'A fighter you moved has already played this week.',
  wrong_starter_count: 'Choose the right number of starters.', not_on_roster: 'Your roster has changed. Check your lineup and save again.',
};

/** Makes a change as the signed-in user. `error` is a message to show when it was refused. */
export async function send<T = unknown>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, change?: unknown, timeout = TIMEOUT): Promise<{ data?: T; error?: string; code?: string; said?: string }> {
  try {
    const r = await call(path, { method, signal: AbortSignal.timeout(timeout), ...(change === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) }) });
    const data = await r.json().catch(() => ({}));
    if (r.ok) return { data };
    const said = data.said ? `${data.message}.` : undefined; // the rule it breaks, with the numbers
    return { error: said ?? REFUSED[data.error ?? ''] ?? 'That didn’t work. Try again.', code: data.problems?.[0]?.code ?? data.error, ...(said ? { said } : {}) };
  } catch {
    return { error: 'The league server didn’t answer. Try again.' };
  }
}

/** Stores a picture an admin chose. */
export async function sendPicture(bytes: ArrayBuffer): Promise<{ data?: { url: string }; error?: string; code?: string }> {
  try {
    const r = await call('/admin/pictures', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes });
    const data = await r.json().catch(() => ({}));
    return r.ok ? { data } : { error: REFUSED[data.error ?? ''] ?? 'That didn’t upload. Try again.', code: data.error };
  } catch {
    return { error: 'The league server didn’t answer. Try again.' };
  }
}
/** A stored picture, asked for on behalf of the visitor so their limit applies. */
export const getPicture = async (picture: string) => fetch(`${BASE}/v1/pictures/${id(picture)}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT), headers: await visitor() });

export const isMock = (s: SetDetail) => s.games.some(g => g.lines.some(l => l.source === 'mock'));

/** The API has no season-wide source flag, so the latest finished set decides the header label. */
export const seasonIsMock = cache(async (season: string) => {
  const last = (await getSchedule(season)).findLast(s => s.status === 'complete');
  return last ? isMock(await getSet(last.id)) : false;
});

export const pendingVotes = cache(async () => {
  try {
    return await viewer() ? (await need<{ pending: number }>('/v1/me/votes/count')).pending : 0;
  } catch {
    return 0; // Navigation must still work during API outages.
  }
});
