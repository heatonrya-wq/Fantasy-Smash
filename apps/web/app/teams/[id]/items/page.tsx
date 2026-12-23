import Link from 'next/link';
import { Things, ThingTips } from '../../../../components/things';
import { Section } from '../../../../components/ui';
import { getItemBoard, getTeam, isManaged, managePath, ownerOf, send } from '../../../../lib/api';
import type { ThingKind } from '../../../../lib/art';
import { SUMMON_KINDS, SUMMONS } from '../../../../lib/summons';
import { signedIn } from '../../../../lib/signed-in';
import { etDay, etTime } from '../../../../lib/format';
import { ItemForms } from './forms';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

export default async function ItemVotes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `/teams/${encodeURIComponent(id)}`;
  await signedIn(path + '/items');
  const team = await getTeam(id);
  if (await isManaged(team.season_id)) { const own = await ownerOf(team.season_id, team.id); redirect(own ? managePath(own.league_id) : path); } // owners choose, nobody votes
  const board = await getItemBoard(id);
  const extra = SUMMON_KINDS.filter(kind => board.items.some(i => i.kind === kind)), more = extra.length > 0;
  const game = team.fighters[0]?.game;
  const kinds: Array<{ name: string; label: string; kind: ThingKind; list: typeof board.items }> = [{ kind: 'item', name: 'items', label: 'Items', list: board.items.filter(i => (i.kind ?? 'item') === 'item') }, ...extra.map(kind => ({ kind, name: SUMMONS[kind].many, label: SUMMONS[kind].many, list: board.items.filter(i => i.kind === kind) }))];
  const names = (owner: string | null, none: string) => kinds.map(k => {
    const own = k.list.filter(i => i.owner === owner).map(i => i.name);
    return <div key={k.name}>{more && <p><b>{k.label}</b></p>}{!own.length ? <p>{none.replace('items', k.name)}</p> : owner ? <Things kind={k.kind} names={own} game={game} /> : <p><ThingTips kind={k.kind} names={own} game={game} /></p>}</div>;
  });

  async function submit(_: string, data: FormData) {
    'use server';
    const question = data.get('question');
    const result = question
      ? await send('PUT', `/v1/vote-questions/${encodeURIComponent(String(question))}/ballot`, { optionId: data.get('choice') })
      : await send('POST', `/v1/cpu-teams/${encodeURIComponent(id)}/item-votes`, { give: data.get('give'), get: data.get('get') });
    revalidatePath(path + '/items');
    return result.error ?? (question ? 'Vote saved.' : 'Proposal added.');
  }

  return <div className="page">
    <Link className="back" href={path}>‹ {team.name}</Link>
    <h1 className="page-head">{more ? 'Swap votes' : 'Item votes'}</h1>
    <div className="grid">
      <div className="card"><small className="label">{team.name}</small>
        {names(team.id, 'No items assigned')}</div>
      <div className="card"><small className="label">On waivers</small>
        {names(null, 'No unclaimed items')}</div>
    </div>
    {board.closes ? <div className="notice">
      <b>Voting closes {etDay(board.closes)} at {etTime(board.closes)}</b>
      <p>{board.shares ? `Your shares: ${board.shares}` : 'You held no shares in this team when voting opened.'}</p>
    </div> : <p className="notice">Weekly voting is closed.</p>}
    {board.shares > 0 && <ItemForms game={game} team={team.id} board={board} submit={submit} />}
    {board.history.length > 0 && <><Section title="Recent decisions" />
      {board.history.map(h => <p className="card" key={h.week + h.prompt}><span className="pill">Week {h.week}</span> {h.prompt} <b>{h.outcome}</b></p>)}</>}
  </div>;
}
