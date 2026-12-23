// The YouTube video of the matches. Anyone with an unlisted link can watch, so its ID only goes to people who are in a league.

import { HttpError, maybe, type Db } from '../db.js';

const MAX_DELAY = 120, EXPIRES_MS = 12 * 60 * 60_000; // YouTube's own limit for one broadcast, in case the PC never says it ended
type Saved = { id: string; delay: number; at: string; hand?: true };

export function videos() {
  let saved: Saved | null | undefined; // undefined until it is read
  const known = (now: Date) => (saved && now.getTime() - Date.parse(saved.at) < EXPIRES_MS ? saved : null);
  const current = async (db: Db, now: Date) => {
    if (saved === undefined) saved = (await maybe(db, `select value from site_settings where key = 'video'`))?.value ?? null;
    return known(now);
  };
  return {
    /** What everyone may know: that there is a video, when it was set, and how many seconds it is behind the game. */
    async about(db: Db, now: Date) {
      const v = await current(db, now);
      return v && { delay: v.delay, since: v.at };
    },
    /** The video itself, for admins only. */
    async saved(db: Db, now: Date) {
      const v = await current(db, now);
      return v && { id: v.id, delay: v.delay };
    },
    /** Seconds the video is behind. Only right after `about` was asked once. */
    delay: (now: Date) => known(now)?.delay ?? 0,

    /** Whether an admin pasted the link that is on now. */
    byHand: async (db: Db, now: Date) => !!(await current(db, now))?.hand,

    async set(db: Db, input: any, now: Date, hand = false) {
      const id = input?.videoId ?? null, delay = input?.delay ?? 0;
      if (id !== null && !(typeof id === 'string' && /^[\w-]{11}$/.test(id))) throw new HttpError(400, 'bad_video');
      if (!Number.isInteger(delay) || delay < 0 || delay > MAX_DELAY) throw new HttpError(400, 'bad_delay');
      const value: Saved | null = id && { id, delay, at: now.toISOString(), ...(hand && { hand }) };
      if (value) await db.query(`insert into site_settings values ('video', $1) on conflict (key) do update set value = excluded.value`, [value]);
      else await db.query(`delete from site_settings where key = 'video'`);
      saved = value;
      return { ok: true };
    },

    /** The video's ID, for admins and anyone with a team in a league of a season that is open. */
    async watch(db: Db, user: any, now: Date) {
      const member = user.is_admin || await maybe(db, `select 1 from fantasy_teams t join leagues l on l.id = t.league_id join seasons s on s.id = l.season_id
        where t.user_id = $1 and s.phase <> 'complete' and s.test_now is null limit 1`, [user.id]);
      if (!member) throw new HttpError(403, 'not_in_a_league');
      const v = await current(db, now);
      return { id: v?.id ?? null };
    },
  };
}
