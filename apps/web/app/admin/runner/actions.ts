'use server';
import { headers } from 'next/headers';
import { API_ADDRESS, send } from '../../../lib/api';

/** A code holding the site's addresses and the PC's token, read by tools/control/connection.py. The API checks that the caller is an admin. */
export async function makeCode(): Promise<{ code?: string; error?: string }> {
  const { data, error } = await send<{ token: string }>('POST', '/admin/runners/connection');
  if (!data) return { error };
  const h = await headers(), host = h.get('x-forwarded-host') ?? h.get('host') ?? '';
  const scheme = h.get('x-forwarded-proto')?.split(',')[0] ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https');
  return { code: `fs1.${Buffer.from(JSON.stringify({ api: API_ADDRESS, web: `${scheme}://${host}`, token: data.token })).toString('base64url')}` };
}
