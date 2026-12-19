import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ProfileForm } from '../../components/profile-form';
import { PageHead, Section } from '../../components/ui';
import { getMe } from '../../lib/api';
import { AUTH_ON } from '../../lib/auth';

export const metadata = { title: 'Your account' };

export default async function Account() {
  if (!AUTH_ON) return <div className="page"><PageHead title="Your account" /><p className="notice">Accounts aren’t switched on here yet.</p></div>;
  const me = await getMe();
  if (me === 'signed-out') redirect('/sign-in');
  if (me === 'unverified') return <div className="page"><PageHead title="Your account" /><p className="notice">Verify your email address to finish signing up. Open the account button at the top of the page to send a new code.</p></div>;
  if (me === 'suspended') return <div className="page"><PageHead title="Your account" /><p className="notice">This account is suspended.</p></div>;
  return (
    <div className="page">
      <PageHead title="Your account">{me.isAdmin && <span className="pill">Admin</span>}</PageHead>
      <ProfileForm handle={me.handle} displayName={me.displayName} avatarUrl={me.avatarUrl} />
      <Section title="Your leagues" />
      {me.teams.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>League</th><th>Your team</th></tr></thead>
          <tbody>{me.teams.map(t => <tr key={t.id}><td><Link href={`/leagues/${t.league_id}`}>{t.league_name}</Link></td><td><Link href={`/fantasy-teams/${t.id}`}>{t.name}</Link></td></tr>)}</tbody>
        </table></div>
      ) : <p className="notice">You aren’t in a league yet.</p>}
    </div>
  );
}
