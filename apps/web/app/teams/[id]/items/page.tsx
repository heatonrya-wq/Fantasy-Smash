import Link from 'next/link';
import { Section } from '../../../../components/ui';
import { getItemBoard, getTeam, send } from '../../../../lib/api';
import { signedIn } from '../../../../lib/signed-in';
import { etDay, etTime } from '../../../../lib/format';
import { ItemForms } from './forms';
import { revalidatePath } from 'next/cache';

export default async function ItemVotes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `/teams/${encodeURIComponent(id)}`;
  await signedIn(path + '/items');
  const [team, board] = await Promise.all([getTeam(id), getItemBoard(id)]);
  const mine = board.items.filter(i => i.owner === team.id);
  const free = board.items.filter(i => !i.owner);

  async function submit(_: string, data: FormData) {
    'use server';
    const question = data.get('question');
    const result = question
      ? await send('PUT', `/v1/vote-questions/${encodeURIComponent(String(question))}/ballot`, { optionId: data.get('choice') })
      : await send('POST', `/v1/cpu-teams/${encodeURIComponent(id)}/item-votes`, { give: data.get('give'), get: data.get('get') });
    revalidatePath(path + '/items');
    return result.error ?? (question ? 'Vote saved.' : 'Proposal added. Cast your vote below.');
  }

  return <div className="page">
    <Link className="back" href={path}>‹ {team.name}</Link>
    <h1>Item votes</h1>
    <div className="grid">
      <div className="card"><small className="label">{team.name}</small>
        <p>{mine.map(i => i.name).join(' · ') || 'No items assigned'}</p></div>
      <div className="card"><small className="label">On waivers</small>
        <p>{free.map(i => i.name).join(' · ') || 'No unclaimed items'}</p></div>
    </div>
    <p>Each exchange takes effect next week. Both teams must approve a trade. For waiver swaps, the lowest-ranked team picks first and the outgoing item returns to waivers.</p>
    <p className="muted">A tied vote is settled at random. Approved trades settle before waivers. Each item can move once per week.</p>
    {board.closes ? <div className="notice">
      <b>Voting closes {etDay(board.closes)} at {etTime(board.closes)}</b>
      <p>{board.shares ? `Your voting weight is ${board.shares}. You can change your vote until close.` : 'You held no shares in this team when voting opened.'}</p>
    </div> : <p className="notice">Weekly voting is closed.</p>}
    {board.shares > 0 && <ItemForms team={team.id} board={board} submit={submit} />}
    {board.history.length > 0 && <><Section title="Recent decisions" />
      {board.history.map(h => <p className="card" key={h.week + h.prompt}><span className="pill">Week {h.week}</span> {h.prompt} <b>{h.outcome}</b></p>)}</>}
  </div>;
}
