// Pictures admins upload. A picture never changes: a new one gets a new address, so browsers can keep it for good.

import { createHash } from 'node:crypto';
import { HttpError, maybe, one, type Db } from '../db.js';
import type { Editor } from './admin.js';

export const MAX_PICTURE = 900_000;

/** What the bytes are. The name and type a browser sends can be wrong, and an SVG can carry a script, so only these four pass. */
export function pictureType(b: Buffer): string | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return 'image/gif';
  return null;
}

/** An address a logo or picture can have: one uploaded here, or a secure one elsewhere. */
export const isPictureUrl = (v: unknown) => typeof v === 'string' && v.length <= 1000 && (/^\/pictures\/[0-9a-f-]{36}$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v));

export async function savePicture(db: Db, by: Editor, bytes: unknown) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new HttpError(400, 'not_a_picture');
  if (bytes.length > MAX_PICTURE) throw new HttpError(413, 'picture_too_big');
  const type = pictureType(bytes);
  if (!type) throw new HttpError(400, 'not_a_picture');
  const { id } = await one(db, `insert into pictures (sha256, type, bytes, created_by, created_at) values ($1,$2,$3,$4,$5)
    on conflict (sha256) do update set sha256 = excluded.sha256 returning id`, [createHash('sha256').update(bytes).digest('hex'), type, bytes, by.id, by.now]);
  return { url: `/pictures/${id}` };
}

export async function picture(db: Db, id: string): Promise<{ type: string; bytes: Buffer }> {
  const found = await maybe(db, 'select type, bytes from pictures where id = $1', [id]);
  if (!found) throw new HttpError(404, 'not_found');
  return found as { type: string; bytes: Buffer };
}
