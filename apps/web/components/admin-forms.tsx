'use client';
import { useState, useTransition } from 'react';
import { addMatch, cancelMatch, relockMatch, replayMatch, saveFighter, saveMatch, saveRules, saveTeam, undoChange, type Result } from '../app/admin/actions';
import type { Editor, EditorFighter, EditorRules, EditorTeam, ScheduledSet } from '../lib/types';
import { LocalTime } from './local-time';
import { Mark } from './ui';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Holds only what the admin changed, so a refresh updates everything else and a save sends nothing it shouldn't. */
function useEdit<T extends object>(saved: T) {
  const [draft, setDraft] = useState<Partial<T>>({});
  const [state, setState] = useState<Result>({});
  const [busy, start] = useTransition();
  const value = { ...saved, ...draft };
  const changes = Object.fromEntries(Object.entries(draft).filter(([k, v]) => !same(v, saved[k as keyof T]))) as Partial<T>;
  return {
    value, changes, busy, state, changed: Object.keys(changes).length > 0,
    set: (change: Partial<T>) => { setDraft({ ...draft, ...change }); setState({}); },
    run: (act: () => Promise<Result>) => start(async () => { const r = await act(); setState(r); if (r.ok) setDraft({}); }),
  };
}
const Status = ({ state, done = 'Saved.' }: { state: Result; done?: string }) => <span role="status" className={state.error ? 'bad' : 'muted'}>{state.error ?? (state.ok ? done : '')}</span>;
type Option = { id: string; name: string };
const Options = ({ list }: { list: Option[] }) => list.map(o => <option key={o.id} value={o.id}>{o.name}</option>);

// Fighters ------------------------------------------------------------------------

export function FighterRow({ f, data }: { f: EditorFighter; data: Pick<Editor, 'characters' | 'teams' | 'fighters' | 'limits'> }) {
  const e = useEdit({ level: f.level, characterId: f.characterId, swapWith: '' });
  const teams = new Map(data.teams.map(t => [t.id, t.name]));
  const [lo, hi] = data.limits.level;
  const others = data.fighters.filter(x => x.teamId !== f.teamId).map(x => ({ id: x.id, name: `${x.name}, ${teams.get(x.teamId)}` })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <tr>
      <td><span className="name"><Mark slug={f.slug} /><b>{f.name}</b></span><span className="small muted">{teams.get(f.teamId)}</span></td>
      <td><select aria-label={`Level of ${f.name}`} value={e.value.level} onChange={x => e.set({ level: Number(x.target.value) })}>{Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(n => <option key={n}>{n}</option>)}</select></td>
      <td><select aria-label={`Swap teams: ${f.name}`} value={e.value.swapWith} onChange={x => e.set({ swapWith: x.target.value })}><option value="">Stay on this team</option><Options list={others} /></select></td>
      <td><select aria-label={`Character of ${f.name}`} disabled={f.played} title={f.played ? 'Has already played this season' : undefined} value={e.value.characterId} onChange={x => e.set({ characterId: x.target.value })}><Options list={data.characters} /></select></td>
      <td className="n"><Status state={e.state} /> <button type="button" className="on" disabled={e.busy || !e.changed} aria-label={`Save ${f.name}`} onClick={() => e.run(() => saveFighter(f.id, e.changes))}>{e.busy ? 'Saving…' : 'Save'}</button></td>
    </tr>
  );
}

// Teams ---------------------------------------------------------------------------

export function TeamForm({ team, data }: { team: EditorTeam; data: Pick<Editor, 'divisions' | 'stages' | 'items' | 'teams'> }) {
  const { id, ...fields } = team;
  const e = useEdit({ ...fields, color: fields.color ?? '#6479a3', logoUrl: fields.logoUrl ?? '' });
  const v = e.value;
  const owner = new Map(data.teams.flatMap(t => t.itemIds.map(i => [i, t] as const)));
  const items = data.items.map(i => ({ id: i.id, name: owner.has(i.id) && owner.get(i.id)!.id !== id ? `${i.name} (${owner.get(i.id)!.name})` : i.name }));
  const spare = { stageIds: data.stages.find(s => !v.stageIds.includes(s.id)), itemIds: data.items.find(i => !owner.has(i.id) && !v.itemIds.includes(i.id)) ?? data.items.find(i => !v.itemIds.includes(i.id)) };
  const slot = (key: 'stageIds' | 'itemIds', i: number, to: string) => e.set({ [key]: v[key].map((x, j) => (j === i ? to : x)) });
  const list = (key: 'stageIds' | 'itemIds', what: string, options: Option[], least: number) => (<>
    {v[key].map((s, i) => <div key={i} className="slot"><select aria-label={`${what} ${i + 1}`} value={s} onChange={x => slot(key, i, x.target.value)}><Options list={options} /></select>
      {v[key].length > least && <button type="button" aria-label={`Remove ${options.find(o => o.id === s)?.name}`} onClick={() => e.set({ [key]: v[key].filter((_, j) => j !== i) })}>Remove</button>}</div>)}
    {spare[key] && <button type="button" onClick={() => e.set({ [key]: [...v[key], spare[key]!.id] })}>Add {what === 'Item' ? 'an item' : 'a stage'}</button>}
  </>);
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => saveTeam(id, e.changes)); }}>
      <label>Name<input value={v.name} required maxLength={40} onChange={x => e.set({ name: x.target.value })} /></label>
      <label>Short name<input value={v.shortName} required maxLength={4} onChange={x => e.set({ shortName: x.target.value })} /></label>
      <label>Color<input type="color" value={v.color} onChange={x => e.set({ color: x.target.value })} /></label>
      <label>Logo address (optional)<input type="url" placeholder="https://" value={v.logoUrl} onChange={x => e.set({ logoUrl: x.target.value })} /></label>
      <label>Division<select value={v.divisionId} onChange={x => e.set({ divisionId: x.target.value })}>{data.divisions.map(d => <option key={d.id} value={d.id}>{d.conference} · {d.name}</option>)}</select></label>
      <fieldset><legend>Home stages ({v.stageIds.length})</legend>{list('stageIds', 'Home stage', data.stages, 1)}</fieldset>
      <fieldset><legend>Items ({v.itemIds.length})</legend>{list('itemIds', 'Item', items, 0)}
        <span className="small muted">If you take another team’s item, they get one you removed. If you removed none, they have one fewer.</span></fieldset>
      <button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save team'}</button>
      <Status state={e.state} />
    </form>
  );
}

// Game rules ------------------------------------------------------------------------

const FREQUENCY: Record<string, string> = { off: 'Off', very_low: 'Very low', low: 'Low', medium: 'Medium', high: 'High', very_high: 'Very high' };

export function RulesForm({ seasonId, rules, limits }: { seasonId: string; rules: EditorRules; limits: Editor['limits'] }) {
  const e = useEdit(rules), v = e.value;
  // An emptied box is not a number yet, so it is sent as one the API refuses.
  const num = (label: string, value: number, [min, max]: [number, number], set: (n: number) => void, note?: string, step = 1) => (
    <label>{label}<input type="number" required min={min} max={max} step={step} value={Number.isNaN(value) ? '' : value} onChange={x => set(x.target.valueAsNumber)} />{note && <span className="small muted">{note}</span>}</label>
  );
  const best = (label: string, value: number, set: (n: number) => void) => <label>{label}<select value={value} onChange={x => set(Number(x.target.value))}>{limits.bestOf.map(n => <option key={n} value={n}>{n === 1 ? 'One game' : `Best of ${n}`}</option>)}</select></label>;
  const chem = (change: Partial<EditorRules['chemistry']>) => e.set({ chemistry: { ...v.chemistry, ...change } });
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => saveRules(seasonId, e.changes)); }}>
      {num('Stocks', v.stocks, limits.stocks, stocks => e.set({ stocks }))}
      {num('Timer (minutes)', v.timerMinutes, limits.timerMinutes, timerMinutes => e.set({ timerMinutes }))}
      <label className="check"><input type="checkbox" checked={v.teamAttack} onChange={x => e.set({ teamAttack: x.target.checked })} /> Partners can hit each other</label>
      <label>Items appear<select value={v.itemFrequencyDefault} onChange={x => e.set({ itemFrequencyDefault: x.target.value })}>{limits.itemFrequency.map(f => <option key={f} value={f}>{FREQUENCY[f]}</option>)}</select>
        <span className="small muted">The home team’s vote replaces this for a match.</span></label>
      {best('Regular season matches', v.bestOfRegular, bestOfRegular => e.set({ bestOfRegular }))}
      {best('Playoff matches', v.bestOfPlayoff, bestOfPlayoff => e.set({ bestOfPlayoff }))}
      {num('Handicap', v.baseHandicap, limits.baseHandicap, baseHandicap => e.set({ baseHandicap }), '5 is even. Higher hits harder and flies less far. Goes in quarters.', 0.25)}
      {num('Extra handicap at home', v.homeHandicap, limits.homeHandicap, homeHandicap => e.set({ homeHandicap }), 'Goes in quarters. A whole step won about 79% of test games.', 0.25)}
      {num('Matches together for half chemistry', v.chemistry.halfAtSets, limits.chemistrySets, halfAtSets => chem({ halfAtSets }))}
      {num('Matches together for full chemistry', v.chemistry.fullAtSets, limits.chemistrySets, fullAtSets => chem({ fullAtSets }))}
      {num('Matches a new pair plays a level lower', v.chemistry.penaltySets, limits.chemistrySets, penaltySets => chem({ penaltySets }))}
      <button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save rules'}</button>
      <Status state={e.state} />
    </form>
  );
}

// Schedule -------------------------------------------------------------------------

const TeamSelect = ({ label, value, teams, set }: { label: string; value: string; teams: Option[]; set: (id: string) => void }) => (
  <label>{label}<select required value={value} onChange={x => set(x.target.value)}>{!value && <option value="">Choose a team</option>}<Options list={teams} /></select></label>
);

export function MatchEditor({ s, teams, final }: { s: ScheduledSet; teams: Option[]; final: boolean }) {
  const e = useEdit({ scheduledAt: s.scheduled_at, homeTeamId: s.home_team_id, awayTeamId: s.away_team_id });
  const [again, setAgain] = useState('');
  const v = e.value, title = `${s.away_name} at ${s.home_name}`;
  const ask = (question: string, act: () => Promise<Result>) => { if (confirm(question)) e.run(act); };
  if (final || s.status === 'void') return <p className="small muted">{s.status === 'void' ? 'Cancelled.' : 'This week is final.'} <Status state={e.state} /></p>;
  if (s.status === 'live' || s.status === 'complete') {
    return (
      <div className="profile">
        <LocalTime label="Play it again at (your time zone)" value={again} onChange={setAgain} />
        <div className="row actions">
          <button type="button" disabled={e.busy || !again} onClick={() => ask(`Replay ${title}? The first result stops counting. This can’t be undone.`, () => replayMatch(s.id, again))}>Replay match</button>
          {s.kind !== 'playoff' && <button type="button" disabled={e.busy} onClick={() => ask(`Cancel ${title}? Its result stops counting. This can’t be undone.`, () => cancelMatch(s.id))}>Cancel match</button>}
        </div>
        <Status state={e.state} />
      </div>
    );
  }
  return (
    <form className="profile" onSubmit={x => { x.preventDefault(); e.run(() => saveMatch(s.id, e.changes)); }}>
      <LocalTime label="Starts (your time zone)" value={v.scheduledAt} onChange={scheduledAt => e.set({ scheduledAt })} />
      <TeamSelect label="Away" value={v.awayTeamId} teams={teams} set={awayTeamId => e.set({ awayTeamId })} />
      <TeamSelect label="Home" value={v.homeTeamId} teams={teams} set={homeTeamId => e.set({ homeTeamId })} />
      <div className="row actions">
        <button disabled={e.busy || !e.changed || !v.scheduledAt}>{e.busy ? 'Saving…' : 'Save match'}</button>
        {s.status === 'locked' && <button type="button" disabled={e.busy} onClick={() => e.run(() => relockMatch(s.id))}>Use the latest settings</button>}
        {s.kind !== 'playoff' && <button type="button" disabled={e.busy} onClick={() => ask(`Cancel ${title}?`, () => cancelMatch(s.id))}>Cancel match</button>}
      </div>
      <Status state={e.state} />
    </form>
  );
}

export function AddMatch({ seasonId, teams }: { seasonId: string; teams: Option[] }) {
  const e = useEdit({ scheduledAt: '', homeTeamId: '', awayTeamId: '' }), v = e.value;
  return (
    <details>
      <summary>Add a match</summary>
      <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => addMatch(seasonId, v)); }}>
        <LocalTime label="Starts (your time zone)" value={v.scheduledAt} onChange={scheduledAt => e.set({ scheduledAt })} />
        <TeamSelect label="Away" value={v.awayTeamId} teams={teams} set={awayTeamId => e.set({ awayTeamId })} />
        <TeamSelect label="Home" value={v.homeTeamId} teams={teams} set={homeTeamId => e.set({ homeTeamId })} />
        <button disabled={e.busy || !v.scheduledAt}>{e.busy ? 'Adding…' : 'Add match'}</button>
        <Status state={e.state} done="Match added." />
      </form>
    </details>
  );
}

export function UndoButton({ id, what }: { id: number; what: string }) {
  const [state, setState] = useState<Result>({});
  const [busy, start] = useTransition();
  return <><button type="button" disabled={busy} aria-label={`Undo: ${what}`} onClick={() => start(async () => setState(await undoChange(id)))}>Undo</button> <Status state={state} done="" /></>;
}
