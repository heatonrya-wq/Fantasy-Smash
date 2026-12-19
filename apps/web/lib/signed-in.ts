import { notFound, redirect } from 'next/navigation';
import { getMe } from './api';
import { AUTH_ON } from './auth';

/** For pages that need an account. Visitors sign in and come back to `path`. */
export async function signedIn(path: string) {
  if (!AUTH_ON) notFound();
  const me = await getMe();
  if (me === 'signed-out') redirect(`/sign-in?redirect_url=${encodeURIComponent(path)}`);
  if (typeof me === 'string') redirect('/account'); // says what is wrong with the account
  return me;
}
