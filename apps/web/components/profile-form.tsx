'use client';
import { useActionState } from 'react';
import { updateProfile, type FormState } from '../app/account/actions';

export function ProfileForm({ handle, displayName, avatarUrl }: { handle: string; displayName: string; avatarUrl: string | null }) {
  const [state, save, saving] = useActionState<FormState, FormData>(updateProfile, {});
  return (
    <form className="card profile" action={save}>
      <label>Picture<span className="row">{avatarUrl && <img src={avatarUrl} alt="" width={56} height={56} />}<input type="file" name="avatar" accept="image/png,image/jpeg,image/webp,image/gif" /></span></label>
      <label>Display name<input key={displayName} name="displayName" defaultValue={displayName} required maxLength={40} /></label>
      <label>Handle<input key={handle} name="handle" defaultValue={handle} required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" autoCapitalize="none" spellCheck={false} aria-describedby="handle-help" /></label>
      <span id="handle-help" className="small muted">3 to 20 letters, numbers or underscores. Other owners see this.</span>
      <button disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      <p role="status" className={state.error ? 'bad' : ''}>{state.error ?? (state.ok ? 'Saved.' : '')}</p>
    </form>
  );
}
