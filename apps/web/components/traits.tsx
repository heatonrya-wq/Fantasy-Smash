'use client';
import { useState } from 'react';
import { GETTING_OLD, PAYMENTS } from '../../api/src/domain/traitPoints';
import { Price, TraitName } from './trait-card';
import { TypeSign } from './trait-type';
import { barred, fits, givesPoints, left, losses, payChoices, pickText, points, priceText, type TraitList, type TraitPick, type Thing, type TraitCopy } from '../lib/traits';

const PAY_NAMES = { levels: 'CPU level', percent: 'Starts every stock at', launched: 'Launched further', stocks: 'Stocks' };
type Props = { fighters: Thing[]; list: TraitList; copies: TraitCopy[]; value: TraitPick[]; closed: boolean; onChange: (next: TraitPick[]) => void };

/** What each fighter holds. The long lists are only made for the fighter that is open. */
export function Traits(p: Props) {
  return <section><h2>Traits</h2><ul className="owned">{p.fighters.map(f => <Holder key={f.id} fighter={f} {...p} />)}</ul></section>;
}

function Holder({ fighter, list, copies, value, closed, onChange }: Props & { fighter: Thing }) {
  const [open, setOpen] = useState(false), pick = value.find(p => p.fighter === fighter.id) ?? { fighter: fighter.id }, { main, extras, pay = {} } = pick, stays = !!fighter.age && list.extra.some(x => x.id === GETTING_OLD);
  const set = (next: TraitPick) => onChange([...value.filter(p => p.fighter !== fighter.id), next]);
  const taken = new Set(value.filter(p => p.fighter !== fighter.id).map(p => p.main)), number = typeof main === 'string' ? copies.find(c => c.id === main)?.trait : main, primary = list.main.find(x => x.id === number);
  const has = primary ? left(list, primary, extras ?? [], pay, fighter.level) : 0, more = primary && extras ? fits(list, primary, extras, pay, fighter.level) : [];
  const lost = losses(pick, list, fighter.level);
  const choose = (v: string) => set(v === '' ? { fighter: fighter.id } : v === 'none' ? { fighter: fighter.id, main: null } : { fighter: fighter.id, main: /^\d+$/.test(v) ? Number(v) : v });
  return <li><span><b>{fighter.name}</b> {primary && <><TypeSign type={primary.type} />{' '}</>}<span className="small muted">{pickText(pick, list, copies)}</span></span>
    {!closed && <button type="button" aria-expanded={open} aria-label={`Change the traits of ${fighter.name}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button>}
    {open && !closed && <div className="holder">
      <label>Main trait<select value={main === null ? 'none' : String(main ?? '')} onChange={x => choose(x.target.value)}><option value="">At random</option><option value="none">None</option>
        {copies.length > 0 && <optgroup label="Yours">{copies.map(c => <option key={c.id} value={c.id} disabled={taken.has(c.id)}>{c.name}, level {c.level} · {c.type}{!!c.price && ` · ${priceText(c.price)}`}</option>)}</optgroup>}
        <optgroup label="New, from level 1">{list.main.map(x => <option key={x.id} value={x.id}>{x.name} · {x.type}{x.effect && ` · ${x.effect}`}{x.price !== 0 && ` · ${priceText(x.price)}`}</option>)}</optgroup></select></label>
      {primary && <p className="small"><TraitName id={primary.id} name={primary.name} type={primary.type} level={copies.find(c => c.id === main)?.level} price={primary.price} /> <span className="muted">{primary.price !== 0 && <><Price price={primary.price}>{priceText(primary.price).replace(/^./, c => c.toUpperCase())}</Price>. </>}At level 99: attack {primary.attack}, defense {primary.defense}.</span></p>}
      {primary && <>
        <label>Extra traits<select value={extras ? 'own' : ''} onChange={x => set({ fighter: fighter.id, main, ...(x.target.value ? { extras: stays ? [GETTING_OLD] : [] } : {}) })}><option value="">At random</option><option value="own">My choice</option></select></label>
        {extras && <><p className="points-left" role="status"><b className={has < 0 ? 'bad' : 'good'}>{has < 0 ? `${points(-has)} short` : `${points(has)} left`}</b>{list.testPrices && <span className="small muted">test prices</span>}</p>
        <div className="two-sides">{(['Gives points', 'Takes points'] as const).map((name, takes) => {
          const mine = extras.flatMap(id => list.extra.find(x => x.id === id && givesPoints(x) === !takes) ?? []), can = more.filter(s => givesPoints(s) === !takes), out = list.extra.flatMap(s => { const why = givesPoints(s) === !takes && !extras.includes(s.id) && barred(list, primary, extras, s); return why ? [{ ...s, why }] : []; });
          return <div key={name}><h3>{name}</h3>
            {!takes && <div className="payments">{PAYMENTS.map(k => ({ k, choices: payChoices(k, list, fighter.level ?? 1) })).filter(x => x.choices.length > 1).map(({ k, choices }) => <label key={k}>{PAY_NAMES[k]}<select value={pay[k] ?? 0} onChange={x => set({ ...pick, pay: { ...pay, [k]: Number(x.target.value) } })}>{choices.map(c => <option key={c.value} value={c.value}>{c.text}</option>)}</select></label>)}</div>}
            {primary.price !== 0 && givesPoints(primary) === !takes && <p className="small">{primary.name} · <Price price={primary.price}>{priceText(primary.price)}</Price></p>}
            <div className="chips">{mine.map(s => <span key={s.id} className="chip"><TraitName id={s.id} name={s.name} price={s.price} /> · <Price price={s.price}>{priceText(s.price)}</Price> {s.id === GETTING_OLD && stays ? <span className="small muted">for good, now {fighter.age}%</span> : <button type="button" aria-label={`Remove ${s.name}`} onClick={() => set({ ...pick, extras: extras.filter(x => x !== s.id) })}>×</button>}</span>)}</div>
            {can.length + out.length > 0 && <label>{takes ? 'Add a positive trait' : 'Add a negative trait'}<select value="" onChange={x => set({ ...pick, extras: [...extras, Number(x.target.value)] })}><option value="">Choose</option>{can.map(s => <option key={s.id} value={s.id}>{s.name}{s.effect && ` · ${s.effect}`} · {priceText(s.price)}</option>)}{out.map(s => <option key={s.id} disabled>{s.name} · {s.why}</option>)}</select></label>}</div>; })}</div>
          {lost.length > 0 && <p><b>This week {fighter.name} {lost.join(', ')}.</b></p>}</>}
      </>}
    </div>}
  </li>;
}
