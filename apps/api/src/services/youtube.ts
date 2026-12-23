// YouTube lives. The site decides which lives there should be and remembers them. A match PC makes them, because the Google sign-in
// stays on that PC beside the stream key. Everything a PC is asked to do is safe to repeat.

import { HttpError, many, maybe, one, type Db } from '../db.js';
import { record, type Editor } from './admin.js';
import { nightOf } from './show.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const NIGHT_GAP = 2 * HOUR, LATE = 3 * HOUR; // as in show.ts
const CLAIM = 3 * MINUTE; // a PC that asked for work has this long before another may do it
const RETRY = 10 * MINUTE;
const GRACE = 3 * MINUTE; // a live nobody sends to waits this long, so another PC can carry on with it
const LONGEST = 12 * HOUR;
const HEARD = 3 * MINUTE; // PCs report every minute
export const MAX_HOURS = 24 * 14;
const VIDEO = /^[\w-]{11}$/;

type Settings = { on: boolean; hoursBefore: number };
interface Night { ids: string[]; startsAt: Date; title: string; paused: boolean }

export async function youtubeSettings(db: Db): Promise<Settings> {
  return { on: true, hoursBefore: 24, ...(await maybe(db, `select value from site_settings where key = 'youtube'`))?.value };
}

export async function saveYoutubeSettings(db: Db, by: Editor, input: any) {
  const { on, hoursBefore } = input ?? {};
  if (typeof on !== 'boolean' || !Number.isInteger(hoursBefore) || hoursBefore < 1 || hoursBefore > MAX_HOURS) throw new HttpError(400, 'bad_youtube_settings');
  const before = await youtubeSettings(db);
  await db.query(`insert into site_settings values ('youtube', $1) on conflict (key) do update set value = excluded.value`, [{ on, hoursBefore }]);
  await record(db, by, null, 'site.youtube', 'site_settings', null, before, { on, hoursBefore });
  return { ok: true };
}

const lock = (db: Db) => db.query('select pg_advisory_xact_lock(6712302)');
const SHORT = `case g.id when 'smash4' then 'Smash 4' when 'smash4-3ds' then 'Smash 4 for 3DS' when 'ssb64' then 'Smash 64' else replace(g.name, 'Super Smash Bros. ', '') end`;
const SETS = `select s.id, s.season_id, s.scheduled_at, w.week_number week, s.kind, se.regular_weeks, se.name season, ${SHORT} game, h.name home, a.name away, to_jsonb(se)->>'paused_at' is not null paused
  from sets s join seasons se on se.id = s.season_id join games g on g.id = se.game_id join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
  left join season_weeks w on w.id = s.week_id`;

/** Such as "Melee Season 2, week 3: Riptide at Lava Lords". YouTube takes 100 characters and no angle brackets. */
export function titleOf(sets: any[]): string {
  const parts = new Map<string, string>();
  for (const s of sets) {
    const season = s.season.toLowerCase().includes(s.game.toLowerCase()) ? s.season : `${s.game} ${s.season}`;
    if (!parts.has(s.season_id)) parts.set(s.season_id, `${season}${s.kind === 'playoff' ? ', playoffs' : s.week ? `, week ${s.week}` : ''}`);
  }
  const title = [...parts.values()].join(' + ') + (sets.length === 1 ? `: ${sets[0].away} at ${sets[0].home}` : '');
  return clean(title);
}
const clean = (title: string) => { const t = title.replace(/[<>]/g, '').trim(); return t.length > 100 ? `${t.slice(0, 99).trimEnd()}…` : t; };

/** The nights still to come. Seasons that play at about the same time share one stream, so they share one live. */
async function nights(db: Db, now: Date): Promise<Night[]> {
  const sets = await many(db, `${SETS} where s.kind <> 'exhibition' and s.status not in ('complete','void') and se.phase not in ('setup','complete') and se.test_now is null and s.scheduled_at > $1
    order by s.scheduled_at, s.id`, [new Date(+now - LATE)]);
  const found: any[][] = [];
  for (const s of sets) {
    const last = found.at(-1)?.at(-1);
    if (last && +s.scheduled_at - +last.scheduled_at <= NIGHT_GAP) found.at(-1)!.push(s); else found.push([s]);
  }
  return found.map(n => ({ ids: n.map(s => s.id), startsAt: n[0].scheduled_at, title: titleOf(n), paused: n.every(s => s.paused) }));
}

const shared = (a: string[], b: string[]) => a.filter(id => b.includes(id)).length;

/** Each night with its live, if it has one. A live belongs to one night only. */
function pair(all: Night[], lives: any[]) {
  const free = new Set(lives);
  const pairs = all.map(night => {
    const live = [...free].filter(l => shared(l.set_ids, night.ids)).sort((a, b) => +['live', 'ending'].includes(b.state) - +['live', 'ending'].includes(a.state) || shared(b.set_ids, night.ids) - shared(a.set_ids, night.ids))[0] ?? null;
    if (live) free.delete(live);
    return { night, live };
  });
  return { pairs, left: [...free] };
}
const openLives = (db: Db) => many(db, `select * from youtube_lives where kind = 'night' and state not in ('ended','removing','removed') order by created_at, id`);

const add = (db: Db, kind: string, now: Date, v: { ids?: string[]; season?: string | null; startsAt: Date; title: string }) =>
  one(db, `insert into youtube_lives (kind, season_id, set_ids, starts_at, title, created_at) values ($1,$2,$3,$4,$5,$6) returning *`, [kind, v.season ?? null, v.ids ?? [], v.startsAt, v.title, now]);

/** Brings the list of lives in line with the schedule: new nights, moved ones and cancelled ones. */
async function plan(db: Db, now: Date) {
  const { on, hoursBefore } = await youtubeSettings(db);
  const { pairs, left } = pair(await nights(db, now), await openLives(db));
  for (const { night, live } of pairs) {
    if (!live) {
      if (on && !night.paused && night.startsAt > now && +night.startsAt - +now <= hoursBefore * HOUR) await add(db, 'night', now, night);
    } else if (['wanted', 'ready'].includes(live.state)) {
      // Once a night has begun, the matches left start later than the night did. That isn't a move.
      const begun = await maybe(db, `select 1 from sets where id = any($1) and status = 'complete' limit 1`, [live.set_ids]);
      if (!begun || +night.startsAt - +live.starts_at > LONGEST) await db.query('update youtube_lives set set_ids = $2, starts_at = $3, title = $4 where id = $1', [live.id, night.ids, night.startsAt, night.title]);
    }
  }
  // Nights that were cancelled, or played without YouTube. One no PC ever tried to make has nothing to delete.
  for (const live of left) if (['wanted', 'ready'].includes(live.state)) await db.query(`update youtube_lives set state = $2, error = null where id = $1`, [live.id, live.tried_at || live.claimed_by || live.video ? 'removing' : 'removed']);
  await db.query(`update youtube_lives set state = 'ending', ending_at = $1 where state = 'live' and starts_at < $2 and created_at < $2`, [now, new Date(+now - LONGEST)]);
}

const task = (l: any) => ({ id: l.id as string, kind: l.kind as string, title: l.title as string, startsAt: l.starts_at as Date, video: l.video as string | null, state: l.state as string });

/** What a PC says it did. Each line is about one live. */
async function report(db: Db, done: any, now: Date) {
  for (const d of Array.isArray(done) ? done.slice(0, 50) : []) {
    const live = typeof d?.id === 'string' && await maybe(db, 'select * from youtube_lives where id::text = $1', [d.id]);
    if (!live) continue;
    const set = (change: string, ...values: unknown[]) => db.query(`update youtube_lives set claimed_until = null, tried_at = $2, ${change} where id = $1`, [live.id, now, ...values]);
    if (typeof d.error === 'string' && d.error) { await set('error = $3', d.error.slice(0, 300)); continue; }
    if (typeof d.video === 'string' && VIDEO.test(d.video)) {
      await set(`error = null, video = $3, on_youtube = $4, state = case when state = 'wanted' then 'ready' else state end`, d.video, { title: d.title, startsAt: d.startsAt });
    }
    if (d.state === 'live') await set(`error = null, state = 'live', ending_at = null`);
    else if (d.state === 'ended' || d.state === 'removed') await set('error = null, state = $3', d.state);
    else if (d.state === 'unused') await set(`error = null, state = 'removing'`); // it never went on air
    else if (d.state === 'lost') await set(`error = null, state = 'wanted', video = null, on_youtube = null`); // deleted in YouTube Studio
  }
}

/** A signed-in PC says how it is every minute, and gets what has to be done on YouTube now. */
export async function collect(db: Db, runner: any, input: any, now: Date) {
  await lock(db);
  if (input?.connected === undefined) { await report(db, input?.done, now); return { work: [] }; } // a show says only what it did
  const text = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 300) : null);
  const connected = input?.connected === true, problem = text(input?.problem);
  await db.query('update runners set youtube = $2 where id = $1', [runner.id, { connected, problem, channel: text(input?.channel), at: now.toISOString() }]);
  await report(db, input?.done, now);
  if (!connected || problem) return { work: [] };
  await plan(db, now);
  const work: Array<ReturnType<typeof task> & { do: string }> = [];
  for (const l of await many(db, `select * from youtube_lives where state in ('wanted','ready','ending','removing') and (claimed_until is null or claimed_until <= $1)
    and (error is null or tried_at is null or tried_at <= $2) order by starts_at, id`, [now, new Date(+now - RETRY)])) {
    const has = l.on_youtube, moved = has && (has.title !== l.title || +new Date(has.startsAt) !== +l.starts_at);
    const what = l.state === 'removing' ? 'remove' : l.state === 'ending' ? (+now - +l.ending_at >= GRACE ? 'end' : null)
      : l.kind !== 'night' ? (+now - +l.created_at > LONGEST ? 'remove' : null) // made and used by the show itself
      : l.state === 'wanted' ? 'create' : moved && +l.starts_at > +now + 2 * MINUTE ? 'update' : null;
    if (!what || work.length >= 5) continue;
    await db.query('update youtube_lives set claimed_by = $2, claimed_until = $3 where id = $1', [l.id, runner.id, new Date(+now + CLAIM)]);
    work.push({ do: what, ...task(l) });
  }
  return { work };
}

/**
 * The live for the show this PC is about to stream. The same one again after a restart, unless `over` says YouTube has ended it.
 * `busy` means a PC is making it right now.
 */
export async function forShow(db: Db, runner: any, input: any, now: Date) {
  await lock(db);
  if (typeof input?.over === 'string') await db.query(`update youtube_lives set state = 'ended' where id::text = $1`, [input.over]);
  const live = input?.kind === 'test' ? await testLive(db, input.season, now) : input?.kind === 'practice' ? await practiceLive(db, runner, now) : input?.kind === 'night' ? await nightLive(db, now) : null;
  if (!live) throw new HttpError(409, 'no_show');
  if (live.state === 'wanted' && live.claimed_until > now) return { busy: true };
  const mine = await one(db, `update youtube_lives set claimed_by = $2, claimed_until = $3, state = case when state = 'ending' then 'live' else state end, ending_at = null where id = $1 returning *`, [live.id, runner.id, new Date(+now + CLAIM)]);
  return { busy: false, live: task(mine) };
}

async function nightLive(db: Db, now: Date) {
  const on = await nightOf(db, now, null);
  if (!on.length) return null;
  const ids = on.map(s => s.id), lives = await openLives(db);
  const mine = lives.filter(l => shared(l.set_ids, ids)).sort((a, b) => +['live', 'ending'].includes(b.state) - +['live', 'ending'].includes(a.state) || shared(b.set_ids, ids) - shared(a.set_ids, ids))[0];
  if (mine) return mine;
  const night = (await nights(db, now)).find(n => shared(n.ids, ids));
  return add(db, 'night', now, night ?? { ids, startsAt: on[0].scheduled_at, title: titleOf(await many(db, `${SETS} where s.id = any($1) order by s.scheduled_at`, [ids])) });
}

async function testLive(db: Db, season: unknown, now: Date) {
  const s = await maybe(db, `select id, name, test_now from seasons where id::text = $1 and test_now is not null`, [season]);
  if (!s) return null;
  const open = await maybe(db, `select * from youtube_lives where kind = 'test' and season_id = $1 and state in ('wanted','ready','live','ending') and created_at > $2 order by created_at desc limit 1`, [s.id, new Date(+now - LONGEST)]);
  if (open) return open;
  const ids = (await nightOf(db, s.test_now, s.id)).map(x => x.id);
  const sets = await many(db, `${SETS} where s.id = any($1) order by s.scheduled_at`, [ids]);
  return add(db, 'test', now, { season: s.id, startsAt: now, title: clean(`Test: ${sets.length ? titleOf(sets) : s.name}`) });
}

async function practiceLive(db: Db, runner: any, now: Date) {
  const set = await maybe(db, `${SETS} join runner_jobs j on j.set_id = s.id where s.kind = 'exhibition' and j.runner_id = $1 and j.status in ('claimed','running','queued') order by s.scheduled_at desc limit 1`, [runner.id]);
  if (!set) return null;
  return await maybe(db, `select * from youtube_lives where kind = 'practice' and $1 = any(set_ids) and state in ('wanted','ready','live','ending') limit 1`, [set.id])
    ?? add(db, 'practice', now, { ids: [set.id], startsAt: now, title: clean(`Practice: ${set.away} at ${set.home}`) });
}

/** The PC stopped sending without ending its live: it is ended a few minutes later, unless a PC carries on with it. */
export const letGo = (db: Db, now: Date, season: string | null = null) =>
  db.query(`update youtube_lives set state = 'ending', ending_at = $1 where state = 'live' and ${season ? `kind = 'test' and season_id::text = $2` : `kind <> 'test'`}`, season ? [now, season] : [now]);

/** For the Match PC page: the next nights with their lives, and what went wrong. */
export async function youtubeView(db: Db, now: Date) {
  const settings = await youtubeSettings(db), lives = await openLives(db), { pairs } = pair(await nights(db, now), lives);
  const pcs = (await many(db, `select name, youtube from runners where pc_priority is not null and youtube is not null order by pc_priority, name`))
    .map(({ name, youtube: y }) => ({ name, connected: !!y.connected, channel: y.channel as string | null, problem: y.problem as string | null, open: +now - Date.parse(y.at) <= HEARD }));
  const due = (n: Night) => new Date(+n.startsAt - settings.hoursBefore * HOUR);
  const soon = pairs.filter(({ night, live }, i) => live || settings.on && !night.paused && (due(night) <= now || i === pairs.findIndex(p => !p.live)));
  return {
    ...settings, pcs,
    nights: soon.slice(0, 12).map(({ night, live }) => ({ id: night.ids[0]!, title: night.title, startsAt: night.startsAt, madeAt: due(night), video: live?.video ?? null, live: ['live', 'ending'].includes(live?.state), error: live?.error ?? null })),
    // Lives of nights that are gone, and of tests, only when something is wrong with them.
    problems: await many(db, `select id, title, video, error from youtube_lives where error is not null and (state = 'removing' or kind <> 'night' or state = 'ending') and tried_at > $1 order by tried_at desc limit 5`, [new Date(+now - 48 * HOUR)]),
  };
}
