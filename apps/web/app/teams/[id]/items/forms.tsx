'use client';

import { useActionState } from 'react';
import type { ItemBoard } from '../../../../lib/api';

type Submit = (previous: string, data: FormData) => Promise<string>;

function Ballot({ q, submit }: { q: ItemBoard['questions'][number]; submit: Submit }) {
  const [message, vote, pending] = useActionState(submit, '');
  return <form className="card" action={vote}>
    <b>{q.prompt}</b>
    <input type="hidden" name="question" value={q.id} />
    <div className="row actions">{q.options.map(o =>
      <button key={o.id} name="choice" value={o.id} disabled={pending} aria-pressed={o.id === q.choice}
        className={o.id === q.choice ? 'on' : ''}>{o.id === q.choice ? '✓ ' : ''}{o.label}</button>)}</div>
    <span role="status">{pending ? 'Saving…' : message}</span>
  </form>;
}

const WORDS = {
  item: { title: 'Propose an exchange', own: 'Choose your item', none: 'Two assigned items are required to propose an exchange.' },
  pokemon: { title: 'Propose a Pokémon swap', own: 'Choose your Pokémon', none: 'This team has no Pokémon to swap.' },
  assist: { title: 'Propose an Assist Trophy swap', own: 'Choose your Assist Trophy', none: 'This team has no Assist Trophy to swap.' },
};
type Kind = keyof typeof WORDS;

/** One form for each kind, because each is only swapped for its own kind. */
function Propose({ team, board, submit, kind }: { team: string; board: ItemBoard; submit: Submit; kind: Kind }) {
  const [message, propose, pending] = useActionState(submit, '');
  const items = board.items.filter(i => (i.kind ?? 'item') === kind), mine = items.filter(i => i.owner === team), words = WORDS[kind];
  return <>
    <h2>{words.title}</h2>
    {(kind === 'item' ? mine.length === 2 : mine.length > 0) ? <form className="card profile" action={propose}>
      <label>Give up<select required name="give" defaultValue="">
        <option value="" disabled>{words.own}</option>
        {mine.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select></label>
      <label>Receive<select name="get" required defaultValue="">
        <option value="" disabled>Choose a replacement</option>
        <optgroup label="Waivers">{items.filter(i => !i.owner).map(i => <option value={i.id} key={i.id}>{i.name}</option>)}</optgroup>
        <optgroup label="Trade with another team">{items.filter(i => i.owner && i.owner !== team).map(i =>
          <option value={i.id} key={i.id}>{i.name} · {i.team}</option>)}</optgroup>
      </select></label>
      <button className="btn" disabled={pending}>{pending ? 'Submitting…' : 'Put to a vote'}</button>
      <span role="status">{message}</span>
    </form> : <p>{words.none}</p>}
  </>;
}

export function ItemForms({ team, board, submit }: { team: string; board: ItemBoard; submit: Submit }) {
  return <>
    {(Object.keys(WORDS) as Kind[]).filter(kind => kind === 'item' || board.items.some(i => i.kind === kind)).map(kind => <Propose key={kind} team={team} board={board} submit={submit} kind={kind} />)}
    <h2>Open ballots</h2>
    {board.questions.length ? <div className="grid">{board.questions.map(q => <Ballot key={q.id} q={q} submit={submit} />)}</div>
      : <p className="muted">No proposals this week yet.</p>}
  </>;
}
