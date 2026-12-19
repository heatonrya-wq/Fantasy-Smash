import { notFound } from 'next/navigation';
import { ConnectPc } from '../../../components/connect-pc';
import { PageHead } from '../../../components/ui';
import { getRunner } from '../../../lib/api';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Connect a PC' };

const STATUS: Record<string, string> = { none: 'No PC has been connected yet.', offline: 'A PC is connected. It isn’t playing matches right now.', online: 'A PC is connected and waiting for a match.', busy: 'A PC is connected and playing a match.' };

export default async function RunnerPage() {
  const me = await signedIn('/admin/runner');
  if (!me.isAdmin) notFound();
  const runner = await getRunner();
  return (
    <div className="page">
      <PageHead title="Connect a PC" />
      <div className="card">
        <p>{STATUS[runner.status] ?? STATUS.offline}</p>
        <p>The command center on the PC that runs Melee needs a code to play this site’s matches. A new code replaces the last one, so only one PC can play at a time.</p>
        <ConnectPc />
      </div>
    </div>
  );
}
