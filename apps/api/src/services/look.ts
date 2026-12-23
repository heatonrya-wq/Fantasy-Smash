import { HttpError, maybe, type Db } from '../db.js';
import { ALWAYS_SHOWN, colorProblem, HOME_PARTS, MENU, SITE_DESCRIPTION, SITE_NAME, STANDARD_COLORS, type Look } from '../domain/look.js';
import { record, type Change, type Editor } from './admin.js';
import { isPictureUrl } from './pictures.js';

export const look = async (db: Db): Promise<Look> => (await maybe(db, `select value from site_settings where key = 'look'`))?.value ?? {};

const bad = (code = 'bad_setting'): never => { throw new HttpError(400, code); };
const text = (v: unknown, max: number): string => {
  if (typeof v !== 'string') return bad();
  const t = v.trim().replace(/\s+/g, ' ');
  return t.length <= max ? t : bad('bad_name');
};
const list = (v: unknown, known: Record<string, string>): string[] =>
  (Array.isArray(v) && v.every(x => typeof x === 'string' && Object.hasOwn(known, x)) && new Set(v).size === v.length ? v : bad());

/** Saves the whole look. Anything empty or missing goes back to the standard one, so {} resets everything. */
export async function setLook(db: Db, by: Editor, input: any): Promise<Change> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad();
  const next: Look = {}, name = text(input.name ?? '', 30), description = text(input.description ?? '', 200);
  if (name && name !== SITE_NAME) next.name = name;
  if (description && description !== SITE_DESCRIPTION) next.description = description;
  if (input.logoUrl) next.logoUrl = isPictureUrl(input.logoUrl) ? input.logoUrl : bad('bad_logo');
  for (const k of ['accent', 'background', 'panel'] as const) {
    if (!input[k]) continue;
    if (typeof input[k] !== 'string' || !/^#[0-9a-f]{6}$/i.test(input[k])) bad('bad_color');
    if (input[k].toLowerCase() !== STANDARD_COLORS[k]) next[k] = input[k].toLowerCase();
  }
  if (colorProblem(next)) bad('hard_to_read');
  const labels: Record<string, string> = {};
  for (const [path, label] of Object.entries(input.labels ?? {})) {
    if (!Object.hasOwn(MENU, path)) bad();
    const t = text(label, 20);
    if (t && t !== MENU[path]) labels[path] = t;
  }
  if (Object.keys(labels).length) next.labels = labels;
  const hidden = list(input.hidden ?? [], MENU);
  if (hidden.some(p => ALWAYS_SHOWN.includes(p))) bad();
  if (hidden.length) next.hidden = [...hidden].sort();
  if (input.home) {
    const home = list(input.home, HOME_PARTS);
    if (!home.length) bad('empty_home');
    if (home.join() !== Object.keys(HOME_PARTS).join()) next.home = home;
  }
  const old = await look(db);
  await db.query(`insert into site_settings values ('look', $1) on conflict (key) do update set value = excluded.value`, [next]);
  return record(db, by, null, 'site.look', 'site_settings', null, old, next);
}
