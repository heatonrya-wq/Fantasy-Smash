'use server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { getGuide, getRun, send, sendPicture, VIEW_COOKIE } from '../../lib/api';
import type { EditorRules, GuideView, RunView } from '../../lib/types';

// The API checks that the caller is an admin and that the game can run the result. These pass the change on and say what happened.
export interface Result { ok?: boolean; error?: string; id?: string }
export interface GuideResult extends Result { done?: boolean; view?: GuideView }
export type JumpTo = 'next' | 'wait' | 'season' | 'show' | 'week' | 'playoffs' | 'end';
const id = encodeURIComponent;

const REFUSED: Record<string, string> = {
  admin_only: 'Only admins can do that.', not_your_part: 'You can’t change this part of the site.', full_admin_only: 'Only an admin who can change everything can do that.', owner_only: 'Only the owner can do that.',
  roster_too_big: 'A team has more fighters than that.', not_found: 'That’s no longer there. Reload the page.', conflict: 'That clashes with another change. Reload the page.',
  season_over: 'This season is over.', week_final: 'That week is final, so its matches can’t change here.',
  character_taken: 'Another AI owner plays that character.', bad_level: 'Levels run from 1 to 9.', bad_character: 'Choose a character from the list.', bad_fighter: 'Choose a fighter from the list.', same_team: 'Those two are already partners.',
  character_has_played: 'One of these two fighters has already played this season. Swap their teams and levels instead.',
  bad_team_name: 'Team names use 1 to 40 characters.', team_name_taken: 'Another team has that name or short name.', bad_short_name: 'Short names use 2 to 4 letters or numbers.',
  not_a_picture: 'Choose a PNG, JPEG, WebP or GIF picture.', picture_too_big: 'That picture is too big. Choose one under 900 KB.',
  bad_color: 'Choose a color.', bad_logo: 'The logo must be a web address that starts with https://.', bad_division: 'Choose a division from the list.',
  divisions_final: 'The playoffs have started, so divisions can’t change.', division_too_small: 'That would leave too few teams there to fill the playoffs.',
  bad_stages: 'Choose at least one stage, each only once.', bad_items: 'Choose each item only once.', bad_summons: 'One of those Pokémon or Assist Trophy settings isn’t possible.', bad_match_summons: 'Give both teams at least one, each only once.',
  too_few_summons: 'There aren’t enough for every team to get that many.', team_needs_summon: 'Every team keeps at least one. Swap two instead.', no_summons: 'This game doesn’t have these yet.',
  bad_rule: 'One of those values is out of range.', bad_chemistry: 'Use whole numbers from 0 to 50. Full chemistry can’t come before half.',
  match_started: 'That match has started, so it keeps its settings.', match_cancelled: 'That match was cancelled.', not_locked: 'That match isn’t locked.', not_played_yet: 'That match hasn’t been played.',
  bad_time: 'Choose a time.', time_too_soon: 'Choose a later time. Settings lock just before a match starts.', outside_season: 'That’s outside the season.',
  regular_weeks_only: 'Choose a time in the regular season.', playoff_week_fixed: 'A playoff match has to stay in its own week.', same_week_only: 'The replay has to be in the same week.',
  same_owner: 'Those teams have the same owner, so they only meet in the playoffs.', divisions_fixed: 'In a manager season only the names of divisions can change.', owners_decide: 'In a manager season, the owners decide this.',
  owners_fixed: 'The season sets this. Make a new season for a different number.', manager_tests_only: 'Ultimate manager seasons are test seasons until traits work in league matches.', uneven_trade: 'Fighters go one for one, so every owner keeps the same number.', changed_hands: 'Something in that trade has moved on, so it can’t be undone.', manager_league: 'Owners of this season don’t use lineups, claims and trades of fantasy leagues.', manager_teams: 'A manager season’s teams belong to its owners, so they can’t be copied.', one_league: 'A manager season is one league.',
  bad_teams: 'Choose two different teams.', team_busy: 'One of those teams already has a match at that time.', not_in_bracket: 'Only teams in the bracket can play in the playoffs.',
  playoff_needs_winner: 'A playoff match needs a winner, so it can’t be cancelled. Replay it instead.',
  bad_setting: 'One of those values is out of range.', draft_in_past: 'That draft time has passed.', bad_draft_time: 'The draft has to be before the season starts.', bad_vote_times: 'Votes have to open before they close.',
  too_many_fighters: 'Those rosters need more fighters than there are.', too_many_starters: 'There can’t be more starters than fighters on a roster.', too_many_playoff_teams: 'There can’t be more playoff teams than teams.',
  bad_game_number: 'This match doesn’t have that many games.', bad_divisions: 'Give every conference and division a name and at least one division.', bad_division_name: 'Names use 1 to 40 characters.', division_name_taken: 'Two of those have the same name.',
  teams_not_placed: 'Put every team in a division.', bad_nickname: 'Nicknames use up to 40 characters.', nickname_taken: 'Another fighter has that name.', bad_picture: 'The picture must be a web address that starts with https://.',
  bad_chemistry_matches: 'Use a whole number from 0 to 100.', bad_partner: 'Choose one of this team’s fighters.', fighter_used_twice: 'A fighter can only be on one team. Reload the page and try again.',
  bad_weeks: 'Use 1 to 30 weeks.', bad_days: 'Choose at least one day.', bad_times: 'Give every match time a different time.', bad_matches_per_week: 'Choose an even number of matches a week.',
  schedule_does_not_fit: 'Those days and times don’t have room for every match. Add days or times, or play fewer matches a week.', bad_date: 'Choose a date.', start_in_past: 'That week has already started.',
  season_has_started: 'The season has started, so this can’t change.',
  weeks_already_played: 'Some of those weeks have already begun, so the season can’t be that short.', too_short_for_leagues: 'A fantasy league would have no room for its playoffs. Keep more weeks.', fantasy_playoffs_started: 'A fantasy league is in its playoffs, so the number of weeks can’t change.',
  bad_team_count: 'A season has 4 to 48 teams.', bad_team_size: 'Teams have 2 to 6 fighters.', bad_fighter_count: 'A season without teams has 12 to 96 fighters.', singles_not_ready: 'This game’s matches can’t be one against one yet.', no_teams: 'One of these two has already played, so they can’t trade places.', named_after_fighter: 'This name follows its fighter. Give the fighter a nickname instead.', too_few_characters: 'There aren’t enough characters for those teams.', season_too_small: 'A season needs at least 12 fighters, so leagues can draft.',
  match_too_short: 'Regular matches have too few games for everyone on a team to play. Play more games, or let only the first two play.', too_few_stages: 'There aren’t enough stages for that many teams.', too_few_items: 'There aren’t enough items for that many teams.',
  draft_after_start: 'A fantasy draft is set for after that date. Move the draft first.', bad_season_name: 'Season names use 1 to 40 characters.', bad_preset_name: 'Preset names use 1 to 40 characters.', preset_does_not_fit: 'That preset doesn’t fit this season’s teams or fighters.',
  bad_link: 'Use a page of this site, such as /schedule, or an address that starts with https://.', hard_to_read: 'Those colors would be hard to read. Choose others.', empty_home: 'Keep at least one part on the home page.',
  nothing_to_change: 'Choose what to load.', season_not_ready: 'Finish setting the season up first.', not_yourself: 'You can’t remove or suspend yourself. Ask another admin.', bad_announcement: 'Announcements use up to 300 characters.',
  match_is_live: 'That match is being played. Wait until it finishes.', bad_result: 'Those results don’t fit this match.', bad_score: 'That score isn’t possible: a team would have more wins than it needs to take the match.', bad_stat: 'One of those stats isn’t possible.',
  match_needs_winner: 'A match needs a winner.', match_was_played: 'That match has games, so it can’t go back to being unplayed. Replay it instead.', next_round_played: 'The next round has been played with the old result, so the winner can’t change.', bad_points: 'Points run from -100 to 100, with up to two decimals.',
  not_a_league_match: 'Exhibitions don’t count, so they can’t be changed.', season_paused: 'The season is paused. Continue it first.', not_a_test_season: 'That only works in a test season.', already_jumping: 'It’s already jumping. Give it a moment.', no_open_league: 'There’s no league waiting for owners. Create one on the Leagues page first.',
  run_is_on: 'The automatic run is moving this season. Pause or stop it first.', runs_not_here: 'Automatic runs only work on the site that runs on the match PC.', run_not_on: 'This run isn’t on.', bad_run_size: 'Choose 1 to 1,000 leagues.', bad_real_match: 'Choose matches from the list.',
  event_is_stuck: 'The next event didn’t finish, so the season stopped there.', unknown_user: 'Nobody has that handle. They need to have signed in once.', owner_has_team: 'That person already has a team in this league.', last_team: 'A league needs at least one team.', bad_waiver_place: 'Choose a place in the waiver order.',
  not_drafted_yet: 'This league hasn’t drafted yet.', bad_roster: 'Those rosters don’t fit this league.', fighter_on_two_rosters: 'Another team in this league has that fighter.', fighter_has_played: 'One of those fighters has played this week, so they can’t move until it ends.', bad_lineup: 'Those starters don’t fit this team.',
  pick_not_made: 'That pick hasn’t been made.', roster_has_changed: 'One of those teams has changed its roster since the draft. Edit the rosters instead.',
  bad_split: 'Use whole numbers of shares from 0 to 99.', window_closed: 'That vote has closed.', real_votes_stay: 'That’s fewer shares than real people have already voted there.', not_enough_voters: 'There aren’t enough test owners to split the vote that many ways.',
  unknown_owner: 'That owner isn’t in this season.', match_over: 'That match is over.', not_possible_now: 'The rules don’t allow that right now. The team may have no one to trade or claim, the trade deadline may have passed, or the vote may be closed.', not_guided: 'That only works in a guided test season.', bad_league_size: 'Leagues have 2 to 12 owners, and you can have up to 6 leagues.',
  primetime_needs_match: 'Choose which match gets its own time.', special_same_week: 'Choose a time in this week.', slot_not_clear: 'Another match is within an hour of that time. Choose a time with an hour free on each side.',
  bad_headliner: 'Choose a match in this week and a title up to 80 characters.',
  vote_applied: 'That vote’s result has already been used, so it can’t change any more.', bad_vote_choice: 'Choose from this vote’s options, and no more than it allows.', bad_vote_end: 'Choose a time after now and before the latest time shown.',
  trade_not_accepted: 'The other owner hasn’t accepted that trade.', trade_is_over: 'That trade is already over.', trade_not_completed: 'That trade hasn’t gone through.', claim_is_over: 'That claim has already been settled.', no_claims: 'No claims are waiting.',
  bad_extra_points: 'Use a number from -1000 to 1000.', bad_draft_order: 'The league has changed. Reload the page and set the order again.', league_has_moves: 'This league has trades or waiver claims already, so its draft can’t start over.',
  already_started: 'This draft has already started.', need_two_teams: 'A draft needs at least two teams.', fighter_unavailable: 'That fighter is taken.', draft_not_live: 'The draft isn’t running.',
  wrong_name: 'That isn’t the league’s name.', wrong_season_name: 'That isn’t the season’s name.', only_season: 'This is the only open season, so the site needs it. Open another one first.', season_played_out: 'This season was played to its end, so there is nothing to reopen.', bad_message: 'Messages use 1 to 1,000 characters.', season_started: 'Leagues are made before the season starts.', bad_name: 'League names use 1 to 40 characters.',
  ask_settled: 'Someone already answered that. Reload the page.', league_full: 'This league is full.', rosters_closed: 'The season is over.',
  cannot_undo: 'That can’t be undone.', already_undone: 'That was already undone.', changed_since: 'This was changed again later. Undo the later change first.',
};

async function change(...args: Parameters<typeof send>): Promise<Result> {
  const { error, code, said, data } = await send<{ id?: unknown }>(...args);
  revalidatePath('/', 'layout');
  return error ? { error: said ?? REFUSED[code ?? ''] ?? error } : { ok: true, ...(typeof data?.id === 'string' ? { id: data.id } : {}) };
}

/** Stores a picture and gives its address. Nothing shows it until the form is saved. */
export async function uploadPicture(form: FormData): Promise<{ url?: string; error?: string }> {
  const file = form.get('picture');
  if (!(file instanceof File) || !file.size) return { error: REFUSED.not_a_picture };
  const { data, error, code } = await sendPicture(await file.arrayBuffer());
  return data ? { url: data.url } : { error: REFUSED[code ?? ''] ?? error };
}

export async function saveFighter(fighter: string, edit: { level?: number; characterId?: string; swapWith?: string; nickname?: string; pictureUrl?: string }): Promise<Result> {
  const { swapWith, ...rest } = edit;
  if (Object.keys(rest).length) {
    const r = await change('PATCH', `/admin/fighters/${id(fighter)}`, rest);
    if (r.error || !swapWith) return r;
  }
  return change('POST', `/admin/fighters/${id(fighter)}/swap`, { with: swapWith });
}
export const saveHeadliner = async (season: string, week: number, value: { setId: string | null; title: string; holiday: boolean; primetimeAt?: string | null }) =>
  change('PATCH', `/admin/seasons/${id(season)}/weeks/${id(String(week))}/headliner`, value);
export const saveTeam = async (team: string, edit: object) => change('PATCH', `/admin/cpu-teams/${id(team)}`, edit);
export const saveRules = async (season: string, edit: Partial<EditorRules>) => change('PATCH', `/admin/seasons/${id(season)}/rules`, edit);
export const saveMatch = async (match: string, edit: object) => change('PATCH', `/admin/sets/${id(match)}`, edit);
export const addMatch = async (season: string, match: object) => change('POST', `/admin/seasons/${id(season)}/sets`, match);
export const cancelMatch = async (match: string) => change('POST', `/admin/sets/${id(match)}/void`);
export const replayMatch = async (match: string, scheduledAt: string) => change('POST', `/admin/sets/${id(match)}/replay`, { scheduledAt });
export const relockMatch = async (match: string) => change('POST', `/admin/sets/${id(match)}/relock`);
export const undoChange = async (entry: number) => change('POST', `/admin/changes/${Number(entry)}/undo`);

// The whole season
const season = (s: string) => `/admin/seasons/${id(s)}`;
export const saveSettings = async (s: string, edit: object) => change('PATCH', `${season(s)}/settings`, edit);
export const saveTeams = async (s: string, edit: object) => change('PATCH', `${season(s)}/teams`, edit);
export const saveSummons = async (s: string, edit: object) => change('PATCH', `${season(s)}/summons`, edit);
export const saveCalendar = async (s: string, edit: object) => change('PATCH', `${season(s)}/calendar`, edit);
export const saveScoring = async (s: string, edit: object) => change('PATCH', `${season(s)}/scoring`, edit);
export const saveDivisions = async (s: string, conferences: object[]) => change('PUT', `${season(s)}/divisions`, { conferences });
export const newLevels = async (s: string, how: object) => change('POST', `${season(s)}/levels`, how);
export const renameSeason = async (s: string, name: string) => change('PATCH', season(s), { name });
export const openSeason = async (s: string) => change('POST', `${season(s)}/open`);
export const seasonStep = async (s: string, step: 'hide' | 'end' | 'reopen') => change('POST', `${season(s)}/${step}`);
export async function deleteSeason(s: string, name: string): Promise<Result> {
  const r = await change('POST', `${season(s)}/delete`, { name: name.trim() }, 60_000); // a big test season takes a while
  const jar = await cookies();
  if (r.ok && jar.get(VIEW_COOKIE)?.value === s) jar.delete(VIEW_COOKIE); // this admin was looking at it
  return r;
}
export const pauseSeason = async (s: string, paused: boolean) => change('POST', `${season(s)}/pause`, { paused });
export const createSeason = async (input: object) => change('POST', '/admin/seasons/new', input);
export const savePreset = async (s: string, name: string) => change('POST', `${season(s)}/presets`, { name });
export const loadPreset = async (s: string, preset: string, what: object) => change('POST', `${season(s)}/presets/${id(preset)}/load`, what);
export const deletePreset = async (preset: string) => change('DELETE', `/admin/presets/${id(preset)}`);
export const saveResult = async (match: string, result: object) => change('PATCH', `/admin/sets/${id(match)}/result`, result);

// Test seasons
export async function jump(s: string, to: JumpTo): Promise<Result & { done?: boolean; happened?: Array<{ at: string; text: string }> }> {
  const { error, code, data } = await send<{ done: boolean; happened: Array<{ at: string; text: string }> }>('POST', `${season(s)}/test/jump`, { to });
  if (error || data?.done) revalidatePath('/', 'layout');
  return error ? { error: REFUSED[code ?? ''] ?? error } : data!;
}
const said = (error: string, code?: string): GuideResult => ({ error: REFUSED[code ?? ''] ?? error });
export async function guideLook(s: string): Promise<GuideResult> { return { view: await getGuide(s) }; }
/** One step of a guided season, and what it looks like afterwards. */
export async function guideStep(s: string, to: JumpTo, seconds?: number): Promise<GuideResult> {
  const { error, code, data } = await send<{ done: boolean }>('POST', `${season(s)}/test/jump`, { to, seconds });
  return { ...(error ? said(error, code) : { done: data!.done }), view: await getGuide(s) };
}
export async function steer(s: string, change: object): Promise<GuideResult> {
  const { error, code } = await send('POST', `${season(s)}/test/steer`, change);
  return { ...(error ? said(error, code) : {}), view: await getGuide(s) };
}
export interface RunResult extends Result { view?: RunView | null }
/** Starts, pauses or stops an automatic run, or just looks at it, and gives back how it is now. */
export async function run(s: string, to: 'look' | 'start' | 'pause' | 'stop'): Promise<RunResult> {
  const r = to === 'look' ? {} : await send('POST', `${season(s)}/run/${to}`);
  return { ...(r.error ? said(r.error, r.code) : {}), view: await getRun(s) };
}
export async function playForReal(s: string, setId: string, real: boolean): Promise<RunResult> {
  const { error, code } = await send('PATCH', `${season(s)}/run/real`, { setId, real });
  return { ...(error ? said(error, code) : {}), view: await getRun(s) };
}
export async function createRun(input: object): Promise<Result> {
  const made = await change('POST', '/admin/test-runs', input);
  if (!made.id) return made;
  const { error, code } = await send('POST', `${season(made.id)}/run/start`);
  return error ? { ...said(error, code), id: made.id } : made;
}
export const createGuided = async (input: object) => change('POST', '/admin/seasons/guided', input);
export const fillLeagues = async (s: string) => change('POST', `${season(s)}/test/owners`);
/** Shows one season across the whole site, to this admin only. Null goes back to the current one. */
export async function viewSeason(s: string | null): Promise<Result> {
  const jar = await cookies();
  if (s) jar.set(VIEW_COOKIE, s, { httpOnly: true, sameSite: 'lax', path: '/' }); else jar.delete(VIEW_COOKIE);
  revalidatePath('/', 'layout');
  return { ok: true };
}

// Fantasy leagues
export const saveLeague = async (league: string, edit: object) => change('PATCH', `/admin/leagues/${id(league)}`, edit);
export const addLeagueTeam = async (league: string, team: object) => change('POST', `/admin/leagues/${id(league)}/teams`, team);
export const saveLeagueTeam = async (team: string, edit: object) => change('PATCH', `/admin/fantasy-teams/${id(team)}`, edit);
export const removeLeagueTeam = async (team: string) => change('DELETE', `/admin/fantasy-teams/${id(team)}`);
export const saveRosters = async (league: string, rosters: Record<string, string[]>) => change('PUT', `/admin/leagues/${id(league)}/rosters`, { rosters });
export const saveLineup = async (team: string, week: number, starters: string[]) => change('PUT', `/admin/fantasy-teams/${id(team)}/lineups/${Number(week)}`, { starters });
export const savePick = async (pick: string, fighterId: string) => change('PATCH', `/admin/draft-picks/${id(pick)}`, { fighterId });
export const pauseDraft = async (league: string, paused: boolean) => change('POST', `/admin/leagues/${id(league)}/draft/pause`, { paused });
export const saveMatchup = async (matchup: string, edit: object) => change('PATCH', `/admin/matchups/${id(matchup)}`, edit);

// Stepping in: votes, trades, waivers, drafts and chat
export const decideVote = async (question: string, optionIds: string[] | null) => change('PUT', `/admin/votes/${id(question)}/result`, { optionIds });
export const timeVote = async (vote: string, how: { close: true } | { closesAt: string }) => change('PATCH', `/admin/vote-windows/${id(vote)}`, how);
export const ruleOnTrade = async (trade: string, action: 'finish' | 'block' | 'reverse') => change('POST', `/admin/trades/${id(trade)}`, { action });
export const ruleOnClaim = async (claim: string, action: 'approve' | 'cancel') => change('POST', `/admin/waiver-claims/${id(claim)}`, { action });
export const waiversNow = async (league: string) => change('POST', `/admin/leagues/${id(league)}/waivers`);
export const adjustPoints = async (team: string, week: number, points: number) => change('PUT', `/admin/fantasy-teams/${id(team)}/adjustments/${Number(week)}`, { points });
export const runDraft = async (league: string, step: object) => change('POST', `/admin/leagues/${id(league)}/draft`, step);
export const makeLeague = async (s: string, league: object) => change('POST', `${season(s)}/leagues`, league);
export const deleteLeague = async (league: string, name: string) => change('POST', `/admin/leagues/${id(league)}/delete`, { name });
export const answerAsk = async (ask: string, letIn: boolean) => change('POST', `/admin/league-asks/${id(ask)}`, { letIn });
export const undoManagerTrade = async (trade: string) => change('POST', `/admin/manager-trades/${id(trade)}/undo`);
export const newInvite = async (league: string) => change('POST', `/admin/leagues/${id(league)}/invite`);
export const tellLeague = async (league: string, body: string) => change('POST', `/admin/leagues/${id(league)}/messages`, { body });
export const setAiOwner = async (owner: string, edit: object) => change('PUT', `/admin/ai-owners/${id(owner)}`, edit);
export const hideAiLine = async (line: string) => change('DELETE', `/admin/ai-lines/${id(line)}`);
/** The key is shown once and kept nowhere. */
export async function keyForClaude(owner: string): Promise<{ key?: string; error?: string }> {
  const { data, error, code, said } = await send<{ key: string }>('POST', `/admin/ai-owners/${id(owner)}/keys`, {});
  return data?.key ? { key: data.key } : { error: said ?? REFUSED[code ?? ''] ?? error ?? 'No key was made.' };
}
export const deleteMessage = async (message: string) => change('DELETE', `/admin/messages/${id(message)}`);

// People
export const saveUser = async (user: string, edit: object) => change('PATCH', `/admin/users/${id(user)}`, edit);
export const saveLook = async (edit: object) => change('PUT', '/admin/look', edit);
export const saveAnnouncement = async (edit: object) => change('PUT', '/admin/announcement', edit);
