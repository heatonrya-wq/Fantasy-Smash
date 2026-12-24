'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { send } from '../../lib/api';

// The API decides who may do what. These only pass the change on and say what happened.
export interface Result { ok?: boolean; error?: string; /** The league they asked to join. An admin has to let them in. */ asked?: string }
const id = encodeURIComponent;
const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

async function change(...args: Parameters<typeof send>): Promise<Result> {
  const { error } = await send(...args);
  revalidatePath('/', 'layout');
  return error ? { error } : { ok: true };
}

export async function createLeague(_: Result, form: FormData): Promise<Result> {
  const { data, error } = await send<{ id: string }>('POST', '/v1/leagues', {
    seasonId: text(form, 'seasonId'), name: text(form, 'name'), teamName: text(form, 'teamName'), visibility: text(form, 'visibility'),
    maxTeams: Number(form.get('maxTeams')), draftAt: text(form, 'draftAt') || undefined,
  });
  if (!data) return { error };
  revalidatePath('/', 'layout');
  redirect(`/leagues/${data.id}`);
}

/** Joins by invite code, or straight into a public league. */
export async function joinLeague(_: Result, form: FormData): Promise<Result> {
  const league = text(form, 'leagueId'), teamName = text(form, 'teamName');
  const { data, error } = league
    ? await send<{ league_id: string; waiting?: boolean; league?: string }>('POST', `/v1/leagues/${id(league)}/join`, { teamName })
    : await send<{ league_id: string; waiting?: boolean; league?: string }>('POST', '/v1/leagues/join-by-code', { teamName, inviteCode: text(form, 'code').toLowerCase() });
  if (!data) return { error };
  revalidatePath('/', 'layout');
  if (data.waiting) return { ok: true, asked: data.league };
  redirect(`/leagues/${data.league_id}`);
}

export async function updateLeague(league: string, _: Result, form: FormData) {
  return change('PATCH', `/v1/leagues/${id(league)}`, {
    name: text(form, 'name'), visibility: text(form, 'visibility'), maxTeams: Number(form.get('maxTeams')), draftAt: text(form, 'draftAt') || null,
  });
}
export const startDraft = async (league: string) => change('POST', `/v1/leagues/${id(league)}/draft/start`);
export const removeTeam = async (league: string, team: string) => change('DELETE', `/v1/leagues/${id(league)}/teams/${id(team)}`);
/** Changes during a draft. The page asks for the draft again right after (components/draft-live.tsx), so nothing else has to load again. */
async function inDraft(...args: Parameters<typeof send>): Promise<Result> {
  const { error } = await send(...args);
  return error ? { error } : { ok: true };
}
export const pickFighter = async (league: string, fighter: string) => inDraft('POST', `/v1/leagues/${id(league)}/draft/picks`, { fighterId: fighter });
export const saveQueue = async (team: string, fighterIds: string[]) => inDraft('PUT', `/v1/fantasy-teams/${id(team)}/draft-queue`, { fighterIds });
export const sayInDraft = async (league: string, body: string) => (await inDraft('POST', `/v1/leagues/${id(league)}/messages`, { body })).error ?? null;
export const saveLineup = async (team: string, week: number, starters: string[]) => change('PUT', `/v1/fantasy-teams/${id(team)}/lineups/${Number(week)}`, { starters });
