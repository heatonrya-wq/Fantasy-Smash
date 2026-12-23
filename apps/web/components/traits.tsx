'use client';
import { useState } from 'react';
import { PAYMENTS } from '../../api/src/domain/traitPoints';
import { fits, left, payChoices, payText, pickText, points, priceText, type TraitList, type TraitPick, type Thing, type TraitCopy } from '../lib/traits';

const PAY_NAMES = { levels: 'CPU level', percent: 'Starts every stock at', launched: 'Launched further', stocks: 'Stocks' };
type Props = { fighters: Thing[]; list: TraitList; copies: TraitCopy[]; value: TraitPick[]; closed: boolean; onChange: (next: TraitPick[]) => void };

/** What each fighter holds. The long lists are only made for the fighter that is open. */
export function Traits(p: Props) {
  return <section><h2>Traits</h2><ul className="owned">{p.fighters.map(f => <Holder key={f.id} fighter={f} {...p} />)}</ul></section>;
}

function Holder({ fighter, list, copies, value, closed, onChange }: Props & { fighter: Thing }) {
  const [open, setOpen] = useState(false), pick = value.find(p => p.fighter === fighter.id) ?? { fighter: fighter.id }, { main, extras, pay = {} } = pick;
  const set = (next: TraitPick) => onChange([...value.filter(p => p.fighter !== fighter.id), next]);
  const taken = new Set(value.filter(p => p.fighter !== fighter.id).map(p => p.main)), number = typeof main === 'string' ? copies.find(c => c.id === main)?.trait : main, primary = list.main.find(x => x.id === number);
  const has = primary ? left(list, primary, extras ?? [], pay) : 0, more = primary && extras ? fits(list, primary, extras, pay) : [];
  const choose = (v: string) => set(v === '' ? { fighter: fighter.id } : v === 'none' ? { fighter: fighter.id, main: null } : { fighter: fighter.id, main: /^\d+$/.test(v) ? Number(v) : v });
  return <li><span><b>{fighter.name}</b> <span className="small muted">{pickText(pick, list, copies)}</span></span>
    {!closed && <button type="button" aria-expanded={open} aria-label={`Change the traits of ${fighter.name}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button>}
    {open && !closed && <div className="holder">
      <label>Main trait<select value={main === null ? 'none' : String(main ?? '')} onChange={x => choose(x.target.value)}><option value="">At random</option><option value="none">None</option>
        {copies.length > 0 && <optgroup label="Yours">{copies.map(c => <option key={c.id} value={c.id} disabled={taken.has(c.id)}>{c.name}, level {c.level}</option>)}</optgroup>}
        <optgroup label="New, from level 1">{list.main.map(x => <option key={x.id} value={x.id}>{x.name}{x.effect && ` · ${x.effect}`}{x.price !== 0 && ` · ${priceText(x.price, list.testPrices)}`}</option>)}</optgroup></select></label>
      {primary && <p className="small muted">{primary.type[0]!.toUpperCase() + primary.type.slice(1)} type. At level 99: attack {primary.attack}, defense {primary.defense}.</p>}
      {primary && <>
        <label>Extra traits<select value={extras ? 'own' : ''} onChange={x => set({ fighter: fighter.id, main, ...(x.target.value ? { extras: [] } : {}) })}><option value="">At random</option><option value="own">My choice</option></select></label>
        {extras && <><div className="two-sides">{(['Gives points', 'Takes points'] as const).map((name, takes) => {
          const mine = extras.flatMap(id => list.extra.find(x => x.id === id && (x.price >= 0) === !!takes) ?? []), can = more.filter(s => (s.price >= 0) === !!takes);
          return <div key={name}><h3>{name}</h3>
            {!takes && PAYMENTS.map(k => ({ k, choices: payChoices(k, list, fighter.level ?? 1) })).filter(x => x.choices.length > 1).map(({ k, choices }) => <label key={k}>{PAY_NAMES[k]}<select value={pay[k] ?? 0} onChange={x => set({ ...pick, pay: { ...pay, [k]: Number(x.target.value) } })}>{choices.map(c => <option key={c.value} value={c.value}>{c.text}</option>)}</select></label>)}
            {!!takes && primary.price !== 0 && <p className="small">{primary.name} · {priceText(primary.price, list.testPrices)}</p>}
            <div className="chips">{mine.map(s => <button key={s.id} type="button" aria-label={`Remove ${s.name}`} onClick={() => set({ ...pick, extras: extras.filter(x => x !== s.id) })}>{s.name} · {priceText(s.price, list.testPrices)} ×</button>)}</div>
            {can.length > 0 && <label>{takes ? 'Add a good trait' : 'Add a negative trait'}<select value="" onChange={x => set({ ...pick, extras: [...extras, Number(x.target.value)] })}><option value="">Choose</option>{can.map(s => <option key={s.id} value={s.id}>{s.name}{s.effect && ` · ${s.effect}`} · {priceText(s.price, list.testPrices)}</option>)}</select></label>}</div>; })}</div>
          {payText(pay).length > 0 && <p className="small"><b>This week {fighter.name} {payText(pay, fighter.level).map(x => (/^\d/.test(x) ? `has ${x}` : /^launched/.test(x) ? `is ${x}` : x)).join(', ')}.</b></p>}
          <p className={has < 0 ? 'small bad' : 'small muted'} role="status">{has < 0 ? `${points(-has)} short` : `${points(has)} left`}</p></>}
      </>}
    </div>}
  </li>;
}
