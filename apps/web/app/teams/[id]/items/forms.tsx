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

export function ItemForms({ team, board, submit }: { team: string; board: ItemBoard; submit: Submit }) {
  const [message, propose, pending] = useActionState(submit, '');
  const mine = board.items.filter(i => i.owner === team);
  return <>
    <h2>Propose an exchange</h2>
    {mine.length === 2 ? <form className="card profile" action={propose}>
      <label>Give up<select required name="give" defaultValue="">
        <option value="" disabled>Choose your item</option>
        {mine.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select></label>
      <label>Receive<select name="get" required defaultValue="">
        <option value="" disabled>Choose a replacement</option>
        <optgroup label="Waivers">{board.items.filter(i => !i.owner).map(i => <option value={i.id} key={i.id}>{i.name}</option>)}</optgroup>
        <optgroup label="Trade with another team">{board.items.filter(i => i.owner && i.owner !== team).map(i =>
          <option value={i.id} key={i.id}>{i.name} · {i.team}</option>)}</optgroup>
      </select></label>
      <button className="btn" disabled={pending}>{pending ? 'Submitting…' : 'Put to a vote'}</button>
      <span role="status">{message}</span>
    </form> : <p>Two assigned items are required to propose an exchange.</p>}
    <h2>Open ballots</h2>
    {board.questions.length ? <div className="grid">{board.questions.map(q => <Ballot key={q.id} q={q} submit={submit} />)}</div>
      : <p className="muted">No proposals this week yet.</p>}
  </>;
}
