import Link from 'next/link';
import { CreateLeagueForm } from '../../../components/league-forms';
import { PageHead } from '../../../components/ui';
import { requireSeason } from '../../../lib/api';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Create a league' };

export default async function NewLeague() {
  await signedIn('/leagues/new');
  const season = await requireSeason();
  return (
    <div className="page">
      <Link className="back" href="/leagues">‹ Leagues</Link>
      <PageHead title="Create a league" />
      {season.phase === 'drafting' ? <CreateLeagueForm seasonId={season.id} /> : <p className="notice">{season.name} has started, so new leagues are closed until the next season.</p>}
    </div>
  );
}
