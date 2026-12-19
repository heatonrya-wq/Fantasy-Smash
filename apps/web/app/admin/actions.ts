'use server';
import { revalidatePath } from 'next/cache';
import { send } from '../../lib/api';
import type { EditorRules } from '../../lib/types';

// The API checks that the caller is an admin and that Melee can run the result. These pass the change on and say what happened.
export interface Result { ok?: boolean; error?: string }
const id = encodeURIComponent;

const REFUSED: Record<string, string> = {
  admin_only: 'Only admins can do that.', not_found: 'That’s no longer there. Reload the page.', conflict: 'That clashes with another change. Reload the page.',
  season_over: 'This season is over.', week_final: 'That week is final, so its matches can’t change here.',
  bad_level: 'Levels run from 1 to 9.', bad_character: 'Choose a character from the list.', bad_fighter: 'Choose a fighter from the list.', same_team: 'Those two are already partners.',
  character_has_played: 'One of these two fighters has already played this season. Swap their teams and levels instead, so past results stay right.',
  bad_team_name: 'Team names use 1 to 40 characters.', team_name_taken: 'Another team has that name or short name.', bad_short_name: 'Short names use 2 to 4 letters or numbers.',
  bad_color: 'Choose a color.', bad_logo: 'The logo must be a web address that starts with https://.', bad_division: 'Choose a division from the list.',
  divisions_final: 'The playoffs have started, so divisions can’t change.', division_too_small: 'That would leave too few teams there to fill the playoffs.',
  bad_stages: 'Choose at least one stage, each only once.', bad_items: 'Choose each item only once.',
  bad_rule: 'One of those values is out of range.', bad_chemistry: 'Use whole numbers from 0 to 50. Full chemistry can’t come before half.',
  match_started: 'That match has started, so it keeps its settings.', match_cancelled: 'That match was cancelled.', not_locked: 'That match isn’t locked.', not_played_yet: 'That match hasn’t been played.',
  bad_time: 'Choose a time.', time_too_soon: 'Choose a later time. Settings lock just before a match starts.', outside_season: 'That’s outside the season.',
  regular_weeks_only: 'Choose a time in the regular season.', playoff_week_fixed: 'A playoff match has to stay in its own week.', same_week_only: 'The replay has to be in the same week.',
  bad_teams: 'Choose two different teams.', team_busy: 'One of those teams already has a match at that time.', not_in_bracket: 'Only teams in the bracket can play in the playoffs.',
  playoff_needs_winner: 'A playoff match needs a winner, so it can’t be cancelled. Replay it instead.',
  cannot_undo: 'That can’t be undone.', already_undone: 'That was already undone.', changed_since: 'This was changed again later. Undo the later change first.',
};

async function change(...args: Parameters<typeof send>): Promise<Result> {
  const { error, code } = await send(...args);
  revalidatePath('/', 'layout');
  return error ? { error: REFUSED[code ?? ''] ?? error } : { ok: true };
}

export async function saveFighter(fighter: string, edit: { level?: number; characterId?: string; swapWith?: string }): Promise<Result> {
  const { swapWith, ...rest } = edit;
  if (Object.keys(rest).length) {
    const r = await change('PATCH', `/admin/fighters/${id(fighter)}`, rest);
    if (r.error || !swapWith) return r;
  }
  return change('POST', `/admin/fighters/${id(fighter)}/swap`, { with: swapWith });
}
export const saveTeam = async (team: string, edit: object) => change('PATCH', `/admin/cpu-teams/${id(team)}`, edit);
export const saveRules = async (season: string, edit: Partial<EditorRules>) => change('PATCH', `/admin/seasons/${id(season)}/rules`, edit);
export const saveMatch = async (match: string, edit: object) => change('PATCH', `/admin/sets/${id(match)}`, edit);
export const addMatch = async (season: string, match: object) => change('POST', `/admin/seasons/${id(season)}/sets`, match);
export const cancelMatch = async (match: string) => change('POST', `/admin/sets/${id(match)}/void`);
export const replayMatch = async (match: string, scheduledAt: string) => change('POST', `/admin/sets/${id(match)}/replay`, { scheduledAt });
export const relockMatch = async (match: string) => change('POST', `/admin/sets/${id(match)}/relock`);
export const undoChange = async (entry: number) => change('POST', `/admin/changes/${Number(entry)}/undo`);
