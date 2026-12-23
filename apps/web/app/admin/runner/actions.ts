'use server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { API_ADDRESS, send } from '../../../lib/api';

/** A code holding the site's addresses and the PC's token, read by tools/control/connection.py. The API checks that the caller is an admin. */
export async function makeCode(name: string): Promise<{ code?: string; error?: string }> {
  const { data, error } = await send<{ token: string }>('POST', '/admin/runners/connection', {name});
  revalidatePath('/admin/runner');
  if (!data) return { error };
  const h = await headers(), host = h.get('x-forwarded-host') ?? h.get('host') ?? '';
  const scheme = h.get('x-forwarded-proto')?.split(',')[0] ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https');
  return { code: `fs1.${Buffer.from(JSON.stringify({ api: API_ADDRESS, web: `${scheme}://${host}`, token: data.token })).toString('base64url')}` };
}

export async function savePriority(id: string, priority: number) {
  const { error } = await send('PATCH', `/admin/runners/${encodeURIComponent(id)}/priority`, {priority});
  revalidatePath('/admin/runner');
  return error;
}

const REFUSED: Record<string, string> = {
  pc_not_listening: 'That PC isn’t answering. Open the Fantasy Smash app on it.', bad_order: 'That isn’t possible. Check the screen and video choices.', bad_teams: 'Choose two different teams.',
  bad_video: 'That isn’t a link to a YouTube video.', bad_delay: 'The delay is 0 to 120 seconds.', bad_stream_key: 'That doesn’t look like a stream key. Copy it again from YouTube Studio.',
  bad_youtube_settings: 'Choose 1 hour to 14 days.', bad_pc_name: 'Names start with a letter or number and use up to 40 characters.', pc_name_taken: 'Another PC has that name.',
  pc_still_playing: 'A PC is still playing that match.', not_waiting_to_play: 'Only a match that is locked or being played can be retried.', not_a_league_match: 'Only league matches can be retried.',
};
async function change(...args: Parameters<typeof send>) {
  const { error, code } = await send(...args);
  revalidatePath('/admin/runner');
  return { code, error: error && (REFUSED[code ?? ''] ?? error) };
}
const at = (pc: string) => `/admin/runners/${encodeURIComponent(pc)}`;
export const orderPc = async (pc: string, order: object) => (await change('POST', `${at(pc)}/orders`, order)).error;
export const renamePc = async (pc: string, name: string) => (await change('PATCH', at(pc), { name })).error;
export const removePc = async (pc: string) => (await change('DELETE', at(pc))).error;
export const saveVideo = async (link: string | null, delay: number) => (await change('PUT', '/admin/video', { link, delay })).error;
export const saveYoutube = async (on: boolean, hoursBefore: number) => (await change('PUT', '/admin/youtube', { on, hoursBefore })).error;
export const retryMatch = async (set: string, takeBack: boolean) => change('POST', `/admin/sets/${encodeURIComponent(set)}/retry`, { takeBack });
