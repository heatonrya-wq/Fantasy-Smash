// What admins ask a match PC to do from the website. The PC asks for its orders every few seconds and says how it is doing,
// so nothing has to reach into the PC. An order nobody picked up in time is dropped: an old click must never start a stream.

import { HttpError, many, maybe, one, type Db } from '../db.js';
import { record, type Editor } from './admin.js';
import { lock } from './matchPcs.js';
import { queueSetJob } from './runner.js';

const EXPIRES_MS = 2 * 60_000, MAX_STATE = 20_000, MAX_DELAY = 120, STALE_MS = 2 * 60_000;
const GAMES = ['melee', 'ssb64', 'smash-remix', 'brawl', 'smash4', 'smash4-3ds', 'ultimate'];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const bad = (what: string): never => { throw new HttpError(400, 'bad_order', what); };
const flag = (v: unknown, what: string) => (v === undefined ? false : typeof v === 'boolean' ? v : bad(what));
const id = (v: unknown, what: string) => (typeof v === 'string' && UUID.test(v) ? v : bad(what));
const within = (v: unknown, lo: number, hi: number, what: string) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : bad(what));
/** Where the game shows and whether there is video, as in the app on the PC. */
const showing = (i: any) => {
  const screen = typeof i.screen === 'string' && i.screen.length > 0 && i.screen.length <= 200 ? i.screen as string : bad('screen');
  const out = { screen, stream: flag(i.stream, 'stream'), record: flag(i.record, 'record') };
  if (screen === 'hidden' && (out.stream || out.record)) bad('a hidden match has no video');
  if (screen === 'offscreen' && !out.stream && !out.record) bad('off screen needs video');
  return out;
};

/** The YouTube ID in a link, or the ID itself. The PC does the same for links typed there. */
export function videoId(v: unknown): string {
  const text = typeof v === 'string' ? v.trim() : '';
  if (/^[\w-]{11}$/.test(text)) return text;
  try {
    const url = new URL(text.includes('//') ? text : `https://${text}`), host = url.hostname.replace(/^(www|m)\./, ''), path = url.pathname.split('/').filter(Boolean);
    const found = host === 'youtu.be' ? path[0]
      : host === 'studio.youtube.com' && path[0] === 'video' ? path[1]
      : ['youtube.com', 'youtube-nocookie.com'].includes(host) ? (['live', 'embed'].includes(path[0]!) ? path[1] : url.searchParams.get('v')) : null;
    if (found && /^[\w-]{11}$/.test(found)) return found;
  } catch { /* not a link */ }
  throw new HttpError(400, 'bad_video');
}

const KINDS: Record<string, (input: any) => object> = {
  league: showing,
  stop: i => ({ now: flag(i.now, 'now') }),
  practice: i => {
    const home = id(i.home, 'home'), away = id(i.away, 'away');
    if (home === away) throw new HttpError(400, 'bad_teams');
    return { ...showing(i), home, away };
  },
  rehearsal: i => ({ ...showing(i), season: id(i.season, 'season') }),
  next: () => ({}),
  settings: i => {
    const out: any = {};
    if (i.video !== undefined) out.video = videoId(i.video);
    if (i.delay !== undefined) out.delay = Number.isInteger(i.delay) ? within(i.delay, 0, MAX_DELAY, 'delay') : bad('delay');
    if (i.musicVolume !== undefined) out.musicVolume = within(i.musicVolume, 0, 1, 'musicVolume');
    if (i.loudness !== undefined) {
      if (typeof i.loudness !== 'object' || !i.loudness || Object.keys(i.loudness).some(g => !GAMES.includes(g))) bad('loudness');
      out.loudness = Object.fromEntries(Object.entries(i.loudness).map(([g, v]) => [g, within(v, 0, 20, 'loudness')]));
    }
    return out;
  },
};

export function pcOrders() {
  // Stream keys wait here, in memory only, so they are never in the database, a backup or the history.
  const keys = new Map<string, { key: string; until: number }>();

  return {
    async give(db: Db, by: Editor, runnerId: string, input: any) {
      const check = Object.hasOwn(KINDS, String(input?.kind)) ? KINDS[input.kind]! : bad('kind');
      const pc = await one(db, 'select id, pc_state_at from runners where id::text = $1 and pc_priority is not null for update', [runnerId]);
      if (!pc.pc_state_at || by.now.getTime() - pc.pc_state_at.getTime() > STALE_MS) throw new HttpError(409, 'pc_not_listening');
      const data: any = check(input);
      let key: string | null = null;
      if (input.kind === 'settings' && input.key) {
        key = typeof input.key === 'string' ? input.key.trim() : '';
        if (!/^[\w-]{8,100}$/.test(key!)) throw new HttpError(400, 'bad_stream_key');
        data.newKey = true;
      }
      if (input.kind === 'settings' && !Object.keys(data).length) bad('nothing to save');
      const order = await one(db, `insert into pc_orders (runner_id, kind, data, by_user, created_at) values ($1,$2,$3,$4,$5) returning id`, [pc.id, input.kind, data, by.id, by.now]);
      if (key) keys.set(String(order.id), { key, until: by.now.getTime() + EXPIRES_MS });
      await record(db, by, null, 'pc.order', 'runner', pc.id, {}, { kind: input.kind, ...data });
      return { ok: true };
    },

    /** The PC says how it is and what came of earlier orders, and gets the new ones, oldest first. */
    async collect(db: Db, runner: any, input: any, now: Date) {
      if (runner.pc_priority == null) throw new HttpError(403, 'not_a_match_pc');
      const state = input?.state && typeof input.state === 'object' && !Array.isArray(input.state) ? input.state : {};
      if (JSON.stringify(state).length > MAX_STATE) throw new HttpError(413, 'too_large');
      await db.query('update runners set pc_state = $2, pc_state_at = $3 where id = $1', [runner.id, state, now]);
      for (const d of Array.isArray(input?.done) ? input.done.slice(0, 50) : []) {
        if (!Number.isSafeInteger(d?.id)) continue;
        await db.query('update pc_orders set done_at = $3, error = $4 where id = $1 and runner_id = $2 and taken_at is not null and done_at is null',
          [d.id, runner.id, now, typeof d.error === 'string' && d.error ? d.error.slice(0, 300) : null]);
      }
      for (const [k, v] of keys) if (v.until <= now.getTime()) keys.delete(k);
      const taken = await many(db, `update pc_orders set taken_at = $2 where runner_id = $1 and taken_at is null and created_at > $3 returning id, kind, data`,
        [runner.id, now, new Date(now.getTime() - EXPIRES_MS)]);
      return { orders: taken.sort((a, b) => Number(a.id) - Number(b.id)).map(({ id, kind, data: { newKey, ...data } }) => {
        const key = keys.get(String(id))?.key;
        keys.delete(String(id));
        // The website restarted in between: say so instead of quietly keeping the old key.
        return { id: Number(id), kind, data: newKey ? { ...data, ...(key ? { key } : { keyLost: true }) } : data };
      }) };
    },
  };
}

/** For the Match PC page: what each PC said last, and its latest orders. */
export async function pcReports(db: Db, now: Date) {
  const pcs = await many(db, 'select id, pc_state, pc_state_at from runners where pc_priority is not null');
  const orders = await many(db, `select o.*, u.handle from (select *, row_number() over (partition by runner_id order by id desc) n from pc_orders) o
    left join users u on u.id = o.by_user where o.n <= 5 order by o.id desc`);
  return Object.fromEntries(pcs.map(pc => [pc.id, {
    listening: !!pc.pc_state_at && now.getTime() - pc.pc_state_at.getTime() <= STALE_MS, state: pc.pc_state ?? {},
    orders: orders.filter(o => o.runner_id === pc.id).map(o => ({
      id: Number(o.id), kind: o.kind, by: o.handle, at: o.created_at, error: o.error,
      status: o.done_at ? (o.error ? 'failed' : 'done') : o.taken_at ? 'sent' : now.getTime() - o.created_at.getTime() > EXPIRES_MS ? 'expired' : 'waiting',
    })),
  }]));
}

/** A new name for a PC. */
export async function renamePc(db: Db, by: Editor, pcId: string, input: unknown) {
  const name = typeof input === 'string' ? input.trim() : '';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,39}$/u.test(name)) throw new HttpError(400, 'bad_pc_name');
  const pc = await one(db, 'select id, name from runners where id::text = $1 and pc_priority is not null for update', [pcId]);
  if (await maybe(db, 'select 1 from runners where name = $1 and id <> $2', [name, pc.id])) throw new HttpError(409, 'pc_name_taken');
  await db.query('update runners set name = $2 where id = $1', [pc.id, name]);
  await record(db, by, null, 'pc.rename', 'runner', pc.id, { name: pc.name }, { name });
  return { ok: true };
}

/** Its code stops working at once and its match goes back in the queue. The row stays, because old matches point at it. */
export async function removePc(db: Db, by: Editor, pcId: string) {
  await lock(db);
  const pc = await one(db, 'select id, name from runners where id::text = $1 and pc_priority is not null for update', [pcId]);
  await db.query(`update sets set status = 'void' where status <> 'complete' and id in
    (select set_id from runner_jobs where runner_id = $1 and kind = 'exhibition' and status in ('queued','claimed','running'))`, [pc.id]);
  await db.query(`update runner_jobs set status = case when kind = 'exhibition' then 'cancelled' else 'queued' end, runner_id = case when kind = 'exhibition' then runner_id end
    where runner_id = $1 and status in ('claimed','running')`, [pc.id]);
  await db.query('delete from test_broadcasts where runner_id = $1', [pc.id]);
  // No token hashes to this, so the old code can never sign in again.
  await db.query(`update runners set name = 'removed ' || id, api_token_hash = 'removed ' || id, status = 'offline', pc_priority = null, pc_active = false,
    pc_session = null, pc_until = null, pc_state = null, pc_state_at = null where id = $1`, [pc.id]);
  await record(db, by, null, 'pc.remove', 'runner', pc.id, { name: pc.name }, {});
  return { ok: true };
}

/**
 * Puts a match that is stuck back in the queue. Finished games keep their results, so it goes on from the next one.
 * A PC that is still answering keeps its match unless `takeBack` is set, because that ends the game being played.
 */
export async function retryMatch(db: Db, by: Editor, setId: string, takeBack: boolean) {
  await lock(db);
  const s = await one(db, `select s.id, s.season_id, s.status, s.kind, se.test_now from sets s join seasons se on se.id = s.season_id where s.id::text = $1 for update of s`, [setId]);
  if (s.kind === 'exhibition' || s.test_now) throw new HttpError(409, 'not_a_league_match');
  if (!['locked', 'live'].includes(s.status)) throw new HttpError(409, 'not_waiting_to_play');
  const job = await maybe(db, `select * from runner_jobs where set_id = $1 and status in ('queued','claimed','running') for update`, [s.id]);
  if (job && job.status !== 'queued') {
    if (!takeBack && job.heartbeat_at && by.now.getTime() - job.heartbeat_at.getTime() < STALE_MS) throw new HttpError(409, 'pc_still_playing');
    await db.query(`update runner_jobs set status = 'queued', runner_id = null, error = 'sent back by an admin' where id = $1`, [job.id]);
  } else if (!job) await queueSetJob(db, s.id);
  await record(db, by, s.season_id, 'set.retry', 'sets', s.id, { job: job?.status ?? 'none' }, { job: 'queued', takeBack });
  return { ok: true };
}
