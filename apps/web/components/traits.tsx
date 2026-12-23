'use client';
import { useState } from 'react';
import { fits, pickText, type TraitList, type TraitPick, type Thing, type TraitCopy } from '../lib/traits';

type Props = { fighters: Thing[]; list: TraitList; copies: TraitCopy[]; value: TraitPick[]; closed: boolean; onChange: (next: TraitPick[]) => void };

/** What each fighter holds. The long lists are only made for the fighter that is open. */
export function Traits(p: Props) {
  return <section><h2>Traits</h2><ul className="owned">{p.fighters.map(f => <Holder key={f.id} fighter={f} {...p} />)}</ul></section>;
}

function Holder({ fighter, list, copies, value, closed, onChange }: Props & { fighter: Thing }) {
  const [open, setOpen] = useState(false), pick = value.find(p => p.fighter === fighter.id) ?? { fighter: fighter.id }, { main, extras } = pick;
  const set = (next: TraitPick) => onChange([...value.filter(p => p.fighter !== fighter.id), next]);
  const taken = new Set(value.filter(p => p.fighter !== fighter.id).map(p => p.main)), number = typeof main === 'string' ? copies.find(c => c.id === main)?.trait : main, primary = list.main.find(x => x.id === number);
  const left = (primary?.slots ?? 0) - (extras ?? []).reduce((n, id) => n + (list.extra.find(x => x.id === id)?.cost ?? 0), 0);
  const choose = (v: string) => set(v === '' ? { fighter: fighter.id } : v === 'none' ? { fighter: fighter.id, main: null } : { fighter: fighter.id, main: /^\d+$/.test(v) ? Number(v) : v });
  return <li><span><b>{fighter.name}</b> <span className="small muted">{pickText(pick, list, copies)}</span></span>
    {!closed && <button type="button" aria-expanded={open} aria-label={`Change the traits of ${fighter.name}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button>}
    {open && !closed && <div className="holder">
      <label>Main trait<select value={main === null ? 'none' : String(main ?? '')} onChange={x => choose(x.target.value)}><option value="">At random</option><option value="none">None</option>
        {copies.length > 0 && <optgroup label="Yours">{copies.map(c => <option key={c.id} value={c.id} disabled={taken.has(c.id)}>{c.name}, level {c.level}</option>)}</optgroup>}
        <optgroup label="New, from level 1">{list.main.map(x => <option key={x.id} value={x.id}>{x.name}{x.effect && ` · ${x.effect}`} · {x.slots} {x.slots === 1 ? 'slot' : 'slots'}</option>)}</optgroup></select></label>
      {primary && <p className="small muted">{primary.type[0]!.toUpperCase() + primary.type.slice(1)} type. At level 99: attack {primary.attack}, defense {primary.defense}.</p>}
      {primary && primary.slots > 0 && <>
        <label>Extra traits<select value={extras ? 'own' : ''} onChange={x => set({ fighter: fighter.id, main, ...(x.target.value ? { extras: [] } : {}) })}><option value="">At random</option><option value="own">My choice</option></select></label>
        {extras && <><div className="chips">{extras.map(id => { const s = list.extra.find(x => x.id === id); return <button key={id} type="button" aria-label={`Remove ${s?.name}`} onClick={() => set({ ...pick, extras: extras.filter(x => x !== id) })}>{s?.name} ×</button>; })}</div>
          {left > 0 && <label>Add an extra trait ({left} {left === 1 ? 'slot' : 'slots'} left)<select value="" onChange={x => set({ ...pick, extras: [...extras, Number(x.target.value)] })}><option value="">Choose</option>{fits(list, extras, left).map(s => <option key={s.id} value={s.id}>{s.name}{s.effect && ` · ${s.effect}`} · {s.cost} {s.cost === 1 ? 'slot' : 'slots'}</option>)}</select></label>}</>}
      </>}
    </div>}
  </li>;
}
