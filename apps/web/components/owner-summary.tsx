import Link from 'next/link';
import { etDay, etTime } from '../lib/format';
import type { OwnerWeek } from '../lib/manager';
import type { Me } from '../lib/types';

/** An owner's part of the home page in a manager season. */
export function OwnerSummary({ team, w, unread }: { team: Me['teams'][number]; w: OwnerWeek; unread: number }) {
  const league = `/leagues/${team.league_id}`, manage = `${league}/manage`, next = w.matches.filter(m => !m.locked).slice(0, 3), names = new Map(w.owners.flatMap(o => o.teams.map(t => [t.team, t.name] as const)));
  return <section className="team-summary" aria-label="My week">
    <div className="week-label"><Link href={league}>{team.league_name}</Link> · Week {w.season.week}</div>
    <div className="week-score"><Link href={manage}>{w.you.name}</Link><strong>{w.you.wins}–{w.you.losses}</strong></div>
    {!w.plan && <p>Waiting for the draft</p>}
    {next.map(m => <p key={m.id + m.team}><Link href={`/sets/${m.id}`}>{names.get(m.team)} {m.home ? 'vs' : 'at'} {m.against.name}</Link> · {etDay(m.at)}, {etTime(m.at)}</p>)}
    <div className="week-links">
      <Link className="btn" href={w.plan ? manage : league}>{w.plan ? 'Week plan' : 'Draft room'}</Link>
      {w.plan && <Link href={`${manage}?tab=matches`}>Match choices</Link>}
      <Link href={`${league}/chat`}>Chat</Link>
      <Link href="/notifications">Inbox ({unread})</Link>
    </div>
  </section>;
}
