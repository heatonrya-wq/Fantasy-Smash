'use server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { PICK_COOKIE } from '../lib/api';

/** Shows another season that is on at the same time (Melee or Smash Remix) across the whole site, for this visitor. */
export async function pickSeason(id: string) {
  (await cookies()).set(PICK_COOKIE, id, { sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 180 });
  revalidatePath('/', 'layout');
}
