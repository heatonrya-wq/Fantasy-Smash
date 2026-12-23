'use server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { getSeasons, PICK_COOKIE, VIEW_COOKIE } from '../lib/api';

/** Shows another season across the whole site, for this visitor. An admin's test season shows as it does from the admin page. */
export async function pickSeason(id: string) {
  const jar = await cookies();
  if ((await getSeasons()).find(s => s.id === id)?.test) jar.set(VIEW_COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/' });
  else {
    jar.delete(VIEW_COOKIE); // or it would still show the season an admin looked at
    jar.set(PICK_COOKIE, id, { sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 180 });
  }
  revalidatePath('/', 'layout');
}
