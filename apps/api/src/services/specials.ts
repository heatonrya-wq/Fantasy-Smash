// Special matches: a real league match that is billed as the week's headliner, with a title, as a holiday special, or in a
// time slot of its own (primetime). admin.ts sets them; the schedule, match page, live page and stream read them here.

import { many, maybe, type Db } from '../db.js';
import { holidaysBetween } from '../domain/holidays.js';
import { SHOWN } from './show.js';

/** Minutes kept clear on each side of a primetime match, so it is a show of its own and nothing runs into it. */
export const CLEAR_MINUTES = 60;
/** The times offered for a holiday, best first (New York). The first with nothing near it is suggested. */
const TIMES = ['21:00', '20:00', '22:00', '19:00', '18:00', '17:00', '16:00', '15:00', '14:00', '13:00', '12:00'];

/** True when an unplayed match is too near a time. One PC plays every season, so the other seasons on the site count too, except for a test season. */
const near = (at: string, season: string, test: string) => `exists (select 1 from sets o join seasons se on se.id = o.season_id where o.kind <> 'exhibition' and o.status not in ('void','postponed','complete')
  and (o.season_id = ${season} or not ${test}::boolean and se.phase <> 'setup' and ${SHOWN})
  and o.scheduled_at > ${at} - interval '${CLEAR_MINUTES} minutes' and o.scheduled_at < ${at} + interval '${CLEAR_MINUTES} minutes'`;

export const slotTaken = async (db: Db, season: any, setId: string, at: Date) =>
  !!await maybe(db, `select 1 where ${near('$1::timestamptz', '$2::uuid', '$3')} and o.id <> $4)`, [at, season.id, !!season.test_now, setId]);

/** Holidays still ahead in weeks that aren't final, each with a free time that day in case the special gets its own slot. */
export async function holidaysAhead(db: Db, season: any, weeks: Array<{ startsAt: Date; endsAt: Date }>, now: Date) {
  if (!weeks.length) return [];
  const at = season.test_now ?? now, day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const list = holidaysBetween(day(at), day(weeks.at(-1)!.endsAt));
  return many(db, `select h.name, h.date, w.week_number week, slot.at from jsonb_to_recordset($2::jsonb) h(name text, date text)
    join season_weeks w on w.season_id = $1 and w.finalized_at is null and (h.date::date + time '12:00') at time zone 'America/New_York' between w.starts_at and w.ends_at
    left join lateral (select x.at from (select (h.date::date + t.time) at time zone 'America/New_York' at, t.n from unnest($3::time[]) with ordinality t(time, n)) x
      where x.at > $4::timestamptz + make_interval(mins => $5::int) and not ${near('x.at', '$1::uuid', '$6')}) order by x.n limit 1) slot on true
    order by h.date`, [season.id, JSON.stringify(list), TIMES, at, season.config.gameDayVote.closesMinutesBefore, !!season.test_now]);
}

/** The headline match of every week in a season ($1): the admin's choice, or else the week's last match. Used as `with featured as (...)`. */
export const FEATURED = `select distinct on (x.week_id) x.week_id, x.id, json_build_object('title', w.headline_title, 'holiday', w.holiday_special, 'automatic', x.id is distinct from w.headline_set,
      'primetime', coalesce(x.id = w.headline_set and x.scheduled_at = w.primetime_at, false)) billing
    from sets x join season_weeks w on w.id = x.week_id
    where x.season_id = $1 and x.kind <> 'exhibition' and x.status not in ('void','postponed') and x.home_team_id is not null and x.away_team_id is not null
    order by x.week_id, (x.id = w.headline_set) desc, x.scheduled_at desc, x.id`;

export interface Billing { title: string; holiday: boolean; automatic: boolean; primetime: boolean }

/** How the headliners among these matches of one season are billed. */
export async function billings(db: Db, seasonId: string, setIds: string[]): Promise<Map<string, Billing>> {
  const rows = await many(db, `with featured as (${FEATURED}) select id, billing from featured where id = any($2)`, [seasonId, setIds]);
  return new Map(rows.map(r => [r.id, r.billing]));
}

/** What a special match is called on the live page and stream. Null for an ordinary match, a plain weekly headliner included. */
export const specialName = (b: Billing | undefined): string | null => b ? b.title || (b.holiday ? 'Holiday special' : b.primetime ? 'Primetime' : null) : null;
