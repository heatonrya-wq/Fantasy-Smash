import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConnectPc } from '../../../components/connect-pc';
import { PageHead, Section } from '../../../components/ui';
import { getRunner } from '../../../lib/api';
import { etDay, etTime } from '../../../lib/format';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Match PC' };

const STATUS = {
  none: 'No PC has been connected yet.', offline: 'The PC isn’t playing matches. Turn on league matches in its command center.',
  online: 'The PC is on and waiting for the next match.', busy: 'The PC is playing a match.',
};
const PROBLEM: Record<string, string> = { game_failed: 'A game failed and was played again', wrong_settings: 'The game didn’t use the match’s settings', crashed: 'The match was handed back' };
const when = (at: string) => `${etDay(at)}, ${etTime(at)}`;

export default async function RunnerPage() {
  const me = await signedIn('/admin/runner');
  if (!me.isAdmin) notFound();
  const r = await getRunner();
  const match = (m: { set_id: string; home: string; away: string; kind: string }) => <Link href={`/sets/${m.set_id}`}>{m.away} at {m.home}{m.kind === 'exhibition' && ' (practice)'}</Link>;
  return (
    <div className="page admin">
      <Link className="back" href="/admin">‹ Admin</Link>
      <PageHead title="Match PC" />
      <div className="card">
        <p><b>{STATUS[r.status]}</b></p>
        {r.lastSeen && r.status === 'offline' && <p className="muted">Last seen {when(r.lastSeen)}.</p>}
        {r.playing && <p>Now: {match(r.playing)}, {r.playing.away_games}–{r.playing.home_games}. <Link href="/live">Open the scoreboard</Link></p>}
      </div>
      {r.waiting.length > 0 && <><Section title="Waiting to be played" />
        {r.waiting.map(m => <p className="card" key={m.set_id}>{match(m)} <span className="muted">{when(m.scheduled_at)}</span></p>)}</>}
      <Section title="Problems this week" />
      {r.problems.length === 0 ? <p className="muted">None.</p> : r.problems.map((p, i) => (
        <p className="card" key={i}><b>{PROBLEM[p.type]}</b>: {match(p)}{p.game && `, game ${p.game}`} <span className="muted">{when(p.at)}</span>{p.error && <><br /><span className="small muted">{p.error}</span></>}</p>))}
      <Section title="Connect a PC" />
      <div className="card">
        <p>The command center on the PC that runs Melee needs a code to play this site’s matches. A new code replaces the last one, so only one PC can play at a time.</p>
        <ConnectPc />
      </div>
    </div>
  );
}
