'use server';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';
import { send } from '../../lib/api';
import { AUTH_ON } from '../../lib/auth';

export interface FormState { ok?: boolean; error?: string }
const MAX_AVATAR = 900_000; // Next.js limits a form post to 1 MB

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const { userId } = AUTH_ON ? await auth() : { userId: null };
  if (!userId) return { error: 'Your session has ended. Sign in again.' };
  const change: Record<string, string> = { handle: String(form.get('handle') ?? ''), displayName: String(form.get('displayName') ?? '') };
  // Save the names first, so a handle that is taken doesn't leave a new picture behind.
  const names = await send('PATCH', '/v1/me', change);
  if (names.error) return { error: names.error };
  const file = form.get('avatar');
  if (file instanceof File && file.size) {
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) return { error: 'Your name was saved, but the picture must be a PNG, JPEG, WebP or GIF.' };
    if (file.size > MAX_AVATAR) return { error: 'Your name was saved, but the picture must be under 900 KB.' };
    try {
      const { imageUrl } = await (await clerkClient()).users.updateUserProfileImage(userId, { file });
      const { error } = await send('PATCH', '/v1/me', { avatarUrl: imageUrl });
      if (error) return { error };
    } catch {
      return { error: 'Your name was saved, but the picture couldn’t be uploaded. Try again.' };
    }
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}
