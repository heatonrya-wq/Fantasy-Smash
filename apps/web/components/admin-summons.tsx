'use client';
import * as act from '../app/admin/actions';
import { SUMMONS } from '../lib/summons';
import type { SummonKind, Tools } from '../lib/types';
import { Options, Status, useEdit, type Option } from './admin-forms';

/** A team's Pokémon or Assist Trophies, each in its own box, with at least one. */
export function SummonSlots({ kind, who, value, options, onChange }: { kind: SummonKind; who: string; value: string[]; options: Option[]; onChange: (ids: string[]) => void }) {
  const spare = options.find(o => !value.includes(o.id) && !o.name.includes('(')) ?? options.find(o => !value.includes(o.id));
  return (<>
    {value.map((v, i) => <div key={i} className="slot"><select aria-label={`${SUMMONS[kind].one} ${i + 1} of ${who}`} value={v} onChange={x => onChange(value.map((y, j) => (j === i ? x.target.value : y)))}><Options list={options} /></select>
      {value.length > 1 && <button type="button" aria-label={`Remove ${options.find(o => o.id === v)?.name}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</button>}</div>)}
    {spare && <button type="button" onClick={() => onChange([...value, spare.id])}>Add {SUMMONS[kind].a}</button>}
  </>);
}

type Shown = NonNullable<Tools['summons']>;
type Rule = Pick<Shown['kinds'][number], 'on' | 'each' | 'leftOut'>;

/** Teams' own Pokémon and Assist Trophies: on or off, how many, which are left out, and dealing again. Open until the first match locks. */
export function SummonsForm({ seasonId, summons }: { seasonId: string; summons: Shown }) {
  const saved = Object.fromEntries(summons.kinds.map(k => [k.kind, { on: k.on, each: k.each, leftOut: k.leftOut }])) as Record<SummonKind, Rule>;
  const e = useEdit(saved), v = e.value, all = summons.kinds.map(k => SUMMONS[k.kind].many).join(' and ');
  const set = (kind: SummonKind, change: Partial<Rule>) => e.set({ [kind]: { ...v[kind], ...change } } as Partial<typeof saved>);
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => act.saveSummons(seasonId, e.changes)); }}>
      <p className="small muted">Each team is dealt its own {all} at random. When a fighter opens {summons.kinds.map(k => SUMMONS[k.kind].from).join(' or ')}, one of its own team’s comes out. To move one, use One team or All teams.</p>
      {summons.locked && <p className="notice">The season’s first match has locked, so these settings can’t change any more. You can still move {all} between teams.</p>}
      {summons.kinds.map(k => {
        const rule = v[k.kind], { many } = SUMMONS[k.kind], left = k.list.length - rule.leftOut.length, most = Math.floor(left / k.teams);
        return (
          <fieldset key={k.kind} disabled={summons.locked}><legend>{many}</legend>
            <label className="check"><input type="checkbox" checked={rule.on} onChange={x => set(k.kind, { on: x.target.checked, each: Math.max(1, Math.min(rule.each || 2, most)) })} /> Teams have their own {many}</label>
            {rule.on && (<>
              <label>How many {many} each team gets<input type="number" required min={1} max={Math.max(1, most)} value={Number.isNaN(rule.each) ? '' : rule.each} onChange={x => set(k.kind, { each: x.target.valueAsNumber })} />
                <span className="small muted">{most ? `Up to ${most} each. ${Math.max(0, left - (rule.each || 0) * k.teams)} would be left on waivers.` : 'Too many are left out: there isn’t one for every team.'} A new number deals them all again.</span></label>
              <details><summary>Leave some out ({rule.leftOut.length})</summary>
                <div className="pick-grid">{k.list.map(s => <label key={s.id} className="check"><input type="checkbox" checked={rule.leftOut.includes(s.slug)}
                  onChange={x => set(k.kind, { leftOut: x.target.checked ? [...rule.leftOut, s.slug].sort() : rule.leftOut.filter(y => y !== s.slug) })} /> {s.name}</label>)}</div>
                <span className="small muted">Nobody can have these. A team that has one now gets another at random.</span></details>
            </>)}
          </fieldset>
        );
      })}
      {!summons.locked && <div className="row actions">
        <button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save'}</button>
        {summons.kinds.some(k => k.on) && <button type="button" disabled={e.busy || e.changed} onClick={() => { if (confirm(`Deal every team new ${all}? What they have now goes back.`)) e.run(() => act.saveSummons(seasonId, { redeal: true })); }}>Deal again</button>}
      </div>}
      <Status state={e.state} done="Saved. You can undo it in History until the first match locks." />
    </form>
  );
}
