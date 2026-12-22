'use client';
import { useState } from 'react';
import { uploadPicture } from '../app/admin/actions';

const LONGEST = 512, MAX = 900_000;

/** A smaller copy, so a photo straight from a phone fits. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file), scale = Math.min(1, LONGEST / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const as = (type: string) => new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.9));
  const small = await as('image/webp') ?? await as('image/png');
  if (!small || small.size > MAX) throw new Error('too big');
  return small;
}

/** Chooses a picture from this device and uploads it. The form saves its address with everything else. */
export function PictureField({ label, value, onChange }: { label: string; value: string; onChange: (url: string) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const choose = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    try {
      const form = new FormData();
      form.set('picture', await shrink(file), 'picture');
      const r = await uploadPicture(form);
      if (r.url) onChange(r.url); else setError(r.error ?? 'That didn’t upload. Try again.');
    } catch { setError('That file can’t be used. Choose a PNG, JPEG, WebP or GIF picture.'); }
    input.value = ''; // so the same file can be chosen again
    setBusy(false);
  };
  return (
    <div className="picture-field">
      <label>{label}<span className="row">{value && <img src={value} alt="" width={56} height={56} />}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={x => choose(x.currentTarget)} /></span></label>
      {value && <button type="button" disabled={busy} onClick={() => onChange('')}>Remove picture</button>}
      <span role="status" className={error ? 'bad' : 'small muted'}>{error || (busy ? 'Uploading…' : '')}</span>
    </div>
  );
}
