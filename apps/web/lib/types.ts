// Shapes returned by the public read API (apps/api/src/app.ts and services/queries.ts). Only fields the pages use.
import type { ChemistryParams } from '../../api/src/domain/cpuLeague';
import type { Pay } from '../../api/src/domain/traitPoints';
import type { Matchup as TypeMatchup, TraitType } from '../../api/src/domain/traitTypes';

export type Phase = 'setup' | 'drafting' | 'regular' | 'playoffs' | 'complete';
export type SetStatus = 'scheduled' | 'voting' | 'locked' | 'live' | 'complete' | 'postponed' | 'void';

export interface SeasonListing { id: string; game_id: string; number: number; name: string; phase: Phase; starts_on: string; test?: boolean; /** Missing from an older API. */ paused?: boolean; mode?: 'fantasy' | 'manager' }
/** A season in the admin's list, with what goes with it when it is deleted. The counts and `blocked` are missing while the API is on an older version. */
export interface SeasonRow extends SeasonListing { singles?: boolean; teams?: number; matches?: number; votes?: number; leagues?: number; /** Why it can't be deleted now. */ blocked?: string | null }
export interface Season extends SeasonListing {
  regular_weeks: number; playoff_rounds: number; currentWeek: number; paused: boolean; test_now: string | null;
  config: { bestOfPlayoff: number; wildcardsPerConference: number; chemistry?: Partial<ChemistryParams>; votes?: { blindSwap?: boolean }; /** A manager season's owners, and teams for each. */ manager?: { owners: number; squads: number }; spirits?: { on?: boolean; xp?: number }; /** Every fighter competes alone, without teams. */ singles?: boolean; summons?: Partial<Record<SummonKind, { on: boolean; each: number | null }>> };
  /** How the season is made up. Conferences list how many teams each division has. */
  shape?: { teams: number; size: number; stages: number; items: number; conferences: number[][] } | null;
}
/** What a Poké Ball or an Assist Trophy brings out, for teams that have their own. */
export type SummonKind = 'pokemon' | 'assist';

export interface Standing {
  id: string; name: string; short_name: string; colors: { primary?: string }; division: string; conference: string;
  wins: number; losses: number; gamesWon: number; gamesLost: number; divisionRank: number; conferenceRank: number;
  clinch?: 'bye' | 'division' | 'wildcard' | 'playoff' | 'eliminated' | null;
}

/** How a week's headliner is billed. `primetime` is a time slot of its own. */
export interface Billing { title: string; holiday: boolean; automatic: boolean; primetime?: boolean }
export interface ScheduledSet {
  headliner?: Billing | null;
  id: string; week: number; kind: 'regular' | 'playoff' | 'exhibition'; playoff_round: number | null; scheduled_at: string; status: SetStatus; best_of: number;
  home_team_id: string; away_team_id: string; home_name: string; away_name: string;
  home_games_won: number; away_games_won: number; winner_team_id: string | null; playoff_rounds: number; overrides: MatchRules;
}
/** What one match does differently from the game rules. `stages` is by game number. */
export interface MatchRules { stocks?: number; timerMinutes?: number; teamAttack?: boolean; baseHandicap?: number; homeHandicap?: number; chemistry?: boolean; fighters?: Record<string, { level?: number; handicap?: number }>; itemFrequencyDefault?: string; bestOf?: number; itemIds?: string[]; stages?: Record<string, string>; summons?: Partial<Record<SummonKind, { home: string[]; away: string[] }>> }

export interface BracketSlot { round: number; slot: number; cpu_team_id: string | null; seed: number | null; set_id: string | null; team_name: string | null }

/** Totals over the games a fighter played in matches that scored them. Older APIs send none of these, and a fighter who hasn't played has null. */
export interface StatTotals {
  games?: number; sets?: number; games_won?: number; kos?: number | null; ko_assists?: number | null; sds?: number | null; team_kills?: number | null;
  stocks_lost?: number | null; stocks_left?: number | null; damage_dealt?: number | null; damage_taken?: number | null; spike_kos?: number | null; item_kos?: number | null; last_standing?: number;
}
export interface FighterRow extends StatTotals { id: string; level: number; name: string; slug: string; game?: string; picture_url: string | null; cpu_team_id: string | null; season_points: number; projection?: number | null; conference?: string | null; division?: string | null; sets_won?: number | null }

/** What the draft room adds per CPU team (apps/api/src/services/teamSheets.ts). */
export interface TeamSheet {
  id: string; chemistry: { state: Chemistry['state']; setsTogether: number } | null; sets: number; homeSets: number;
  fighters: Array<{ id: string; playsAt: number; plays: 'all' | 'turns' | 'out'; last: { season: string; games: number; points: number } | null }>;
  next: Array<{ id: string; week: number; home: boolean; opponentId: string; opponent: string }>;
}

export interface Chemistry { state: 'penalty' | 'neutral' | 'half' | 'full'; effectiveLevel: number; handicapMod: number }

export interface Team {
  id: string; season_id: string; name: string; short_name: string; colors: { primary?: string }; division: string; conference: string; week: number;
  fighters: Array<{ id: string; level: number; name: string; slug: string; game?: string; /** From newer APIs. */ picture_url?: string | null; chemistry?: Chemistry }>;
  homePool: Array<{ id: string; name: string; has_hazards: boolean; source_fighter_id: string | null; songs?: Array<{ id: string; name: string; chance: number | null; played: number }> }>;
  items: Array<{ id: string; name: string }>; summons?: Array<{ id: string; name: string; kind: SummonKind }>;
  rivals: Array<{ rival_team_id: string; name: string; declared_week: number }>;
  schedule: ScheduledSet[]; logo_url: string | null;
}

/** One game of a fighter's match. Fields after win come from newer APIs. */
export interface LogGame {
  game: number; kos: number; sds: number; team_kills: number; stocks_lost: number; damage: number; win: boolean;
  ko_assists?: number; stocks_left?: number; damage_taken?: number; spike_kos?: number; item_kos?: number; last_standing?: boolean; stage?: string; points?: number | null;
}
export interface LogEntry {
  set_id: string; week: number; points: number; avg_game_points: number; set_win_bonus: number;
  games: LogGame[] | null;
}
export type StageSong = { id: string; name: string; chance: number | null; played: number };
/** GET /v1/seasons/:id/stages/:stage */
interface StageFighter { id: string; name: string; slug: string; game?: string }
export interface Stage {
  id: string; slug: string; name: string; game_id: string; /** A manager season: owners pick songs, and nobody votes. */ manager: boolean; songs: Array<{ id: string; name: string }>; homes: Array<{ team_id: string | null; /** Whose home it is. Null when the fighter who brought it has left the team. */ fighter: StageFighter & { level: number; picture_url: string | null } | null; songs: StageSong[] }>;
  games: Array<Pick<ScheduledSet, 'week' | 'kind' | 'playoff_round' | 'playoff_rounds' | 'scheduled_at' | 'home_team_id' | 'away_team_id'> & { id: string; set_id: string; game_number: number; winner_team_id: string; song_id: string | null; home: Array<StageFighter & { stocks: number }>; away: Array<StageFighter & { stocks: number }> }>;
}
/** What the person looking may choose for a stage's songs. Only for them. */
export interface StageMine {
  owner?: string; /** Their fighters without a game here coming up. */ idle?: string[]; votes?: StageVote[]; picks?: StagePick[];
}
export interface StageVote { id: string; team_id: string; closes_at: string; myOptionId: string | null; options: Array<{ id: string; song: string }> }
export interface StagePick {
  week: number; fighters: Array<{ id: string; name: string }>; song: string | null; locked: boolean;
  matches: Array<{ id: string; team: string; version: number; songs: Record<string, string>; at: string; against: string; locksAt: string; locked: boolean }>;
}
/** What hover cards and the draft room know about a fighter (GET /v1/seasons/:id/fighter-cards, /v1/fighters/:id/card). Shared: add fields, never rename. */
export interface FighterCard extends StatTotals {
  id: string; name: string; character: string; slug: string; game?: string; level: number; picture_url: string | null; season_points: number;
  team: { id: string; name: string; short_name: string; color: string | null; conference: string | null; division: string | null } | null;
  partners: Array<{ id: string; name: string; slug: string; game?: string; level: number }>;
  /** The whole team's: home games draw from all of them. fighter_id: the teammate who brought it, or null. */ home_stages: Array<{ id: string; name: string; fighter_id?: string | null }>; items: Array<{ id: string; name: string }>; summons: Array<{ id: string; name: string; kind: SummonKind }>;
}
export interface Foe { id: string; name: string; times: number }
export interface Fighter {
  injury?: number | null; age?: number | null;
  id: string; season_id: string; level: number; name: string; character: string; picture_url: string | null; slug: string; game?: string; cpu_team_id: string | null; seasonPoints: number; projection: number | null;
  log: LogEntry[]; career: { games: number; kos: number; sds: number; team_kills: number };
  totals?: StatTotals; koMost?: Foe | null; koBy?: Foe | null;
}

export interface Me {
  id: string; handle: string; displayName: string; avatarUrl: string | null; isAdmin: boolean; adminParts?: string[] | null; isOwner?: boolean; emailVerified: boolean;
  teams: Array<{ id: string; name: string; league_id: string; league_name: string; season_id?: string; /** They run teams in a manager season. */ manager?: boolean }>;
  /** Leagues they asked to join and no admin has answered. */ asking?: Array<{ league: string; team: string }>;
}
export interface LeagueListing { id: string; name: string; max_teams: number; status: LeagueStatus; teams: number }
export type LeagueStatus = 'forming' | 'drafting' | 'active' | 'playoffs' | 'complete';
export interface League {
  id: string; season_id: string; name: string; visibility: 'public' | 'private'; max_teams: number; roster_size: number; starters: number;
  playoff_teams: number; regular_weeks: number; status: LeagueStatus; currentWeek: number; draft_at: string | null;
  commissioner_id: string; invite_code?: string; /** The one league of a manager season. */ manager?: boolean;
  teams: Array<{ id: string; name: string; handle: string }>;
  standings: Array<{ id: string; wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number }>;
}
export interface Matchup {
  id: string; week_number: number; kind: 'regular' | 'playoff'; home_team_id: string; away_team_id: string; home_name: string; away_name: string;
  home_points: number; away_points: number; winner_id: string | null; live?: boolean;
  /** Only while the week isn't final. */
  home_starters?: Array<{ id: string; name: string }>; away_starters?: Array<{ id: string; name: string }>;
}
export interface Draft {
  status: string; current_pick: number; secondsLeft: number | null; /** A test season's draft whose clock runs, because a person is in it. */ real_time?: boolean;
  picks: Array<{ id: string; round: number; pick_number: number; fantasy_team_id: string; team_name: string; fighter_id: string | null; autopicked: boolean; /** Of an AI owner. */ character?: string | null }>;
}
/** `ai` is the name of the AI owner who wrote it; `pick` the draft's newest pick at that time. */
export interface DraftNow extends Draft { messages: LeagueMessage[]; /** The visitor's own list. */ queue: string[] | null; /** Claude writes for the AI owners, so it gets the chat. */ claudeReads: boolean }
export interface LeagueMessage { /** The writer's team in this league. */ team?: string | null; id: string; kind: 'announcement' | 'chat'; handle: string | null; ai?: string | null; body: string; created_at: string; character?: string | null; mood?: string | null; pick?: number | null }
/** One game of a fighter's match points: each kind of point, how many of it (damage in percent) and what it was worth. */
export interface PointGame { game: number; total: number; items: Array<{ key: string; count: number | null; points: number }> }
export interface MatchPoints { fighter_id: string; avg_game_points: number; set_win_bonus: number; total: number; games: PointGame[] }
/** A match behind a starter's week points. `home` says which side the fighter played on. */
export interface WeekSet extends Omit<MatchPoints, 'fighter_id'> { set_id: string; scheduled_at: string; home_name: string; away_name: string; home: boolean }

export interface FantasyTeam {
  id: string; user_id: string; league_id: string; season_id: string; name: string; handle: string; week: number; weekPoints: number;
  roster: Array<{ fighter_id: string; level: number; name: string; starter: boolean; locked: boolean; weekPoints: number | null; weekSets?: WeekSet[] }>;
}

export interface StatLine {
  game_id: string; fighter_id: string; kos: number; ko_assists: number; stocks_lost: number; sds: number; team_kills: number;
  stocks_remaining: number; damage_dealt: number; source: string; last_standing: boolean; extras: { shutout?: boolean; comeback?: boolean } | null;
}
export interface StockEvent {
  id: string; victim_fighter_id: string; killer_fighter_id: string | null; death_frame: number; death_percent: number | null;
  is_sd: boolean; is_team_kill: boolean; is_spike: boolean;
}
export interface SetDetail extends ScheduledSet {
  season_id: string;
  summons?: Array<{ id: string; name: string; kind: SummonKind; owner: 'home' | 'away' }>;
  settings: { item_frequency: string; item_ids: string[]; home_fighters: string[]; away_fighters: string[]; /** What each fighter holds, in a manager season. */ traits?: Record<string, { id: number; name: string; type: TraitType; level: number; extras: string[]; extraIds: number[]; /** The one it caught from a teammate. */ caught?: number; /** Given up for points. */ pay?: Pay }>; fighter_mods: Record<string, { level: number; effectiveLevel: number }> } | null;
  games: Array<{ id: string; game_number: number; stage: string; song?: string | null; winner_team_id: string; duration_frames: number | null; end_reason: string | null; lines: StatLine[]; events: StockEvent[] }>;
  points: MatchPoints[];
}

/** What is on screen now (apps/api/src/services/live.ts). */
export interface LiveTeam { id: string; name: string; shortName: string; color: string | null; games: number; items: string[]; summons?: Array<{ kind: SummonKind; name: string }>; fighters: Array<{ id: string; name: string; slug: string; game?: string; level: number; plays?: boolean; points: number | null }> }
export interface LiveKnockout {
  number: number; victimId: string; killerId: string | null; style: 'star' | 'screen' | 'side' | 'bottom' | 'top' | 'other'; edge: 'left' | 'right' | null;
  sd: boolean; teamKill: boolean; spike: boolean; item: boolean; gains: Array<{ fighterId: string; points: number; reasons: string[] }>;
}
/** The game being played, as it stands. Provisional: the official result comes from the finished recording. */
export interface LiveStats {
  setId: string; game: number; done: boolean; week: number | null; over: boolean; delay?: number; knockouts: LiveKnockout[];
  fighters: Array<{ id: string; points: number; matchPoints: number; stocks: number; percent: number; breakdown: Record<string, number> }>;
}
/** There is a video of the matches, this many seconds behind the game. `since` changes with the video. */
export interface LiveVideo { delay: number; since: string; id?: string }
export interface ShowTeam { id: string; name: string; shortName: string; color: string | null }
export interface ShowMatch { id: string; scheduledAt: string; status: SetStatus; kind: ScheduledSet['kind']; homeGames: number; awayGames: number; home: ShowTeam; away: ShowTeam; winner: 'home' | 'away' | null; special?: string | null }
export interface ShowFighter { id: string; name: string; slug: string; game?: string; side: 'home' | 'away'; points: number; kos: number; falls: number; team?: string; color?: string | null }
interface ShowCard { record: string; place: string; form: Array<'W' | 'L'>; chemistry: 'penalty' | 'neutral' | 'half' | 'full' | null; /** Once the match has locked, in a season with traits. */ types?: TypeMatchup[] }
/** Which screen of the match-night show is on, and what it needs (apps/api/src/services/show.ts). */
export interface LiveShow {
  screen: 'opening' | 'pregame' | 'game' | 'break' | 'postgame' | 'wrapup'; until: string | null; stories: Array<{ kind: string; text: string }>;
  /** What the AI owners of the two teams say. */ ai?: Array<{ side: 'home' | 'away'; by: string; text: string }>;
  tonight?: ShowMatch[]; next?: ShowMatch[]; standings?: Array<{ conference: string; teams: Array<ShowTeam & { wins: number; losses: number }> }>;
  message?: string | null; cards?: Record<'home' | 'away', ShowCard> | null; fighters?: ShowFighter[];
  votes?: { closesAt: string | null; open: Array<{ side: 'home' | 'away'; question: string }>; results: Array<{ side: 'home' | 'away'; question: string; won: string[] }> } | null;
  moves?: Array<{ side: 'home' | 'away'; record: string; place: string; change: number; news: string | null }>;
}
/** Only for an admin looking at a test season. */
interface LiveTest { test?: { seasonId: string; now: string; rehearsal?: boolean } }
export type Live = { state: 'none'; video: LiveVideo | null } & LiveTest | LiveTest & {
  show: LiveShow | null;
  video: LiveVideo | null;
  /** A runner is playing it or about to start it. */
  onNow: boolean; state: 'next' | 'between' | 'playing' | 'final'; winner: 'home' | 'away' | null; home: LiveTeam; away: LiveTeam; stats: LiveStats | null;
  set: { id: string; gameId: string; kind: ScheduledSet['kind']; week: number | null; round: number | null; bestOf: number; playsAll?: boolean; scheduledAt: string; special?: string | null };
  game: { number: number; stage: string | null; startedAt: string | null }; games: Array<{ number: number; stage: string; winner: 'home' | 'away' }>;
};

/** Everything the admin pages can change (apps/api/src/services/admin.ts). */
export interface EditorRules {
  stocks: number; timerMinutes: number; teamAttack: boolean; itemFrequencyDefault: string; baseHandicap: number; homeHandicap: number;
  bestOfRegular: number; bestOfPlayoff: number; chemistry: { halfAtSets: number; fullAtSets: number; penaltySets: number };
}
export interface EditorTeam { id: string; name: string; shortName: string; color: string | null; logoUrl: string | null; divisionId: string; stageIds: string[]; itemIds: string[]; summonIds: string[] }
export interface EditorFighter { id: string; level: number; characterId: string; name: string; character: string; nickname: string | null; pictureUrl: string | null; slug: string; game?: string; teamId: string; turn?: number; played: boolean }
type Range = [number, number];
export interface SeasonHoliday { name: string; date: string; week: number; at: string | null }
export interface Editor {
  season: { id: string; name: string; number: number; phase: Phase; paused: boolean; testNow: string | null }; rules: EditorRules; lockMinutes: number;
  limits: { level: Range; stocks: Range; timerMinutes: Range; baseHandicap: Range; homeHandicap: Range; chemistrySets: Range; bestOf: number[]; itemFrequency: string[] };
  characters: Array<{ id: string; name: string }>; stages: Array<{ id: string; name: string }>; items: Array<{ id: string; name: string }>;
  divisions: Array<{ id: string; name: string; conference: string }>;
  weeks: Array<{ number: number; phase: 'regular' | 'playoffs'; startsAt: string; endsAt: string; final: boolean }>;
  teams: EditorTeam[]; fighters: EditorFighter[];
  /** Holidays ahead, with a free time that day for a special. Missing while the API is older than the website. */
  holidays?: SeasonHoliday[];
}
export interface LeagueChange { id: number; action: string; entityId: string; before: any; after: any; at: string; by: string | null; undone: boolean; canUndo: boolean }

/** Season-wide admin tools (apps/api/src/services/tools.ts). */
export type SavedSetting = { key: string; label: string; group: string; note?: string; value: unknown; optional?: boolean } & (
  | { type: 'number'; min: number; max: number; step?: number; options?: undefined } | { type: 'switch'; options?: undefined } | { type: 'text'; max: number; options?: undefined } | { type: 'choice'; options: Array<[string | number, string]> });
export interface Tools {
  settings: SavedSetting[]; levelRange: [number, number]; presets: Array<{ id: string; name: string }>;
  calendar: { startsOn: string; regularWeeks: number; matchDays: number[]; slotTimesEt: string[]; matchesPerWeek: number };
  /** Other real seasons that aren't over. Missing while the API is older than the website. */
  playing?: PlayingSeason[];
  /** The first week a calendar change can touch once the season is on. */
  openWeek: number;
  conferences: Array<{ id: string; name: string; divisions: Array<{ id: string; name: string; teamIds: string[] }> }>;
  chemistry: Record<string, { matches: number; state: keyof typeof import('./format').CHEMISTRY }>; partners: Record<string, Record<string, string | null>>;
  scoring: { weights: Record<string, number>; setWinBonus: number };
  /** Null for a game whose teams can't have their own. */
  summons: { locked: boolean; kinds: Array<{ kind: SummonKind; on: boolean; each: number; teams: number; leftOut: string[]; list: Array<{ id: string; name: string; slug: string }> }> } | null;
}
/** What a new season can be made of. Sources are named as in the form: season:id, preset:id or none:game. */
export interface Announcement { text: string; from: string | null; until: string | null; link: string | null }
export interface SeasonShapes {
  limits: { teams: [number, number]; singles?: [number, number]; size: [number, number]; fighters: number };
  games: Record<string, { characters: Array<{ id: string; name: string }>; /** Whether its matches can be one against one. */ singles?: boolean; stages: number; items: number }>;
  /** Real seasons that aren't over. This and what `CopiedRules` holds are missing while the API is older than the website. */
  playing?: PlayingSeason[];
  /** Every game's presets, for when there is no season to read them from. Missing from an older API. */
  presets?: Array<{ id: string; name: string }>;
  sources: Record<string, { gameId: string; regularWeeks: number; teams: number; size: number; characterIds: string[]; /** Fighters a side in one game. */ atOnce?: number; /** The owners and teams of a manager season. */ manager?: { owners: number; squads: number; size: number } | null } & Partial<CopiedRules>>;
}
/** `rosters` are the fantasy roster sizes of leagues with 2 to 12 owners. */
export interface CopiedRules { matchDays: number[]; slotTimesEt: string[]; matchesPerWeek: number; turns: import('../../api/src/domain/seasonRules').Turns; rosters: number[] }
export interface PlayingSeason { id: string; name: string; startsOn: string; regularWeeks: number; matchDays: number[]; slotTimesEt: string[] }
export interface TestView { now: string; phase: Phase; played: number; left: number; openVotes: number; guided: boolean; upcoming: Array<{ at: string; kind: string; text: string }> }
/** A large automatic test season (apps/api/src/services/testRuns.ts). */
export interface RunTiming { count: number; median: number; p95: number; slowest: number }
export interface RunReport {
  passed?: boolean; error?: string; seconds?: number; requests?: number; failed?: number; late?: { picks: number; votes: number }; leagues?: number; owners?: number; matches?: number; ballots?: number; trades?: number;
  problems?: string[]; problemCount?: number; errors?: Array<{ what: string; times: number }>; routes?: Array<RunTiming & { route: string; refused: number; errors: number }>; work?: Array<RunTiming & { what: string }>;
}
export interface RunView {
  name: string; now: string; phase: Phase; status: 'ready' | 'running' | 'waiting' | 'paused' | 'stopped' | 'failed' | 'complete' | 'cut_off'; stopping: 'pause' | 'stop' | null; canRun: boolean; pcReady: boolean; waitingFor: string | null;
  plan: { leagues: number; moments: string[]; rush: boolean }; progress: { doing?: string; requests?: number; failed?: number; seconds?: number }; report: RunReport | null;
  counts: { leagues: number; drafted: number; finished: number; played: number; left: number };
  matches: Array<{ id: string; week: number; scheduled_at: string; status: string; home: string; away: string; real: boolean }>;
}
/** A guided test season (apps/api/src/services/guide.ts). */
export interface GuideEntry { id: number; at: string; kind: string; text: string; why: string | null; href: string | null; forced: boolean }
export interface GuideLeague {
  id: string; name: string; status: LeagueStatus; starters: number; rosterSize: number; draftAt: string | null; pick: number | null; picks: number; onTheClock: string | null;
  teams: Array<{ id: string; name: string; owner: string; you: boolean; fighters: string[]; wins: number; losses: number; ties: number; points: number }>;
  games: Array<{ home: string; away: string; homePoints: number; awayPoints: number }>;
}
export interface GuideQuestion { id: string; type: string; prompt: string; steered: boolean; options: Array<{ id: string; label: string; votes: number; by: string[] | null }> }
export interface GuideVote { id: string; cadence: 'game_day' | 'weekly'; setId: string | null; closesAt: string; team: string; home: string | null; away: string | null; steered: boolean; owners: Array<{ id: string; name: string; shares: number; test: boolean; you: boolean }>; questions: GuideQuestion[] }
export interface GuideMatch { id: string; scheduledAt: string; bestOf: number; homeGames: number; awayGames: number; home: string; away: string; homeLevel: number; awayLevel: number; steer: { winner: 'home' | 'away' | 'underdog'; sweep?: boolean } | null }
export interface GuideView {
  now: string; phase: Phase; paused: boolean; week: number; regularWeeks: number; played: number; left: number; next: { at: string; kind: string; text: string } | null;
  you: { pick: { id: string; name: string } | null; votes: number; offers: number; vetoes: number };
  log: GuideEntry[]; leagues: GuideLeague[]; votes: GuideVote[]; matches: GuideMatch[];
  trades: Array<{ id: string; status: 'proposed' | 'accepted'; leagueId: string; league: string; from: string; to: string; toYou: boolean; canVeto: boolean; vetoes: number; vetoDeadline: string | null }>;
  owners: Array<{ id: string; name: string; style: string; teams: Array<{ id: string; league: string; leagueId: string }> }>; styles: Array<{ id: string; label: string }>;
}
export interface UserRow { id: string; handle: string; displayName: string; status: 'active' | 'suspended'; isAdmin: boolean; adminParts?: string[] | null; isOwner?: boolean; muted: boolean; createdAt: string }
export interface SiteChange { id: number; action: string; target: string | null; before: any; after: any; at: string; by: string | null }

/** Fantasy leagues as admins edit them (apps/api/src/services/leagues.ts). */
export interface AdminLeagueRow { id: string; name: string; visibility: string; status: LeagueStatus; maxTeams: number; commissioner: string; teams: number }
export interface LeagueSettings {
  name: string; visibility: 'public' | 'private'; maxTeams: number; draftAt: string | null; rosterSize: number; starters: number; playoffTeams: number; tradeVeto: boolean; tradeDeadlineWeek: number; commissioner: string;
}
export interface LeagueTeam { id: string; name: string; owner: string; waiverPriority: number; roster: string[]; lineup: { starters: string[]; bench: string[] }; adjustment: number }
/** A vote whose result can still change something (apps/api/src/services/stepIn.ts). */
export interface AdminVote {
  id: string; team: string; setId: string | null; week: number | null; status: 'scheduled' | 'open' | 'closed' | 'applied'; opensAt: string; closesAt: string; latest: string; locked: boolean;
  questions: Array<{ id: string; prompt: string; type: string; count: number; voters: number; options: Array<{ id: string; label: string; votes: number }>; decided: string[] | null; winners: string[] | null }>;
}
export interface LeagueEditor {
  /** AI owners and what they said. A line without a body belongs to an offer that is still open. */
  talk: { owners: Array<{ id: string; name: string; kind: 'computer' | 'claude'; character: string; silenced: boolean }>; characters: Array<{ id: string; name: string }>; lines: Array<{ id: string; by: string; place: 'offer' | 'chat' | 'show' | 'draft'; at: string; body: string | null }>; spent: { draft: number; month: number; calls: number; failed: number; key: boolean; draftLimit: number; monthLimit: number } };
  inviteCode: string | null;
  /** People who want to join a manager season. */
  asks: Array<{ id: string; teamName: string; at: string; handle: string; accountSince: string }>;
  /** Trades between the owners of a manager season. `stop`: why this one can't be undone now. */
  managerTrades: Array<{ id: string; from: string; to: string; gives: string[]; gets: string[]; at: string; fromWeek: number | null; undone: { at: string | null; by: string | null; fromWeek: number | null } | null; stop: string | null }> | null;
  trades: Array<{ id: string; status: string; fromId: string; toId: string; at: string; vetoUntil: string | null; vetoes: number; items: Array<{ teamId: string; fighterId: string }> }>;
  claims: Array<{ id: string; teamId: string; add: string; drop: string | null; at: string }>;
  messages: Array<{ id: string; kind: string; body: string; at: string; handle: string | null; userId: string | null; muted: boolean | null }>;
  id: string; status: LeagueStatus; week: number; settings: LeagueSettings; teams: LeagueTeam[];
  draft: { status: string; currentPick: number; pickSeconds: number; picks: Array<{ id: string; number: number; round: number; teamId: string; fighterId: string | null }> } | null;
  matchups: Array<{ id: string; kind: string; homeTeamId: string; awayTeamId: string; homePoints: number | null; awayPoints: number | null }>;
}

/** The PC that plays the matches, for admins. */
interface RunnerMatch { set_id: string; home: string; away: string; kind: string; scheduled_at: string }
export interface PcOrder { id: number; kind: string; by: string | null; at: string; error: string | null; status: 'waiting' | 'sent' | 'done' | 'failed' | 'expired' }
/** `state` is what the PC last said about itself (tools/desktop/remote.py). Older apps say nothing. */
export interface MatchPc {
  id: string; name: string; priority: number; role: 'off' | 'standby' | 'active'; lastSeen: string | null; listening: boolean; orders: PcOrder[];
  state: {
    role?: string; on?: boolean; screens?: Array<{ id: string; name: string }>; screen?: string | null; room?: boolean; musicVolume?: number; loudness?: Record<string, number>;
    stream?: { installed: boolean; key: boolean; video: string | null; delay: number; auto?: boolean };
    job?: { state?: string | null; error?: string | null; match?: { game: number; home: string[]; away: string[] } | null; cue?: { label?: string; onAir?: boolean } | null;
      streaming?: { state: string; error: string | null; warning: string | null } | null; stopping?: boolean; practice?: string[] | null; testSeason?: string | null; waitingFor?: string | null };
  };
}
export interface YoutubeView {
  on: boolean; hoursBefore: number;
  pcs: Array<{ name: string; connected: boolean; channel: string | null; problem: string | null; open: boolean }>;
  nights: Array<{ id: string; title: string; startsAt: string; madeAt: string; video: string | null; live: boolean; error: string | null }>;
  problems: Array<{ id: string; title: string; video: string | null; error: string }>;
}
export interface RunnerView {
  youtube?: YoutubeView;
  computers?: MatchPc[]; video?: { id: string; delay: number } | null;
  status: 'none' | 'offline' | 'online' | 'busy'; lastSeen: string | null;
  playing: (RunnerMatch & { home_games: number; away_games: number }) | null; waiting: Array<RunnerMatch & { why?: string | null }>;
  problems: Array<RunnerMatch & { at: string; type: string; error: string | null; game: number | null }>;
}
