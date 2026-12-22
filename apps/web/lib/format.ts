import type { Billing, ScheduledSet, SetStatus } from './types';

const TZ = 'America/New_York';
const day = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
const time = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });

export const GAME_NAME: Record<string, string> = {
  melee: 'Melee', ssb64: 'Smash 64', 'smash-remix': 'Smash Remix', brawl: 'Brawl', 'project-m': 'Project M', smash4: 'Smash 4 for Wii U', 'smash4-3ds': 'Smash 4 for 3DS', ultimate: 'Ultimate',
};

export const pts = (n: number) => n.toFixed(1);
export const etDay = (iso: string) => day.format(new Date(iso));
export const etTime = (iso: string) => `${time.format(new Date(iso))} ET`;
/** Replay frames (60 a second) as m:ss. */
export const clock = (frames: number) => `${Math.floor(frames / 3600)}:${String(Math.floor(frames / 60) % 60).padStart(2, '0')}`;

/** Named from the end, because the number of rounds depends on how many teams get in. */
export const roundLabel = (round: number, rounds: number) => (round === rounds ? 'Final' : round === rounds - 1 ? 'Semifinal' : round === 1 ? 'First round' : 'Quarterfinal');
export const setLabel = (s: Pick<ScheduledSet, 'kind' | 'playoff_round' | 'playoff_rounds' | 'week'>) =>
  s.kind === 'playoff' ? roundLabel(s.playoff_round ?? 0, s.playoff_rounds) : s.kind === 'exhibition' ? 'Practice match' : `Week ${s.week}`;

export const billingLabel = (b: Billing) => b.primetime ? (b.holiday ? 'Primetime holiday special' : 'Primetime') : b.holiday ? 'Holiday special' : 'Headliner';
/** What a special match is called. Null for an ordinary match, a plain weekly headliner included. */
export const specialName = (b?: Billing | null) => b && (b.title || b.holiday || b.primetime) ? b.title || billingLabel(b) : null;
/** The week after this one, when it has a special to announce early. */
export const comingSpecial = (sets: ScheduledSet[], week: number) => sets.some(s => s.week === week + 1 && s.headliner && !s.headliner.automatic && specialName(s.headliner)) ? week + 1 : null;

const STATUS: Record<SetStatus, string> = {
  scheduled: 'Upcoming', voting: 'Voting open', locked: 'Starting', live: 'Live', complete: 'Final', postponed: 'Postponed', void: 'Void',
};
export const statusLabel = (s: SetStatus) => STATUS[s];
export const played = (s: { status: SetStatus }) => s.status === 'complete' || s.status === 'live';

export const LEAGUE_STATUS = {
  forming: 'Open to join', drafting: 'Drafting', active: 'In season', playoffs: 'Playoffs', complete: 'Complete',
} as const;

export const CHEMISTRY = {
  penalty: 'New partner: level penalty', neutral: 'Neutral', half: 'Half chemistry', full: 'Full chemistry',
} as const;

export function groupBy<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m];
}
