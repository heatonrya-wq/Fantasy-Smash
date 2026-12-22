import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConnectPc, Priority } from '../../../components/connect-pc';
import { KeepFresh, LiveVideo, PcControls, PcName, Retry } from '../../../components/pc-controls';
import { AdminFrame } from '../../../components/admin-frame';
import { Section } from '../../../components/ui';
import { getRunner, getSeasons, getStandings, requireSeason } from '../../../lib/api';
import { etDay, etTime } from '../../../lib/format';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Match PC' };

const STATUS = {
  none: 'No PC has been connected yet.', offline: 'The PC isn’t playing matches. Turn on league matches in its command center.',
  online: 'The PC is on and waiting for the next match.', busy: 'The PC is playing a match.',
};
const PROBLEM: Record<string, string> = { game_failed: 'A game failed and was played again', wrong_settings: 'The game didn’t use the match’s settings', crashed: 'The match was handed back' };
const when = (at: string) => `${etDay(at)}, ${etTime(at)}`;

export default async function RunnerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await signedIn('/admin/runner');
  if (!me.isAdmin) notFound();
  const [r, seasons, current, query] = await Promise.all([getRunner(), getSeasons(), requireSeason(), searchParams]);
  // Practice matches use the newest open season of each game, as the app on the PC does.
  const open = seasons.filter((s, i) => !s.test && !['setup', 'complete'].includes(s.phase) && seasons.findIndex(x => x.game_id === s.game_id && !x.test && !['setup', 'complete'].includes(x.phase)) === i);
  const teams = r.computers?.length ? await Promise.all(open.map(async s => ({ season: s.name, teams: (await getStandings(s.id)).map(t => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name)) }))) : [];
  const tests = seasons.filter(s => s.test && !['setup', 'complete'].includes(s.phase)).map(s => ({ id: s.id, name: s.name }));
  const match = (m: { set_id: string; home: string; away: string; kind: string }) => <Link href={`/sets/${m.set_id}`}>{m.away} at {m.home}{m.kind === 'exhibition' && ' (practice)'}</Link>;
  return (
    <AdminFrame page="runner" seasonId={seasons.find(s => s.id === query.season)?.id ?? current.id} seasons={[]}>
      <KeepFresh />
      <p>The PC has to be on, with the Fantasy Smash app open. With more than one PC on, the lowest number plays first.</p>
      {r.computers?.map(pc => <div className="card" key={pc.id}>
        <b>{pc.name}</b> <span className="pill">{pc.role}</span>
        {pc.lastSeen && <p className="small muted">Last seen {when(pc.lastSeen)}</p>}
        <PcControls pc={pc} teams={teams} tests={tests} />
        <details><summary>Name, priority and disconnect</summary><PcName key={pc.name} id={pc.id} name={pc.name} /><Priority id={pc.id} name={pc.name} priority={pc.priority} /></details>
      </div>)}
      <div className="card">
        <p><b>{r.computers?.length ? (r.computers.find(pc=>pc.role==='active')?.name ?? 'No active PC') : STATUS[r.status]}</b></p>
        {r.lastSeen && r.status === 'offline' && <p className="muted">Last seen {when(r.lastSeen)}.</p>}
        {r.playing && <p>Now: {match(r.playing)}, {r.playing.away_games}–{r.playing.home_games}. <Link href="/live">Open the scoreboard</Link> <Retry set={r.playing.set_id} /></p>}
      </div>
      {r.waiting.length > 0 && <><Section title="Waiting to be played" />
        {r.waiting.map(m => <p className="card" key={m.set_id}>{match(m)} <span className="muted">{when(m.scheduled_at)}</span></p>)}</>}
      <Section title="Video on the live page" /><LiveVideo key={r.video?.id ?? 'none'} now={r.video ?? null} />
      <Section title="Problems this week" />
      {r.problems.length === 0 ? <p className="muted">None.</p> : r.problems.map((p, i) => (
        <p className="card" key={i}><b>{PROBLEM[p.type]}</b>: {match(p)}{p.game && `, game ${p.game}`} <span className="muted">{when(p.at)}</span>{p.error && <><br /><span className="small muted">{p.error}</span></>}</p>))}
      <Section title="Connect a PC" />
      <div className="card">
        <p>The command center on the PC that runs the games needs a code to play this site’s matches. Give each PC a different name. Reusing a name replaces only that PC’s code. Turn off league matches before reconnecting it.</p>
        <ConnectPc />
      </div>
    </AdminFrame>
  );
}
