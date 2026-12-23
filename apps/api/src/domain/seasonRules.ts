// What a season's settings can and can't be. The API refuses with these rules and the admin forms show them, so the two can't
// disagree. The website uses this file too, so it imports nothing that runs. The list of rules is in docs/season-rules.md.

import type { Cut } from './cpuLeague.js';

/** Something that can't work. `text` is one line for the admin, with the numbers. */
export interface Issue { code: string; text: string }

export const SEASON_LIMITS = {
  teams: [4, 48] as [number, number], singles: [12, 96] as [number, number], size: [2, 6] as [number, number],
  fighters: 12, // leagues of up to 12 owners each need someone to draft
  weeks: [1, 30] as [number, number], times: 20, matchesPerWeek: [2, 4, 6, 8, 10, 12], yearsAhead: 2, handicap: 9,
};

const inside = (n: unknown, [lo, hi]: readonly [number, number]) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const only = (n: number, one: string, many?: string) => (n ? `Only ${count(n, one, many)}` : `No ${many ?? `${one}s`}`);

// Teams and characters --------------------------------------------------------------

/** What limits the number of teams. `days` and `matchesPerWeek` can be left out when they aren't known. */
export interface Room { size: number; characters: number; stages: number; items: number; days?: number; matchesPerWeek?: number }

/** The most matches a week a team can have. It meets a different team each time, and hosts half of them. */
export const mostPerWeek = (teams: number) => Math.min(12, 2 * Math.floor((teams - 1) / 2));
/** The most teams whose matches fit, once the site has added every match time it can. Small seasons play fewer matches a week. */
function mostTeams(days: number, matchesPerWeek: number) {
  let n = 1;
  while (n < SEASON_LIMITS.singles[1] && (n + 1) * Math.min(matchesPerWeek, mostPerWeek(n + 1)) / 2 <= days * SEASON_LIMITS.times) n++;
  return n;
}

/** The fewest and the most teams these settings allow, and what sets each limit. */
export function teamRange(r: Room): { min: number; max: number; tooFew: Issue; tooMany: Issue } {
  const [least, most] = SEASON_LIMITS.teams, forLeagues = Math.ceil(SEASON_LIMITS.fighters / r.size), teams = (n: number) => `${count(n, 'team')} of ${r.size}`;
  const caps: Array<[number, string, string]> = [
    [most, 'bad_team_count', `${most} teams at most`],
    [Math.floor(r.characters / r.size), 'too_few_characters', `${only(r.characters, 'character')}: ${teams(Math.floor(r.characters / r.size))} at most`],
    [r.stages, 'too_few_stages', `${only(r.stages, 'stage')}: ${count(r.stages, 'team')} at most`],
    [r.items, 'too_few_items', `${only(r.items, 'item')}: ${count(r.items, 'team')} at most`],
  ];
  if (r.days !== undefined) {
    const n = mostTeams(r.days, r.matchesPerWeek ?? 2);
    caps.push([n, 'schedule_does_not_fit', `${only(r.days, 'match day')} a week: ${count(n, 'team')} at most`]);
  }
  const [max, code, text] = caps.reduce((a, b) => (b[0] < a[0] ? b : a)), min = Math.max(least, forLeagues);
  return {
    min, max, tooMany: { code, text },
    tooFew: forLeagues > least ? { code: 'season_too_small', text: `Leagues need ${SEASON_LIMITS.fighters} fighters: ${teams(forLeagues)} at least` } : { code: 'bad_team_count', text: `${least} teams at least` },
  };
}

/** How a team's fighters share a regular match. `who` and `playAll` are the season's lineup settings. */
export interface Turns { atOnce: number; bestOf: number; who: string; playAll: boolean }
/** How many fighters of a team surely play in a regular match. */
export const playInMatch = (t: Turns): number => (t.who === 'first' ? Infinity : t.atOnce * (t.playAll ? t.bestOf : Math.ceil(t.bestOf / 2)));
/** Everyone on a team gets a turn in a regular match, unless only the first ones are meant to play. */
export function turnIssues(size: number, t: Turns): Issue[] {
  const n = playInMatch(t);
  return size > n ? [{ code: 'match_too_short', text: `${t.bestOf === 1 ? 'One game' : `Best of ${t.bestOf}`}: only ${n} of a team’s ${size} fighters are sure to play` }] : [];
}

/** Whether a new season can have this shape. `teams` doesn't count when every fighter is alone (a size of 1). */
export function shapeIssues(s: Room & { teams: number; turns?: Turns; singlesReady?: boolean }): Issue[] {
  if (s.size === 1) {
    if (s.singlesReady === false) return [{ code: 'singles_not_ready', text: 'This game’s matches can’t be one against one yet' }];
    const [least, most] = SEASON_LIMITS.singles, places = s.days === undefined ? most : mostTeams(s.days, s.matchesPerWeek ?? 2);
    if (!inside(s.teams, [least, most])) return [{ code: 'bad_fighter_count', text: s.teams < least ? `Leagues need ${least} fighters` : `${most} fighters at most` }];
    if (s.teams > s.characters) return [{ code: 'too_few_characters', text: only(s.characters, 'character') }];
    return s.teams > places ? [{ code: 'schedule_does_not_fit', text: `${only(s.days!, 'match day')} a week: ${places} fighters at most` }] : [];
  }
  const [small, big] = SEASON_LIMITS.size;
  if (!inside(s.size, SEASON_LIMITS.size)) return [{ code: 'bad_team_size', text: `Teams have ${small} to ${big} fighters` }];
  if (s.characters < SEASON_LIMITS.fighters) return [{ code: 'season_too_small', text: `${only(s.characters, 'character')}: leagues need ${SEASON_LIMITS.fighters}` }];
  const r = teamRange(s), out: Issue[] = [];
  if (r.max < r.min) out.push(r.max < SEASON_LIMITS.teams[0] ? { ...r.tooMany, text: `${r.tooMany.text}, and a season needs ${r.min}` } : r.tooFew);
  else if (!Number.isInteger(s.teams)) out.push({ code: 'bad_team_count', text: `${r.min} to ${r.max} teams` });
  else if (s.teams < r.min) out.push(s.teams < SEASON_LIMITS.teams[0] ? { ...r.tooFew, code: 'bad_team_count' } : r.tooFew);
  else if (s.teams > r.max) out.push(s.teams > SEASON_LIMITS.teams[1] ? { ...r.tooMany, code: 'bad_team_count' } : r.tooMany);
  return [...out, ...(s.turns ? turnIssues(s.size, s.turns) : [])];
}

/** The most fighters a fantasy roster can have after a season's number of fighters changes, with two left over to pick up. */
export const fitRoster = (roster: number, owners: number, fighters: number) => Math.min(roster, Math.max(1, Math.floor((fighters - 2) / owners)));

// The calendar ------------------------------------------------------------------------

/** The Monday of the week a date is in, or null if there is no such date. Dates are YYYY-MM-DD. */
export function mondayOf(date: unknown): string | null {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(+d) || d.toISOString().slice(0, 10) !== date) return null; // February 30
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}
const newYork = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
export const dayName = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
const ahead = (date: string, years: number) => `${Number(date.slice(0, 4)) + years}${date.slice(4)}`;

const shift = (date: string, days: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

/**
 * The day of a week's first match, 0 for Monday. Matches fill the first time of every night, then the second (placeWeek in schedule.ts),
 * and a match after midnight is the next morning: after a Sunday night, as the week's Monday begins (slotPlace).
 */
export function firstMatchDay(c: Pick<Times, 'matchDays' | 'slotTimesEt'>, matches: number): number {
  const days = [...c.matchDays].sort((a, b) => a - b), places = [...c.slotTimesEt].sort().flatMap(t => days.map(d => (minutes(t) >= 24 * 60 ? (d + 1) % 7 : d)));
  return Math.min(...places.slice(0, Math.max(1, matches)));
}

/** When a season really starts, if it is to start on a date: its first match day, in the first week with no match before that date. Null without a date or times. */
export function firstMatchDate(asked: unknown, c: Pick<Times, 'matchDays' | 'slotTimesEt'>, matches: number): string | null {
  const monday = mondayOf(asked);
  if (!monday || !c.matchDays.length || !c.slotTimesEt.length) return null;
  const first = shift(monday, firstMatchDay(c, matches));
  return first < (asked as string) ? shift(first, 7) : first;
}

/** A season's first week has to be one that hasn't begun. Weeks begin on Monday in New York. `asked` is the date someone chose, if the season starts later than that. */
export function startIssues(startsOn: unknown, now: Date, asked: unknown = startsOn): Issue[] {
  const monday = mondayOf(asked) && mondayOf(startsOn), today = newYork(now);
  if (!monday) return [{ code: 'bad_date', text: 'Choose a date' }];
  if (monday <= today) return [{ code: 'start_in_past', text: `That week began on ${dayName(monday)}` }];
  if ((asked as string) < today) return [{ code: 'start_in_past', text: `${dayName(asked as string)} has passed` }];
  return monday > ahead(today, SEASON_LIMITS.yearsAhead) ? [{ code: 'start_too_far', text: `That is more than ${SEASON_LIMITS.yearsAhead} years away` }] : [];
}

export interface Times { regularWeeks: number; matchDays: number[]; slotTimesEt: string[]; matchesPerWeek: number }
const SLOT = /^([01]\d|2[0-7]):[0-5]\d$/;

/** What is wrong with the calendar itself, whatever plays in it. */
export function timesIssues(c: Times): Issue[] {
  const out: Issue[] = [], [least, most] = SEASON_LIMITS.weeks, days = Array.isArray(c.matchDays) ? c.matchDays : [], times = Array.isArray(c.slotTimesEt) ? c.slotTimesEt : [];
  if (!inside(c.regularWeeks, SEASON_LIMITS.weeks)) out.push({ code: 'bad_weeks', text: `${least} to ${most} weeks` });
  if (!days.length || new Set(days).size !== days.length || days.some(d => !inside(d, [0, 6]))) out.push({ code: 'bad_days', text: 'Choose at least one match day' });
  if (!times.length || times.some(t => !SLOT.test(t))) out.push({ code: 'bad_times', text: 'Fill in every match time' });
  else if (new Set(times).size !== times.length) out.push({ code: 'bad_times', text: 'Two match times are the same' });
  else if (times.length > SEASON_LIMITS.times) out.push({ code: 'bad_times', text: `${SEASON_LIMITS.times} match times at most` });
  if (!SEASON_LIMITS.matchesPerWeek.includes(c.matchesPerWeek)) out.push({ code: 'bad_matches_per_week', text: 'Matches a week are 2, 4, 6, 8, 10 or 12' });
  return out;
}

/** Adds match times, half an hour apart, until a week has room for every match. */
export function fitTimes<T extends Times>(teams: number, c: T, most = mostPerWeek(teams)): T {
  const matchesPerWeek = Math.min(c.matchesPerWeek, most), times = [...c.slotTimesEt].sort();
  const time = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  while (times.length && times.length < SEASON_LIMITS.times && times.length * c.matchDays.length < teams * matchesPerWeek / 2) {
    const later = minutes(times.at(-1)!) + 30, earlier = minutes(times[0]!) - 30;
    if (later < 28 * 60) times.push(time(later)); else if (earlier >= 0) times.unshift(time(earlier)); else break;
  }
  return { ...c, matchesPerWeek, slotTimesEt: times };
}

/** Whether every match fits in the week. */
export function calendarIssues(teams: number, c: Times): Issue[] {
  const out = timesIssues(c);
  if (out.length) return out;
  const most = mostPerWeek(teams), need = teams * c.matchesPerWeek / 2, room = c.matchDays.length * c.slotTimesEt.length;
  if (c.matchesPerWeek > most) return [{ code: 'bad_matches_per_week', text: `${teams} teams: ${most} matches a week each at most` }];
  return need > room ? [{ code: 'schedule_does_not_fit', text: `${need} matches a week, but room for ${room}` }] : [];
}

export interface Week { number: number; phase: string; startsAt: string | Date; endsAt: string | Date; final: boolean }
/**
 * Whether a match can start at a time. `lockMinutes` is how long before a match its settings lock. `stay` is the week a playoff match
 * or a replay has to stay in; without it, only regular season weeks will do.
 */
export function matchTimeIssues(value: unknown, s: { now: Date; lockMinutes: number; weeks: Week[]; stay?: { week: number; code: 'playoff_week_fixed' | 'same_week_only' } }): Issue[] {
  const at = +new Date(typeof value === 'string' || value instanceof Date ? value : NaN);
  if (Number.isNaN(at)) return [{ code: 'bad_time', text: 'Choose a time' }];
  if (at <= +s.now + s.lockMinutes * 60_000) return [{ code: 'time_too_soon', text: `Matches lock ${count(s.lockMinutes, 'minute')} before they start, so that is too soon` }];
  const week = s.weeks.find(w => +new Date(w.startsAt) <= at && +new Date(w.endsAt) >= at);
  if (!week) return [{ code: 'outside_season', text: 'That’s outside the season' }];
  if (week.final) return [{ code: 'week_final', text: `Week ${week.number} is final` }];
  if (s.stay) return week.number === s.stay.week ? [] : [{ code: s.stay.code, text: s.stay.code === 'same_week_only' ? 'The replay has to be in the same week' : 'A playoff match has to stay in its own week' }];
  return week.phase === 'regular' ? [] : [{ code: 'regular_weeks_only', text: 'That’s in the playoffs' }];
}

/** A draft has to end up before the season, and one in the past would start at once. */
export function draftIssues(draftAt: string | null | undefined, opens: string | Date, now?: Date): Issue[] {
  if (!draftAt) return [];
  if (!(+new Date(draftAt) < +new Date(opens))) return [{ code: 'bad_draft_time', text: 'The draft has to be before the season starts' }];
  return now && +new Date(draftAt) <= +now ? [{ code: 'draft_in_past', text: 'That draft time has passed' }] : [];
}

// Playoffs and divisions -----------------------------------------------------------------

export interface Layout { name: string; divisions: Array<{ name: string; teams: number }> }

/** The playoffs need enough teams in the right places. */
export function cutIssues(cut: Cut, conferences: Layout[]): Issue[] {
  const bad = (text: string) => [{ code: 'division_too_small', text }], size = (c: Layout) => c.divisions.reduce((n, d) => n + d.teams, 0), all = conferences.reduce((n, c) => n + size(c), 0);
  for (const c of conferences) for (const d of c.divisions) if (!d.teams) return bad(`${d.name || 'A division'} has no teams`);
  if (cut.from === 'season') return cut.teams > all ? bad(`${count(all, 'team')}, so ${cut.teams} can’t make the playoffs`) : [];
  let places = 0;
  for (const c of conferences) {
    const n = size(c), spare = n - c.divisions.length;
    if (cut.from === 'conferences' && cut.perConference > n) return bad(`${c.name || 'A conference'} has ${count(n, 'team')}, so ${cut.perConference} can’t make the playoffs`);
    if (cut.from === 'divisions' && cut.wildcards > spare) return bad(`${c.name || 'A conference'} has room for ${count(spare, 'wildcard')}, not ${cut.wildcards}`);
    places += cut.from === 'conferences' ? cut.perConference : c.divisions.length + cut.wildcards;
  }
  return places < 2 ? bad('Only one team would make the playoffs') : [];
}

// Rules and settings -----------------------------------------------------------------------

/** Handicaps stop at 9, so a home team can't get more than what is left. */
export const handicapIssues = (base: number, home: number, where = ''): Issue[] => (base + home > SEASON_LIMITS.handicap
  ? [{ code: 'handicap_too_high', text: `${where}Handicap ${base} and ${home} at home is over ${SEASON_LIMITS.handicap}, the most there is` }] : []);

export interface LeagueSize { rosterSize: number; starters: number; playoffTeams: number }
/** Every fighter is on at most one roster in a league. */
export function leagueIssues(owners: number, l: LeagueSize, fighters: number): Issue[] {
  const out: Issue[] = [], who = `League of ${owners}`;
  if (l.rosterSize * owners > fighters) out.push({ code: 'too_many_fighters', text: `${who}: rosters of ${l.rosterSize} need ${l.rosterSize * owners} fighters, and there are ${fighters}` });
  if (l.starters > l.rosterSize) out.push({ code: 'too_many_starters', text: `${who}: ${count(l.starters, 'starter')} on a roster of ${l.rosterSize}` });
  if (l.playoffTeams > owners) out.push({ code: 'too_many_playoff_teams', text: `${who}: ${l.playoffTeams} playoff teams` });
  return out;
}

/** Settings that contradict each other. `v` has every setting by its key, and `rules` are the season's handicaps. */
export function settingsIssues(v: Record<string, any>, fighters: number, rules?: { baseHandicap: number; homeHandicap: number; /** A manager season, without votes. */ manager?: unknown }): Issue[] {
  const out: Issue[] = [], opens = v['gameDayVote.opensMinutesBefore'], closes = v['gameDayVote.closesMinutesBefore'];
  if (!rules?.manager && opens <= closes) out.push({ code: 'bad_vote_times', text: `Match votes open ${opens} minutes before and close ${closes} before` });
  // Two hours are kept for the vote itself, in a week of 168.
  if (v['weeklyVote.opensHoursAfter'] + v['weeklyVote.closesHoursBefore'] >= 166) out.push({ code: 'bad_vote_times', text: `Weekly votes would close before they open: ${v['weeklyVote.opensHoursAfter']} and ${v['weeklyVote.closesHoursBefore']} of a week’s 168 hours` });
  if (v['show.between'] > v['show.pregame']) out.push({ code: 'bad_show_times', text: `The shortest pregame (${v['show.between']} seconds) is longer than the pregame (${v['show.pregame']})` });
  if (rules && (v['playoffRules.baseHandicap'] != null || v['playoffRules.homeHandicap'] != null)) out.push(...handicapIssues(v['playoffRules.baseHandicap'] ?? rules.baseHandicap, v['playoffRules.homeHandicap'] ?? rules.homeHandicap, 'Playoffs: '));
  for (let n = 2; n <= 12; n++) {
    const at = (k: string) => v[`fantasy.sizes.${n}.${k}`];
    if (at('rosterSize') !== undefined) out.push(...leagueIssues(n, { rosterSize: at('rosterSize'), starters: at('starters'), playoffTeams: at('playoffTeams') }, fighters));
  }
  return out;
}

/** What a change breaks that wasn't already broken. A season made before a rule can still change everything else. */
export const newIssues = (before: Issue[], after: Issue[]) => after.filter(a => !before.some(b => b.code === a.code && b.text === a.text));

// Surprises: these work, but not the way someone may expect. Only the forms show them -------------------------------

const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h! * 60 + m!; };
const clock = (time: string) => { const [h, m] = time.split(':').map(Number), hour = h! % 24; return `${hour % 12 || 12}:${String(m).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`; };
type Playing = { startsOn: string; regularWeeks: number; matchDays: number[]; slotTimesEt: string[] };

/** The first match isn't always on the date someone chose. */
export const firstMatchNote = (asked: string, first: string | null): string | null => (first && first !== asked ? `First match: ${dayName(first)}` : null);

/** One PC plays every season, so two seasons with matches at the same time run late. */
export function clashNote(mine: Playing, others: Array<Playing & { name: string }>): string | null {
  const span = (s: Playing) => { const from = +new Date(`${mondayOf(s.startsOn)}T00:00:00Z`); return [from, from + s.regularWeeks * 7 * 86_400_000] as const; };
  if (!mondayOf(mine.startsOn) || !(mine.regularWeeks > 0)) return null;
  const [from, to] = span(mine);
  for (const o of others) {
    const [a, b] = span(o), time = o.slotTimesEt.find(t => mine.slotTimesEt.includes(t));
    if (time && a < to && from < b && o.matchDays.some(d => mine.matchDays.includes(d))) return `${o.name} also has matches at ${clock(time)}, so some will start late`;
  }
  return null;
}

/** When every game goes to the end of the timer, a match can last longer than the time until the next one. */
export function lengthNote(slotTimesEt: string[], r: { bestOf: number; timerMinutes: number; breakSeconds: number; betweenSeconds: number }): string | null {
  const at = slotTimesEt.filter(t => SLOT.test(t)).map(minutes).sort((a, b) => a - b), gap = Math.min(...at.slice(1).map((t, i) => t - at[i]!));
  const most = Math.ceil(r.bestOf * r.timerMinutes + ((r.bestOf - 1) * r.breakSeconds + r.betweenSeconds) / 60);
  return most > gap ? `A match can last ${most} minutes, and they start ${gap} apart` : null;
}

/** A very short season leaves its fantasy leagues no weeks for playoffs. */
export const weeksNote = (weeks: number): string | null => (weeks === 1 ? 'Fantasy leagues have no playoffs in a season of 1 week' : weeks === 2 ? 'Fantasy leagues have 2 playoff teams at most in a season of 2 weeks' : null);
