'use client';
import { ColHead } from './tip';
import { useEffect, useRef, useState, useTransition } from 'react';
import { pickFighter, saveQueue, type Result } from '../app/leagues/actions';
import { FighterLink } from './ui';

export interface DraftFighter { id: string; name: string; slug: string; level: number; team: string | null }

/** An owner's side of the draft: their queue, the fighters left, and picking when it's their turn. */
export function DraftRoom({ leagueId, teamId, myTurn, fighters, queue }: { leagueId: string; teamId: string; myTurn: boolean; fighters: DraftFighter[]; queue: string[] }) {
  const [order, setOrder] = useState(queue);
  const [state, setState] = useState<Result>({});
  const [query, setQuery] = useState('');
  const [busy, start] = useTransition();
  // Saves go one at a time, so a slow early one can't overwrite a later one.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const saved = queue.join();
  useEffect(() => { if (!pending.current) setOrder(saved ? saved.split(',') : []); }, [saved]);

  const left = new Map(fighters.map(f => [f.id, f]));
  const waiting = order.filter(f => left.has(f));
  const q = query.trim().toLowerCase();
  const shown = fighters.filter(f => f.name.toLowerCase().includes(q) || f.team?.toLowerCase().includes(q));

  function save(next: string[]) {
    setOrder(next);
    pending.current++;
    saving.current = saving.current.then(() => saveQueue(teamId, next))
      .then(setState, () => setState({ error: 'Your queue couldn’t be saved. Try again.' })).finally(() => { pending.current--; });
  }
  const pick = (f: string) => start(async () => setState(await pickFighter(leagueId, f)));
  const up = (i: number) => save(waiting.map((f, j) => (j === i - 1 ? waiting[i]! : j === i ? waiting[i - 1]! : f)));

  return (
    <section className={`card draftroom ${myTurn ? 'turn' : ''}`} aria-label="Your draft">
      <h3>{myTurn ? 'Your pick' : 'Your queue'}</h3>
      <p role="status" className={state.error ? 'bad' : 'small muted'}>{state.error ?? (myTurn ? '' : 'If your time runs out, you get the first fighter in your queue.')}</p>
      {waiting.length > 0 && (
        <ol>{waiting.map((id, i) => (
          <li key={id}><FighterLink f={left.get(id)!} />
            <span className="acts">
              {myTurn && <button type="button" className="on" disabled={busy} onClick={() => pick(id)}>Draft</button>}
              <button type="button" disabled={i === 0} onClick={() => up(i)} aria-label={`Move ${left.get(id)!.name} up`}>▲</button>
              <button type="button" onClick={() => save(waiting.filter(f => f !== id))} aria-label={`Take ${left.get(id)!.name} out of the queue`}>✕</button>
            </span></li>
        ))}</ol>
      )}
      <input className="search" type="search" placeholder="Find a fighter or team" aria-label="Find a fighter or team" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="table-wrap pool"><table>
        <thead><tr><th>Fighter</th><th className="wide">CPU team</th><th className="n"><ColHead tip="CPU level: how strong the computer plays this fighter.">Level</ColHead></th><th aria-label="Actions" /></tr></thead>
        <tbody>{shown.map(f => (
          <tr key={f.id}><td><FighterLink f={f} level={false} /></td><td className="wide">{f.team ?? 'No team'}</td><td className="n">{f.level}</td>
            <td className="n"><span className="acts">
              {myTurn && <button type="button" className="on" disabled={busy} onClick={() => pick(f.id)} aria-label={`Draft ${f.name}`}>Draft</button>}
              <button type="button" disabled={waiting.includes(f.id)} onClick={() => save([...waiting, f.id])} aria-label={`Queue ${f.name}`}>{waiting.includes(f.id) ? 'Queued' : 'Queue'}</button>
            </span></td></tr>
        ))}</tbody>
      </table></div>
      {!shown.length && <p>No fighters match “{query}”.</p>}
    </section>
  );
}
