'use client';
import { Fragment, useState, useTransition } from 'react';
import { answerTrade, makeKey, offerTrade, revokeKey, saveClaims, saveWeek, type As, type Done } from '../app/leagues/[id]/manage/actions';
import { etDay, etTime } from '../lib/format';
import { KIND_NAMES, KINDS, OUT, placedIn, planOf, planStops, swapsIn, type Choices, type Kind, type OwnerKey, type OwnerMatch, type OwnerWeek, type Thing, type Things } from '../lib/manager';
import { MIN_STAGES } from '../../api/src/domain/managerRules';
import { GETTING_OLD } from '../../api/src/domain/traitPoints';
import { points, priceText, type TraitCopy, type TraitList } from '../lib/traits';
import { Checks, Status, useEdit } from './admin-forms';
import { LocalTime } from './local-time';
import { Price, TraitName, TraitText } from './trait-card';
import { TraitRivals } from './trait-rivals';
import { TypeSign } from './trait-type';
import { StageName } from './stages';
import { Traits } from './traits';
import { Why } from './tip';

const when = (at: string) => `${etDay(at)}, ${etTime(at)}`;
const title = (x: Thing) => (x.level ? `${x.name}, level ${x.level}${x.age ? `, getting old: starts at ${x.age}%` : ''}` : x.name);
const traitTitle = (x: TraitCopy) => `${x.name}, level ${x.level}${x.price ? `, ${priceText(x.price)}` : ''}`;
const flat = (t: Things): Thing[] => [...KINDS.flatMap(k => t[k]), ...(t.traits ?? [])];
const TABS = { plan: 'Week plan', matches: 'Matches', trades: 'Trades', claims: 'Claims', keys: 'AI access' } as const;
type Tab = keyof typeof TABS;

/** Everything an owner decides in a manager season. */
export function ManageTeams({ w, as, keys, traits, start = 'plan' }: { start?: Tab; w: OwnerWeek; as: As; keys: OwnerKey[]; traits?: TraitList }) {
  const [tab, setTab] = useState<Tab>(start), open = w.trades.filter(t => t.status === 'offered' && t.to === w.you.owner).length, tabs = (Object.keys(TABS) as Tab[]).filter(t => t !== 'keys' || !as.stepIn);
  return <div className="manage">
    <div className="seg" role="group" aria-label="What to manage">{tabs.map(t => <button key={t} type="button" aria-pressed={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{TABS[t]}{t === 'trades' && open > 0 && ` (${open})`}</button>)}</div>
    {tab === 'plan' && (w.plan ? <Plan key={w.plan.version} w={w} as={as} list={traits} /> : <p className="notice">There is no plan for this week.</p>)}
    {tab === 'matches' && <Matches w={w} as={as} />}
    {tab === 'trades' && <Trades w={w} as={as} />}
    {tab === 'claims' && <Claims key={JSON.stringify(w.claims)} w={w} as={as} />}
    {tab === 'keys' && <Keys keys={keys} as={as} />}
  </div>;
}

function Plan({ w, as, list }: { w: OwnerWeek; as: As; list?: TraitList }) {
  const plan = w.plan!, e = useEdit({ at: placedIn(w), homesOut: plan.teams.flatMap(t => t.homesOut), traits: plan.traits ?? [] }), { at, homesOut } = e.value, stops = planStops(w, at, homesOut), closed = plan.locked || w.season.week < (w.season.openWeek ?? Infinity);
  const fixed = closed || (!!w.season.fightersLockAt && w.season.fightersLockAt < w.now);
  const made = fixed ? null : swapsIn(w, at), thing = new Map(w.yours.fighters.map(f => [f.id, f.name]));
  const put = (id: string, to: string) => e.set({ at: { ...at, [id]: to } });
  return <form onSubmit={x => { x.preventDefault(); const aging = w.yours.fighters.filter(f => !f.age && e.value.traits.some(p => p.fighter === f.id && p.extras?.includes(GETTING_OLD))).map(f => f.name); if (!aging.length || confirm(`Save the plan? Once this week locks, ${aging.join(' and ')} will be Getting Old for the rest of the season.`)) e.run(() => saveWeek(as, planOf(w, at, homesOut, e.value.traits))); }}>
    <p className="small muted">{closed ? 'This week has locked.' : plan.locksAt && `Locks ${when(plan.locksAt)}. Empty places are filled at random.`}{!closed && fixed && ' Fighters stay where they are for the rest of the season.'}</p>
    <div className="table-wrap fit"><table className="stack"><thead><tr><th>Team</th>{KINDS.filter(k => w.yours[k].length).map(k => <th key={k} className="n">{KIND_NAMES[k]}</th>)}</tr></thead>
      <tbody>{plan.teams.map(t => <tr key={t.team}><td>{t.name}</td>{KINDS.filter(k => w.yours[k].length).map(k => <td key={k} className="n" data-label={KIND_NAMES[k]}>{w.yours[k].filter(x => at[x.id] === t.team).length}{k === 'fighters' && ` of ${w.season.teamSize}`}</td>)}</tr>)}</tbody></table></div>
    {KINDS.filter(k => w.yours[k].length).map(k => <section key={k}><h2>{KIND_NAMES[k]}</h2>{k === 'fighters' && made !== null && <p className="small">Team swaps left this week: <b>{Math.max(0, w.plan!.swaps!.most - made)}</b> of {w.plan!.swaps!.most}</p>}<ul className="owned">{w.yours[k].map(x => <li key={x.id}>
      <span><b>{x.name}</b>{x.level && <span className="small muted"> level {x.level}{x.averagePoints != null && `, ${x.averagePoints} points a match`}</span>}</span>
      {x.home && w.season.teamSize > MIN_STAGES && <label className="check small"><input type="checkbox" disabled={closed} checked={!homesOut.includes(x.id)} onChange={c => e.set({ homesOut: c.target.checked ? homesOut.filter(f => f !== x.id) : [...homesOut, x.id] })} /> Use <StageName name={x.home.name} game={w.season.game} link={false} /></label>}
      <select aria-label={`Team for ${x.name}`} disabled={k === 'fighters' ? fixed : closed} value={at[x.id]} onChange={c => put(x.id, c.target.value)}><option value="">At random</option>{plan.teams.map(t => <option key={t.team} value={t.team}>{t.name}</option>)}{(k !== 'fighters' || at[x.id] === OUT) && <option value={OUT}>Left out</option>}</select></li>)}</ul></section>)}
    {!!w.caught && <p className="small">Week {w.caught.week}: {w.caught.traits.map((c, i) => <Fragment key={c.fighter}>{i > 0 && ', '}{thing.get(c.fighter) ?? 'a fighter since traded'} caught <TraitName id={c.trait} name={c.name} /> from {thing.get(c.from) ?? 'a teammate since traded'}</Fragment>)}.</p>}
    {list?.on && !closed && <TraitRivals w={w} />}
    {list?.on && plan.traits && <Traits fighters={w.yours.fighters} list={list} copies={w.yours.traits ?? []} value={e.value.traits} closed={closed} onChange={next => e.set({ traits: next })} />}
    <Checks stops={stops} />
    {!closed && <p className="row actions"><Why reason={!e.busy && (stops[0] ?? (!e.changed && 'Nothing has changed.'))}><button className="on" disabled={e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save plan'}</button></Why><Status state={e.state} /></p>}
  </form>;
}

function Matches({ w, as }: { w: OwnerWeek; as: As }) {
  return w.matches.length ? <div className="grid">{w.matches.map(m => <Match key={`${m.id}:${m.team}:${m.version}`} m={m} w={w} as={as} />)}</div> : <p className="notice">No matches this week.</p>;
}
function Match({ m, w, as }: { m: OwnerMatch; w: OwnerWeek; as: As }) {
  const e = useEdit<Record<string, any>>({ ...m.choices }), v = e.value as Choices, can = (k: keyof Choices) => m.can.includes(k), name = w.owners.flatMap(o => o.teams).find(t => t.team === m.team)?.name;
  const stages = (fighters: Thing[]) => [...new Map(fighters.flatMap(f => (f.home ? [[f.home.id, f.home] as const] : []))).values()], ours = stages(w.yours.fighters), theirs = stages(w.owners.find(o => o.owner === m.against.owner)?.owns.fighters ?? []);
  const ban = (v.ban ?? []).filter(id => theirs.some(s => s.id === id)), songs = ours.filter(s => s.songs.length > 1), closed = m.locked, pick = (k: keyof Choices, to: unknown) => e.set({ [k]: to === '' ? null : to });
  return <form className="card" onSubmit={x => { x.preventDefault(); e.run(() => saveWeek(as, { week: w.season.week, matches: [{ id: m.id, team: m.team, version: m.version, ...e.changes }] })); }}>
    <p><b>{name}</b> {m.home ? 'against' : 'at'} <b>{m.against.name}</b></p>
    <p className="small muted">{when(m.at)}{closed ? ' · locked' : ` · locks ${etTime(m.locksAt)}`}</p>
    <fieldset disabled={closed || e.busy}>
      {can('ban') && theirs.length > 0 && <div><span className="small">Ban, most wanted first</span><div className="chips">{[...ban.map(id => theirs.find(s => s.id === id)!), ...theirs.filter(s => !ban.includes(s.id))].map(s => { const n = ban.indexOf(s.id); return <button key={s.id} type="button" aria-pressed={n >= 0} className={n >= 0 ? 'on' : ''} onClick={() => pick('ban', n >= 0 ? ban.filter(x => x !== s.id) : [...ban, s.id])}>{n >= 0 && `${n + 1}. `}<StageName name={s.name} game={w.season.game} link={false} /></button>; })}</div></div>}
      {can('protect') && <label>Protect<select value={v.protect ?? ''} onChange={x => pick('protect', x.target.value)}><option value="">At random</option>{ours.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      {can('itemFrequency') && <label>Items appear<select value={v.itemFrequency ?? ''} onChange={x => pick('itemFrequency', x.target.value)}><option value="">At random</option>{[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
      {can('smashBalls') && <label>Smash Balls<select value={v.smashBalls === undefined || v.smashBalls === null ? '' : String(v.smashBalls)} onChange={x => pick('smashBalls', x.target.value === '' ? '' : x.target.value === 'true')}><option value="">At random</option><option value="true">On</option><option value="false">Off</option></select></label>}
      {can('songs') && songs.length > 0 && <details><summary>Songs</summary>{songs.map(s => <label key={s.id}><StageName name={s.name} game={w.season.game} link={false} /><select value={v.songs?.[s.id] ?? ''} onChange={x => { const { [s.id]: _, ...rest } = v.songs ?? {}; pick('songs', x.target.value ? { ...rest, [s.id]: x.target.value } : rest); }}><option value="">The game picks</option>{s.songs.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>)}</details>}
      {can('rival') && <label>Rival<select value={v.rival ?? ''} onChange={x => pick('rival', x.target.value)}><option value="">Nobody</option>{w.owners.filter(o => o.owner !== w.you.owner).map(o => <optgroup key={o.owner} label={o.name}>{o.teams.map(t => <option key={t.team} value={t.team}>{t.name}</option>)}</optgroup>)}</select></label>}
    </fieldset>
    {!closed && <p className="row actions"><Why reason={!e.busy && !e.changed && 'Nothing has changed.'}><button className="on" disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save'}</button></Why><Status state={e.state} /></p>}
  </form>;
}

const TRADE_STATUS: Record<string, string> = { accepted: 'Accepted', undone: 'Undone by an admin', rejected: 'Turned down', cancelled: 'Taken back', dead: 'Ended' };
function Trades({ w, as }: { w: OwnerWeek; as: As }) {
  const [busy, start] = useTransition(), [state, setState] = useState<Done>({}), names = new Map([...w.owners.flatMap(o => flat(o.owns)), ...flat(w.free)].map(x => [x.id, title(x)])), owner = new Map(w.owners.map(o => [o.owner, o.name])), traits = new Map([...w.owners.flatMap(o => o.owns.traits ?? []), ...(w.yours.traits ?? [])].map(x => [x.id, x])), known = [...traits.values()].map(x => ({ id: x.trait, name: x.name, type: x.type }));
  const trait = (x: TraitCopy) => <><TraitName id={x.trait} name={x.name} type={x.type} level={x.level} price={x.price} />{!!x.price && <> (<Price price={x.price}>{priceText(x.price)}</Price>)</>}</>;
  const list = (ids: string[]) => (ids.length ? ids.map((id, i) => <Fragment key={id}>{i > 0 && ', '}{traits.has(id) ? trait(traits.get(id)!) : names.get(id) ?? 'something'}</Fragment>) : 'nothing'), act = (id: string, answer: 'accept' | 'reject' | 'cancel') => start(async () => setState(await answerTrade(as, id, answer)));
  const offers = w.trades.filter(t => t.status === 'offered'), past = w.trades.filter(t => t.status !== 'offered');
  const said = (t: OwnerWeek['trades'][number]) => t.said?.map((s, i) => <p key={i}>“<TraitText text={s.text} traits={known} />” <span className="small muted">{owner.get(s.by)}, AI</span></p>);
  return <>
    {offers.map(t => { const mine = t.from === w.you.owner; return <div key={t.id} className="card">
      <p>{mine ? <>You offered <b>{owner.get(t.to)}</b></> : <><b>{owner.get(t.from)}</b> offers you</>}: {list(t.gives)}</p><p>For: {list(t.gets)}</p>{said(t)}
      {t.until && <p className="small muted">Until {when(t.until)}</p>}
      <p className="row actions">{mine ? <button type="button" disabled={busy} onClick={() => act(t.id, 'cancel')}>Take back</button> : <><button type="button" className="on" disabled={busy} onClick={() => { if (confirm('Accept this trade? It is final.')) act(t.id, 'accept'); }}>Accept</button><button type="button" disabled={busy} onClick={() => act(t.id, 'reject')}>Turn down</button></>}</p>
    </div>; })}
    <Status state={state} done="Done." />
    {w.owners.find(o => o.owner === w.you.owner)?.out ? <p className="notice">None of your teams can win the title any more, so you can’t trade.</p> : <Offer w={w} as={as} />}
    {past.length > 0 && <details><summary>Past trades</summary><ul>{past.map(t => <li key={t.id}>{owner.get(t.from)} gave {list(t.gives)}. {owner.get(t.to)} gave {list(t.gets)}. {TRADE_STATUS[t.status] ?? t.status}{t.status === 'accepted' && t.fromWeek && `, from week ${t.fromWeek}`}{t.status === 'undone' && t.undoneFromWeek && `, from week ${t.undoneFromWeek}`}.{said(t)}</li>)}</ul></details>}
  </>;
}
function Offer({ w, as }: { w: OwnerWeek; as: As }) {
  const others = w.owners.filter(o => o.owner !== w.you.owner && !o.out), e = useEdit({ to: others[0]?.owner ?? '', gives: [] as string[], gets: [] as string[], until: '' }), v = e.value, them = others.find(o => o.owner === v.to);
  if (!them) return null;
  const locked = !!w.season.fightersLockAt && w.season.fightersLockAt < w.now, count = (ids: string[], t: Things) => t.fighters.filter(f => ids.includes(f.id)).length, out = count(v.gives, w.yours), back = count(v.gets, them.owns);
  const stop = !v.gives.length && !v.gets.length ? 'Choose something to trade.' : out !== back ? 'Trade the same number of fighters both ways.' : null;
  const side = (label: string, things: Things, key: 'gives' | 'gets') => <fieldset><legend>{label}</legend>{KINDS.filter(k => things[k].length && !(k === 'fighters' && locked)).map(k => <details key={k} open={k === 'fighters'}><summary>{KIND_NAMES[k]}</summary>{things[k].map(x => <label key={x.id} className="check"><input type="checkbox" checked={v[key].includes(x.id)} onChange={c => e.set({ [key]: c.target.checked ? [...v[key], x.id] : v[key].filter(i => i !== x.id) })} /> {title(x)}</label>)}</details>)}
    {!!things.traits?.length && <details><summary>Main traits</summary>{things.traits.map(x => <div key={x.id} className="trait-pick"><label className="check"><input type="checkbox" disabled={x.unseen} checked={v[key].includes(x.id)} onChange={c => e.set({ [key]: c.target.checked ? [...v[key], x.id] : v[key].filter(i => i !== x.id) })} /> {traitTitle(x)} <TypeSign type={x.type} />{x.unseen && ' (after its first match)'}</label> <small><TraitName id={x.trait} name="What it does" price={x.price} /></small></div>)}</details>}</fieldset>;
  return <form className="card" onSubmit={x => { x.preventDefault(); e.run(() => offerTrade(as, { ...v, until: v.until || null })); }}>
    <h2>Offer a trade</h2>
    <label>To<select value={v.to} onChange={x => e.set({ to: x.target.value, gets: [] })}>{others.map(o => <option key={o.owner} value={o.owner}>{o.name}{o.computer && ' (AI)'}</option>)}</select></label>
    <div className="two-sides">{side('You give', w.yours, 'gives')}{side('You get', them.owns, 'gets')}</div>
    <LocalTime label="Ends (optional)" value={v.until} onChange={until => e.set({ until })} />
    <p className="row actions"><Why reason={!e.busy && stop}><button className="on" disabled={e.busy || !!stop}>{e.busy ? 'Sending…' : 'Send offer'}</button></Why><Status state={e.state} done="Sent." /></p>
  </form>;
}

function Claims({ w, as }: { w: OwnerWeek; as: As }) {
  const shut = !as.stepIn && w.owners.find(o => o.owner === w.you.owner)?.out;
  const saved = w.claims.filter(c => c.status === 'pending').map(({ get, drop }) => ({ get, drop })), e = useEdit({ claims: saved }), { claims } = e.value, kinds = KINDS.filter(k => w.free[k].length && w.yours[k].length && !(k === 'fighters' && w.season.fightersLockAt && w.season.fightersLockAt < w.now));
  const [kind, setKind] = useState<Kind | undefined>(kinds[0]), [get, setGet] = useState(''), [drop, setDrop] = useState(''), name = new Map([...flat(w.free), ...flat(w.yours)].map(x => [x.id, title(x)])), won = w.claims.filter(c => c.status === 'won');
  const move = (i: number, by: number) => { const next = [...claims], [c] = next.splice(i, 1); next.splice(i + by, 0, c!); e.set({ claims: next }); };
  const before = won.length > 0 && <details><summary>Won before</summary><ul>{won.map(c => <li key={c.id}>Week {c.week}: {name.get(c.get) ?? 'something since traded'}</li>)}</ul></details>;
  if (shut) return <div className="card"><p className="notice">None of your teams can win the title any more, so you can’t claim.</p>{before}</div>;
  return <div className="card">
    <p className="small muted">Settled in this order when the week ends.</p>
    {claims.length > 0 && <ol>{claims.map((c, i) => <li key={`${c.get}${c.drop}`}>{name.get(c.get) ?? 'Somebody owns this now'} for {name.get(c.drop) ?? 'something you no longer own'} <button type="button" disabled={!i} aria-label="Move up" onClick={() => move(i, -1)}>↑</button> <button type="button" onClick={() => e.set({ claims: claims.filter((_, n) => n !== i) })}>Remove</button></li>)}</ol>}
    {kind ? <>
      <label>Kind<select value={kind} onChange={x => { setKind(x.target.value as Kind); setGet(''); setDrop(''); }}>{kinds.map(k => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select></label>
      <label>Claim<select value={get} onChange={x => setGet(x.target.value)}><option value="">Choose</option>{w.free[kind].map(x => <option key={x.id} value={x.id}>{title(x)}</option>)}</select></label>
      <label>Give up<select value={drop} onChange={x => setDrop(x.target.value)}><option value="">Choose</option>{w.yours[kind].map(x => <option key={x.id} value={x.id}>{title(x)}</option>)}</select></label>
      <p className="row actions"><button type="button" disabled={!get || !drop || claims.some(c => c.get === get && c.drop === drop)} onClick={() => { e.set({ claims: [...claims, { get, drop }] }); setGet(''); setDrop(''); }}>Add</button></p>
    </> : <p className="notice">There is nothing to claim.</p>}
    <p className="row actions"><Why reason={!e.busy && !e.changed && 'Nothing has changed.'}><button type="button" className="on" disabled={e.busy || !e.changed} onClick={() => e.run(() => saveClaims(as, claims))}>{e.busy ? 'Saving…' : 'Save claims'}</button></Why><Status state={e.state} /></p>
    {before}
  </div>;
}

function Keys({ keys, as }: { keys: OwnerKey[]; as: As }) {
  const [busy, start] = useTransition(), [name, setName] = useState(''), [made, setMade] = useState<string | null>(null), [state, setState] = useState<Done>({});
  return <div className="card">
    <p>A key lets an AI run your teams this season. Whoever has it can trade for you.</p>
    <ul className="owned">{keys.map(k => <li key={k.id}><span><b>{k.name}</b> <span className="small muted">ends in {k.lastFour}{k.lastUsedAt ? `, used ${when(k.lastUsedAt)}` : ', never used'}</span></span><button type="button" disabled={busy} onClick={() => { if (confirm(`Revoke ${k.name}? It stops working at once.`)) start(async () => setState(await revokeKey(as, k.id))); }}>Revoke</button></li>)}</ul>
    <form onSubmit={x => { x.preventDefault(); start(async () => { const r = await makeKey(as, name); setState(r.error ? r : {}); setMade(r.key ?? null); if (r.key) setName(''); }); }}>
      <label>Name of the key<input maxLength={40} value={name} placeholder="Claude" onChange={x => setName(x.target.value)} /></label>
      <p className="row actions"><button disabled={busy || !name.trim()}>Make a key</button><Status state={state} done="Revoked." /></p></form>
    {made && <div className="notice" role="status"><p><b>Copy it now. It is shown only once.</b></p><p><code className="secret">{made}</code></p><button type="button" onClick={() => navigator.clipboard.writeText(made)}>Copy</button></div>}
    <p className="small"><a href="/manager-guide">What the AI needs to know</a></p>
  </div>;
}
export const PARTS = { Matches, Trades, Claims };
/** An owner's choices for one match, on that match's page. */
export const MatchChoices = Matches;
