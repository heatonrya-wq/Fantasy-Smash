import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { PageHead } from '../../../../components/ui';
import { getFighters, getLeague, managePath, need, send } from '../../../../lib/api';
import { signedIn } from '../../../../lib/signed-in';
import { Roster, type Board, type Change } from './roster';
import './roster.css';

export const metadata = { title: 'Manage roster' };

export default async function Manage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await signedIn('/leagues/' + encodeURIComponent(id) + '/roster');
  const l = await getLeague(id);
  if (l.manager) redirect(managePath(l.id));
  const path = '/leagues/' + l.id;
  const [board, fighters] = await Promise.all([
    need<Board>('/v1' + path + '/transactions'), getFighters(l.season_id),
  ]);
  async function submit(change: Change) {
    'use server';
    const { action } = change;
    const errors: Record<string, string> = {
      claim_pending: 'You already have a claim on that fighter.',
      not_a_free_agent: 'This fighter is no longer available.',
      choose_drop: 'Your roster is full. Choose a fighter to release.',
      not_pending: 'This offer has already been resolved.',
      trade_deadline_passed: 'The trade deadline has passed.',
      veto_closed: 'The review window has closed.',
      not_on_roster: 'The rosters have changed. Check the fighters and try again.',
      drop_not_on_roster: 'Choose a fighter currently on your roster.',
      rosters_closed: 'Roster changes are closed.',
      out_of_playoffs: 'Your team is out of the playoffs, so you can’t claim.',
    };
    const result = action === 'claim' ? await send('POST', '/v1' + path + '/waiver-claims', { add: change.add, drop: change.drop })
      : action === 'withdraw' ? await send('DELETE', '/v1/waiver-claims/' + encodeURIComponent(change.id))
      : action === 'offer' ? await send('POST', '/v1' + path + '/trades', change)
      : ['accept','reject','cancel','veto'].includes(action)
        ? await send('POST', '/v1/trades/' + encodeURIComponent(change.id) + '/' + action)
        : { error: 'Unknown action.', code: '' };
    revalidatePath(path + '/roster');
    return errors[result.code ?? ''] ?? result.error ?? null;
  }
  return <div className="page moves">
    <Link className="back" href={path}>‹ {l.name}</Link>
    <PageHead title="Manage roster"><Link href={'/fantasy-teams/' + board.mine}>View lineup →</Link></PageHead>
    <Roster board={board} fighters={fighters} size={l.roster_size} open={l.status === 'active' || l.status === 'playoffs'} submit={submit} />
  </div>;
}
