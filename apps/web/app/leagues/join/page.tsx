import Link from 'next/link';
import { JoinLeagueForm } from '../../../components/league-forms';
import { PageHead } from '../../../components/ui';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Join a league' };

export default async function JoinLeague({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const { code } = await searchParams;
  const invite = typeof code === 'string' ? code : undefined;
  await signedIn(`/leagues/join${invite ? `?code=${encodeURIComponent(invite)}` : ''}`);
  return (
    <div className="page">
      <Link className="back" href="/leagues">‹ Leagues</Link>
      <PageHead title="Join a league" />
      <JoinLeagueForm code={invite} />
    </div>
  );
}
