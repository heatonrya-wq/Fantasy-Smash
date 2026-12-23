'use client';
import { useState } from 'react';
import { TypeSign } from './trait-type';
import { fits, left, pickText, points, priceText, type TraitList, type TraitPick, type Thing, typesOwned, type TraitCopy } from '../lib/traits';

type Props = { fighters: Thing[]; list: TraitList; copies: TraitCopy[]; value: TraitPick[]; closed: boolean; /** This week's opponents and the main traits they are known to own. */ rivals?: Array<{ name: string; traits: TraitCopy[] }>; onChange: (next: TraitPick[]) => void };

/** What each fighter holds. The long lists are only made for the fighter that is open. */
export function Traits(p: Props) {
  return <section><h2>Traits</h2><ul className="owned">{p.fighters.map(f => <Holder key={f.id} fighter={f} {...p} />)}</ul></section>;
}

function Holder({ fighter, list, copies, value, closed, rivals = [], onChange }: Props & { fighter: Thing }) {
  const [open, setOpen] = useState(false), pick = value.find(p => p.fighter === fighter.id) ?? { fighter: fighter.id }, { main, extras } = pick;
  const set = (next: TraitPick) => onChange([...value.filter(p => p.fighter !== fighter.id), next]);
  const taken = new Set(value.filter(p => p.fighter !== fighter.id).map(p => p.main)), number = typeof main === 'string' ? copies.find(c => c.id === main)?.trait : main, primary = list.main.find(x => x.id === number);
  const has = primary ? left(list, primary, extras ?? []) : 0, more = primary && extras ? fits(list, primary, extras) : [];
  const choose = (v: string) => set(v === '' ? { fighter: fighter.id } : v === 'none' ? { fighter: fighter.id, main: null } : { fighter: fighter.id, main: /^\d+$/.test(v) ? Number(v) : v });
  return <li><span><b>{fighter.name}</b> {primary && <><TypeSign type={primary.type} />{' '}</>}<span className="small muted">{pickText(pick, list, copies)}</span></span>
    {!closed && <button type="button" aria-expanded={open} aria-label={`Change the traits of ${fighter.name}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button>}
    {open && !closed && <div className="holder">
      <label>Main trait<select value={main === null ? 'none' : String(main ?? '')} onChange={x => choose(x.target.value)}><option value="">At random</option><option value="none">None</option>
        {copies.length > 0 && <optgroup label="Yours">{copies.map(c => <option key={c.id} value={c.id} disabled={taken.has(c.id)}>{c.name}, level {c.level} · {c.type}</option>)}</optgroup>}
        <optgroup label="New, from level 1">{list.main.map(x => <option key={x.id} value={x.id}>{x.name} · {x.type}{x.effect && ` · ${x.effect}`}{x.price !== 0 && ` · ${priceText(x.price, list.testPrices)}`}</option>)}</optgroup></select></label>
      {primary && <p className="small muted">At level 99: attack {primary.attack}, defense {primary.defense}.</p>}
      {rivals.some(r => r.traits.length > 0) && <div className="small"><span className="muted">This week’s opponents own</span>{rivals.filter(r => r.traits.length > 0).map(r => <p key={r.name}>{r.name}: {typesOwned(r.traits).map(([type, n], i) => <span key={type}>{i > 0 && ', '}{n} <TypeSign type={type} /></span>)}</p>)}</div>}
      {primary && <>
        <label>Extra traits<select value={extras ? 'own' : ''} onChange={x => set({ fighter: fighter.id, main, ...(x.target.value ? { extras: [] } : {}) })}><option value="">At random</option><option value="own">My choice</option></select></label>
        {extras && <><div className="chips">{extras.map(id => { const s = list.extra.find(x => x.id === id); return <button key={id} type="button" aria-label={`Remove ${s?.name}`} title={s ? priceText(s.price, list.testPrices) : undefined} onClick={() => set({ ...pick, extras: extras.filter(x => x !== id) })}>{s?.name} ×</button>; })}</div>
          <p className={has < 0 ? 'small bad' : 'small muted'} role="status">{has < 0 ? `${points(-has)} short` : `${points(has)} left`}</p>
          {more.length > 0 && <label>Add an extra trait<select value="" onChange={x => set({ ...pick, extras: [...extras, Number(x.target.value)] })}><option value="">Choose</option>
            {([['Negative', more.filter(s => s.price < 0)], ['Good', more.filter(s => s.price >= 0)]] as const).map(([name, group]) => group.length > 0 && <optgroup key={name} label={name}>{group.map(s => <option key={s.id} value={s.id}>{s.name}{s.effect && ` · ${s.effect}`} · {priceText(s.price, list.testPrices)}</option>)}</optgroup>)}</select></label>}</>}
      </>}
    </div>}
  </li>;
}
