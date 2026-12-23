'use client';
import { useState } from 'react';
import { fits, pickText, type SpiritList, type SpiritPick, type Thing, type SpiritCopy } from '../lib/spirits';

type Props = { fighters: Thing[]; list: SpiritList; copies: SpiritCopy[]; value: SpiritPick[]; closed: boolean; onChange: (next: SpiritPick[]) => void };

/** What each fighter holds. The long lists are only made for the fighter that is open. */
export function Spirits(p: Props) {
  return <section><h2>Traits</h2><ul className="owned">{p.fighters.map(f => <Holder key={f.id} fighter={f} {...p} />)}</ul></section>;
}

function Holder({ fighter, list, copies, value, closed, onChange }: Props & { fighter: Thing }) {
  const [open, setOpen] = useState(false), pick = value.find(p => p.fighter === fighter.id) ?? { fighter: fighter.id }, { spirit, supports } = pick;
  const set = (next: SpiritPick) => onChange([...value.filter(p => p.fighter !== fighter.id), next]);
  const taken = new Set(value.filter(p => p.fighter !== fighter.id).map(p => p.spirit)), number = typeof spirit === 'string' ? copies.find(c => c.id === spirit)?.spirit : spirit, primary = list.primaries.find(x => x.id === number);
  const left = (primary?.slots ?? 0) - (supports ?? []).reduce((n, id) => n + (list.supports.find(x => x.id === id)?.cost ?? 0), 0);
  const choose = (v: string) => set(v === '' ? { fighter: fighter.id } : v === 'none' ? { fighter: fighter.id, spirit: null } : { fighter: fighter.id, spirit: /^\d+$/.test(v) ? Number(v) : v });
  return <li><span><b>{fighter.name}</b> <span className="small muted">{pickText(pick, list, copies)}</span></span>
    {!closed && <button type="button" aria-expanded={open} aria-label={`Change the traits of ${fighter.name}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button>}
    {open && !closed && <div className="holder">
      <label>Main trait<select value={spirit === null ? 'none' : String(spirit ?? '')} onChange={x => choose(x.target.value)}><option value="">At random</option><option value="none">None</option>
        {copies.length > 0 && <optgroup label="Yours">{copies.map(c => <option key={c.id} value={c.id} disabled={taken.has(c.id)}>{c.name}, level {c.level}</option>)}</optgroup>}
        <optgroup label="New, from level 1">{list.primaries.map(x => <option key={x.id} value={x.id}>{x.name}{x.effect && ` · ${x.effect}`} · {x.slots} {x.slots === 1 ? 'slot' : 'slots'}</option>)}</optgroup></select></label>
      {primary && <p className="small muted">{primary.type[0]!.toUpperCase() + primary.type.slice(1)} type. At level 99: attack {primary.attack}, defense {primary.defense}.</p>}
      {primary && primary.slots > 0 && <>
        <label>Extra traits<select value={supports ? 'own' : ''} onChange={x => set({ fighter: fighter.id, spirit, ...(x.target.value ? { supports: [] } : {}) })}><option value="">At random</option><option value="own">My choice</option></select></label>
        {supports && <><div className="chips">{supports.map(id => { const s = list.supports.find(x => x.id === id); return <button key={id} type="button" aria-label={`Remove ${s?.name}`} onClick={() => set({ ...pick, supports: supports.filter(x => x !== id) })}>{s?.name} ×</button>; })}</div>
          {left > 0 && <label>Add an extra trait ({left} {left === 1 ? 'slot' : 'slots'} left)<select value="" onChange={x => set({ ...pick, supports: [...supports, Number(x.target.value)] })}><option value="">Choose</option>{fits(list, supports, left).map(s => <option key={s.id} value={s.id}>{s.name}{s.effect && ` · ${s.effect}`} · {s.cost} {s.cost === 1 ? 'slot' : 'slots'}</option>)}</select></label>}</>}
      </>}
    </div>}
  </li>;
}
