// Shapes returned by the public read API (apps/api/src/app.ts and services/queries.ts). Only fields the pages use.

export type Phase = 'setup' | 'drafting' | 'regular' | 'playoffs' | 'complete';
export type SetStatus = 'scheduled' | 'voting' | 'locked' | 'live' | 'complete' | 'postponed' | 'void';

export interface SeasonListing { id: string; game_id: string; number: number; name: string; phase: Phase; starts_on: string }
export interface Season extends SeasonListing { regular_weeks: number; playoff_rounds: number; currentWeek: number }

export interface Standing {
  id: string; name: string; short_name: string; colors: { primary?: string }; division: string; conference: string;
  wins: number; losses: number; gamesWon: number; gamesLost: number; divisionRank: number; conferenceRank: number;
  clinch?: 'bye' | 'division' | 'wildcard' | 'playoff' | 'eliminated' | null;
}

export interface ScheduledSet {
  id: string; week: number; kind: 'regular' | 'playoff' | 'exhibition'; playoff_round: number | null; scheduled_at: string; status: SetStatus; best_of: number;
  home_team_id: string; away_team_id: string; home_name: string; away_name: string;
  home_games_won: number; away_games_won: number; winner_team_id: string | null;
}

export interface BracketSlot { round: number; slot: number; cpu_team_id: string | null; seed: number | null; set_id: string | null; team_name: string | null }

export interface FighterRow { id: string; level: number; name: string; slug: string; cpu_team_id: string | null; season_points: number; projection: number | null }

export interface Chemistry { state: 'penalty' | 'neutral' | 'half' | 'full'; effectiveLevel: number; handicapMod: number }

export interface Team {
  id: string; season_id: string; name: string; short_name: string; colors: { primary?: string }; division: string; conference: string; week: number;
  fighters: Array<{ id: string; level: number; name: string; slug: string; chemistry?: Chemistry }>;
  homePool: Array<{ id: string; name: string; has_hazards: boolean; source_fighter_id: string | null }>;
  items: Array<{ id: string; name: string }>;
  rivals: Array<{ rival_team_id: string; name: string; declared_week: number }>;
  schedule: ScheduledSet[]; logo_url: string | null;
}

export interface LogEntry {
  set_id: string; week: number; points: number; avg_game_points: number; set_win_bonus: number;
  games: Array<{ game: number; kos: number; sds: number; team_kills: number; stocks_lost: number; damage: number; win: boolean }> | null;
}
export interface Fighter {
  id: string; season_id: string; level: number; name: string; slug: string; cpu_team_id: string | null; seasonPoints: number; projection: number | null;
  log: LogEntry[]; career: { games: number; kos: number; sds: number; team_kills: number };
}

export interface Me {
  id: string; handle: string; displayName: string; avatarUrl: string | null; isAdmin: boolean; emailVerified: boolean;
  teams: Array<{ id: string; name: string; league_id: string; league_name: string }>;
}
export interface LeagueListing { id: string; name: string; max_teams: number; status: LeagueStatus; teams: number }
export type LeagueStatus = 'forming' | 'drafting' | 'active' | 'playoffs' | 'complete';
export interface League {
  id: string; season_id: string; name: string; visibility: 'public' | 'private'; max_teams: number; roster_size: number; starters: number;
  playoff_teams: number; regular_weeks: number; status: LeagueStatus; currentWeek: number; draft_at: string | null;
  commissioner_id: string; invite_code?: string;
  teams: Array<{ id: string; name: string; handle: string }>;
  standings: Array<{ id: string; wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number }>;
}
export interface Matchup {
  id: string; week_number: number; kind: 'regular' | 'playoff'; home_team_id: string; away_team_id: string; home_name: string; away_name: string;
  home_points: number; away_points: number; winner_id: string | null; live?: boolean;
}
export interface Draft {
  status: string; current_pick: number; secondsLeft: number | null;
  picks: Array<{ id: string; round: number; pick_number: number; fantasy_team_id: string; team_name: string; fighter_id: string | null; autopicked: boolean }>;
}
export interface FantasyTeam {
  id: string; user_id: string; league_id: string; season_id: string; name: string; handle: string; week: number; weekPoints: number;
  roster: Array<{ fighter_id: string; level: number; name: string; starter: boolean; locked: boolean; weekPoints: number | null }>;
}

export interface StatLine {
  game_id: string; fighter_id: string; kos: number; ko_assists: number; stocks_lost: number; sds: number; team_kills: number;
  stocks_remaining: number; damage_dealt: number; source: string;
}
export interface StockEvent {
  id: string; victim_fighter_id: string; killer_fighter_id: string | null; death_frame: number; death_percent: number | null;
  is_sd: boolean; is_team_kill: boolean; is_spike: boolean;
}
export interface SetDetail extends ScheduledSet {
  season_id: string;
  odds: { home: number; away: number } | null;
  settings: { item_frequency: string; item_ids: string[]; home_fighters: string[]; away_fighters: string[]; fighter_mods: Record<string, { level: number; effectiveLevel: number }> } | null;
  games: Array<{ id: string; game_number: number; stage: string; winner_team_id: string; duration_frames: number | null; end_reason: string | null; lines: StatLine[]; events: StockEvent[] }>;
  points: Array<{ fighter_id: string; avg_game_points: number; set_win_bonus: number; total: number }>;
}

/** What is on screen now (apps/api/src/services/live.ts). */
export interface LiveTeam { id: string; name: string; shortName: string; color: string | null; games: number; items: string[]; fighters: Array<{ name: string; level: number }> }
export type Live = { state: 'none' } | {
  state: 'next' | 'between' | 'playing' | 'final'; winner: 'home' | 'away' | null; home: LiveTeam; away: LiveTeam;
  set: { id: string; kind: ScheduledSet['kind']; week: number | null; round: number | null; bestOf: number; scheduledAt: string };
  game: { number: number; stage: string | null; startedAt: string | null }; games: Array<{ number: number; stage: string; winner: 'home' | 'away' }>;
};

/** Everything the admin pages can change (apps/api/src/services/admin.ts). */
export interface EditorRules {
  stocks: number; timerMinutes: number; teamAttack: boolean; itemFrequencyDefault: string; baseHandicap: number; homeHandicap: number;
  bestOfRegular: number; bestOfPlayoff: number; chemistry: { halfAtSets: number; fullAtSets: number; penaltySets: number };
}
export interface EditorTeam { id: string; name: string; shortName: string; color: string | null; logoUrl: string | null; divisionId: string; stageIds: string[]; itemIds: string[] }
export interface EditorFighter { id: string; level: number; characterId: string; name: string; slug: string; teamId: string; played: boolean }
type Range = [number, number];
export interface Editor {
  season: { id: string; name: string; number: number; phase: Phase }; rules: EditorRules; lockMinutes: number;
  limits: { level: Range; stocks: Range; timerMinutes: Range; baseHandicap: Range; homeHandicap: Range; chemistrySets: Range; bestOf: number[]; itemFrequency: string[] };
  characters: Array<{ id: string; name: string }>; stages: Array<{ id: string; name: string }>; items: Array<{ id: string; name: string }>;
  divisions: Array<{ id: string; name: string; conference: string }>;
  weeks: Array<{ number: number; phase: 'regular' | 'playoffs'; startsAt: string; endsAt: string; final: boolean }>;
  teams: EditorTeam[]; fighters: EditorFighter[];
}
export interface LeagueChange { id: number; action: string; entityId: string; before: any; after: any; at: string; by: string | null; undone: boolean; canUndo: boolean }
