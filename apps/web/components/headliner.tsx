import Link from 'next/link';
import { billingLabel, etDay, etTime, played, statusLabel } from '../lib/format';
import type { ScheduledSet } from '../lib/types';

export function Headliner({ sets, week }: { sets: ScheduledSet[]; week: number | null }) {
  const s = sets.find(m => m.week === week && m.headliner);
  if (!s?.headliner) return null;
  const { title, holiday, primetime } = s.headliner;
  const teams = `${s.away_name} at ${s.home_name}`;
  return <Link className={holiday || primetime ? 'headline special' : 'headline'} href={`/sets/${s.id}`}>
    <div>
      <span>Week {week} · {billingLabel(s.headliner)}</span>
      <h2>{title || teams}</h2>
      {title && <b>{teams}</b>}
    </div>
    <div>
      <time dateTime={s.scheduled_at}>{etDay(s.scheduled_at)} · {etTime(s.scheduled_at)}</time>
      {played(s) && <strong>{statusLabel(s.status)} · {s.away_games_won}–{s.home_games_won}</strong>}
    </div>
  </Link>;
}
