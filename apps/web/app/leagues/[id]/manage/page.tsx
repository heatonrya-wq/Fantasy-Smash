import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ManageTeams } from '../../../../components/manage-teams';
import { PageHead } from '../../../../components/ui';
import { getLeague, getMatchWeek, getOwnerKeys, getOwnerWeek, getTraits } from '../../../../lib/api';
import { signedIn } from '../../../../lib/signed-in';

export const metadata: Metadata = { title: 'Manage teams' };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ week?: string; owner?: string; tab?: string }> };

/** An owner's page in a manager season. `?owner=` is an admin in someone else's place. */
export default async function Manage({ params, searchParams }: Props) {
  const { id } = await params, { week, owner, tab } = await searchParams;
  const me = await signedIn(`/leagues/${encodeURIComponent(id)}/manage`), l = await getLeague(id), mine = l.teams.find(t => me.teams.some(x => x.id === t.id));
  const stepIn = !!owner && owner !== mine?.id && me.isAdmin, seat = stepIn ? l.teams.find(t => t.id === owner) : mine;
  if (!l.manager || !seat) notFound();
  if (l.status === 'forming' || l.status === 'drafting') return <div className="page"><Link className="back" href={`/leagues/${l.id}`}>‹ {l.name}</Link><PageHead title={seat.name} /><p className="notice">Your teams open after the draft.</p></div>;
  const as = { owner: seat.id, stepIn }, [w, keys] = await Promise.all([week && /^\d+$/.test(week) ? getOwnerWeek(as, Number(week)) : tab === 'matches' ? getMatchWeek(as) : getOwnerWeek(as), stepIn ? [] : getOwnerKeys(as)]), last = w.season.weeks + w.season.playoffRounds, traits = w.plan?.traits ? await getTraits(as) : undefined;
  return <div className="page">
    <Link className="back" href={`/leagues/${l.id}`}>‹ {l.name}</Link>
    <PageHead title={w.you.name}><span className="small muted">{w.you.wins}–{w.you.losses}{w.you.place && ` · place ${w.you.place} of ${w.owners.length}`}</span></PageHead>
    {stepIn && <p className="notice">You are in {w.you.name}’s place. The league’s chat says so.</p>}
    <nav className="seg weeks" aria-label="Week"><span className="muted">Week</span>
      {Array.from({ length: last }, (_, i) => i + 1).map(n => <Link key={n} href={`/leagues/${l.id}/manage?week=${n}${stepIn ? `&owner=${seat.id}` : ''}`} aria-label={`Week ${n}`} aria-current={n === w.season.week ? 'page' : undefined}>{n}</Link>)}</nav>
    <ManageTeams key={`${w.season.week} ${tab}`} start={tab === 'matches' ? 'matches' : 'plan'} w={w} as={as} keys={keys} traits={traits} />
  </div>;
}
