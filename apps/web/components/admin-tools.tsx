'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import * as act from '../app/admin/actions';
import { shapeNotes } from '../lib/season-shape';
import type { Announcement, Editor, SavedSetting, SeasonListing, SeasonShapes, SetDetail, SiteChange, TestView, Tools, UserRow } from '../lib/types';
import { etDay, etTime } from '../lib/format';
import { Options, Status, useEdit, type Option } from './admin-forms';
import { LocalTime } from './local-time';
import { LinkTip, Said, unsaved, Why, Word } from './tip';
import { settingTerm } from '../lib/terms';

const blank = (n: number) => (Number.isNaN(n) ? '' : n);
const each = <T,>(ids: string[], f: (id: string) => T) => Object.fromEntries(ids.map(id => [id, f(id)])) as Record<string, T>;
/** The entries of `now` that differ from `was`, or nothing at all. */
const diff = <T,>(was: Record<string, T>, now: Record<string, T>) => {
  const out = Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k]));
  return out.length ? Object.fromEntries(out) : undefined;
};

/** A match time. Times from 24:00 to 27:59 are after midnight but belong to the night before, which a time box can't show by itself. */
export function SlotTime({ n, value, onChange }: { n: number; value: string; onChange: (time: string) => void }) {
  const [hour = 0, minute = 0] = value.split(':').map(Number), late = hour >= 24, two = (x: number) => String(x).padStart(2, '0');
  return (<>
    <input type="time" required max={late ? '03:59' : undefined} aria-label={`Match time ${n}, Eastern`} value={value && `${two(hour % 24)}:${two(minute)}`} onChange={x => { const [h = 0, m = 0] = x.target.value.split(':').map(Number); onChange(x.target.value && `${two(late && h < 4 ? h + 24 : h)}:${two(m)}`); }} />
    {value && hour % 24 < 4 && <label className="check"><input type="checkbox" checked={late} onChange={x => onChange(`${two(hour % 24 + (x.target.checked ? 24 : 0))}:${two(minute)}`)} /> after midnight, same match night</label>}
  </>);
}

// Settings described by the API ----------------------------------------------------

export function SettingsForm({ seasonId, settings, groups }: { seasonId: string; settings: SavedSetting[]; groups: string[] }) {
  const e = useEdit<Record<string, unknown>>(Object.fromEntries(settings.map(s => [s.key, s.value])));
  const field = (s: SavedSetting) => {
    const v = e.value[s.key], set = (x: unknown) => e.set({ [s.key]: x }), note = s.note && <span className="small muted">{s.note}</span>;
    if (s.type === 'switch' && !s.optional) return <label key={s.key} className="check"><input type="checkbox" checked={v as boolean} onChange={x => set(x.target.checked)} /> <Said k={settingTerm(s.key)}>{s.label}</Said></label>;
    if (s.type === 'number') return <label key={s.key}><Said k={settingTerm(s.key)}>{s.label}</Said><input type="number" required={!s.optional} min={s.min} max={s.max} step={s.step ?? 1} placeholder={s.optional ? 'Same as the regular season' : undefined} value={v === null ? '' : blank(v as number)} onChange={x => set(x.target.value === '' && s.optional ? null : x.target.valueAsNumber)} />{note}</label>;
    const options: Array<[string | number | boolean, string]> = s.type === 'switch' ? [[true, 'Yes'], [false, 'No']] : s.options!;
    return <label key={s.key}><Said k={settingTerm(s.key)}>{s.label}</Said><select value={String(v)} onChange={x => set(x.target.value === 'null' ? null : options.find(([o]) => String(o) === x.target.value)![0])}>{s.optional && <option value="null">Same as the regular season</option>}{options.map(([o, l]) => <option key={String(o)} value={String(o)}>{l}</option>)}</select>{note}</label>;
  };
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => act.saveSettings(seasonId, e.changes)); }}>
      {groups.map(g => <fieldset key={g}><legend>{g}</legend>{settings.filter(s => s.group === g).map(field)}</fieldset>)}
      <Why reason={unsaved(e)}><button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save settings'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

// Every team at once -----------------------------------------------------------------

export function AllTeams({ data, tools }: { data: Editor; tools: Tools }) {
  const ids = data.teams.map(t => t.id), team = (id: string) => data.teams.find(t => t.id === id)!;
  const owner = new Map(data.teams.flatMap(t => t.itemIds.map(i => [i, t.id] as const)));
  const saved = {
    teams: each(ids, id => ({ name: team(id).name, shortName: team(id).shortName, color: team(id).color ?? '#6479a3', divisionId: team(id).divisionId })),
    pairs: each(ids, id => data.fighters.filter(f => f.teamId === id).sort((a, b) => (a.turn ?? 0) - (b.turn ?? 0)).map(f => f.id)),
    levels: Object.fromEntries(data.fighters.map(f => [f.id, f.level])),
    chemistry: each(ids, id => tools.chemistry[id]!.matches),
    stages: each(ids, id => [...team(id).stageIds].sort()),
    owners: Object.fromEntries(data.items.map(i => [i.id, owner.get(i.id) ?? null])) as Record<string, string | null>,
  };
  const e = useEdit(saved), v = e.value, [lo, hi] = data.limits.level;
  const fighters = data.fighters.map(f => ({ id: f.id, name: f.name })), name = (f: string) => fighters.find(x => x.id === f)?.name;
  const changes = { teams: diff(saved.teams, v.teams), pairs: diff(saved.pairs, v.pairs), levels: diff(saved.levels, v.levels), chemistry: diff(saved.chemistry, v.chemistry), stages: diff(saved.stages, v.stages), owners: diff(saved.owners, v.owners) };
  const changed = Object.values(changes).some(Boolean), alone = ids.every(id => saved.pairs[id]!.length === 1); // fighters without teams
  const put = <K extends keyof typeof saved>(key: K, id: string, to: (typeof saved)[K][string]) => e.set({ [key]: { ...v[key], [id]: to } } as Partial<typeof saved>);
  /** Choosing a fighter who is on another team trades the two, so no one is on two teams. */
  const place = (t: string, i: number, f: string) => {
    const from = ids.find(x => v.pairs[x]!.includes(f))!, out = v.pairs[t]![i]!, pairs = { ...v.pairs, [t]: v.pairs[t]!.map((x, j) => (j === i ? f : x)) };
    pairs[from] = (from === t ? pairs[t]! : v.pairs[from]!).map((x, j) => (x === f && !(from === t && j === i) ? out : x));
    e.set({ pairs });
  };
  const save = (
    <div className="row actions">
      <Why reason={!e.busy && !changed && 'Nothing has changed yet.'}><button type="button" className="on" disabled={e.busy || !changed} onClick={() => e.run(() => act.saveTeams(data.season.id, changes))}>{e.busy ? 'Saving…' : 'Save all teams'}</button></Why>
      <Status state={e.state} />
    </div>
  );
  return (<>
    {save}
    <div className="table-wrap"><table className="bulk">
      <thead><tr><th>{alone ? 'Fighter' : 'Team'}</th><th>Short</th><th>Color</th><th>Division</th><th>{alone ? 'Character' : 'Fighters'} and <Word k="level">level{!alone && 's'}</Word></th>{!alone && <th><Word k="chemistry">Matches together</Word></th>}</tr></thead>
      <tbody>{ids.map(id => {
        const t = v.teams[id]!, edit = (c: Partial<typeof t>) => put('teams', id, { ...t, ...c }), who = team(id).name;
        return (
          <tr key={id}>
            <td><div className="small"><LinkTip kind="team" id={id}>{who}</LinkTip></div><input aria-label={`Name of ${who}`} disabled={alone} maxLength={40} value={t.name} onChange={x => edit({ name: x.target.value })} /></td>
            <td><input aria-label={`Short name of ${who}`} disabled={alone} size={4} maxLength={4} value={t.shortName} onChange={x => edit({ shortName: x.target.value })} /></td>
            <td><input type="color" aria-label={`Color of ${who}`} value={t.color} onChange={x => edit({ color: x.target.value })} /></td>
            <td><select aria-label={`Division of ${who}`} value={t.divisionId} onChange={x => edit({ divisionId: x.target.value })}>{data.divisions.map(d => <option key={d.id} value={d.id}>{d.conference} · {d.name}</option>)}</select></td>
            <td>{v.pairs[id]!.map((f, i) => (
              <div key={i} className="pairline">
                <select aria-label={`Fighter ${i + 1} of ${who}`} value={f} onChange={x => place(id, i, x.target.value)}><Options list={fighters} /></select>
                <select aria-label={`Level of ${name(f)}`} value={v.levels[f]} onChange={x => put('levels', f, Number(x.target.value))}>{Array.from({ length: hi - lo + 1 }, (_, n) => lo + n).map(n => <option key={n}>{n}</option>)}</select>
              </div>
            ))}</td>
            {!alone && <td><input type="number" aria-label={`Matches together for ${who}`} min={0} max={100} value={blank(v.chemistry[id]!)} onChange={x => put('chemistry', id, x.target.valueAsNumber)} /></td>}
          </tr>
        );
      })}</tbody>
    </table></div>
    {data.fighters.length > 2 * ids.length && <p className="small muted">When a team has more fighters than one game takes, teammates take turns in the order shown here. You can change who plays in Game rules.</p>}
    <p className="small muted">{alone ? 'Names follow the fighters. To change one, change the fighter’s character or give them a nickname. Before the first match, two fighters can trade places here.' : 'Matches together decide a pair’s chemistry. They go on counting from the number you set.'}</p>
    <div className="sec"><h2>Who has each <Word k="teamItems">item</Word></h2></div>
    <div className="pick-grid">{data.items.map(i => <label key={i.id}>{i.name}<select value={v.owners[i.id] ?? ''} onChange={x => put('owners', i.id, x.target.value || null)}><option value="">Nobody</option>{ids.map(t => <option key={t} value={t}>{v.teams[t]!.name}</option>)}</select></label>)}</div>
    <div className="sec"><h2><Word k="homeStages" /></h2></div>
    <div className="table-wrap"><table className="ticks">
      <thead><tr><th>Stage</th>{ids.map(t => <th key={t}><LinkTip kind="team" id={t}>{v.teams[t]!.shortName}</LinkTip></th>)}</tr></thead>
      <tbody>{data.stages.map(s => (
        <tr key={s.id}><td>{s.name}</td>{ids.map(t => {
          const has = v.stages[t]!.includes(s.id);
          return <td key={t}><Why reason={has && v.stages[t]!.length === 1 && `${s.name} is ${v.teams[t]!.name}’s only home stage. Every team needs at least one.`}><input type="checkbox" aria-label={`${s.name} is a home stage of ${v.teams[t]!.name}`} checked={has} disabled={has && v.stages[t]!.length === 1} onChange={() => put('stages', t, has ? v.stages[t]!.filter(x => x !== s.id) : [...v.stages[t]!, s.id].sort())} /></Why></td>;
        })}</tr>
      ))}</tbody>
    </table></div>
    {save}
  </>);
}

export function LevelTools({ seasonId, limits, range }: { seasonId: string; limits: Editor['limits']; range: [number, number] }) {
  const e = useEdit({ from: range[0], to: range[1] }), v = e.value, [lo, hi] = limits.level;
  const go = (how: 'reroll' | 'balance', ask: string) => { if (confirm(ask)) e.run(() => act.newLevels(seasonId, { how, ...v })); };
  const pick = (label: string, key: 'from' | 'to') => <label>{label} <select value={v[key]} onChange={x => e.set({ [key]: Number(x.target.value) })}>{Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(n => <option key={n}>{n}</option>)}</select></label>;
  return (
    <div className="row actions">
      {pick('Levels from', 'from')}{pick('to', 'to')}
      <Why reason={!e.busy && v.from > v.to && 'The lowest level is above the highest.'}><button type="button" disabled={e.busy || v.from > v.to} onClick={() => go('reroll', 'Give every fighter a new random level?')}>Reroll all levels</button></Why>
      <Why reason={!e.busy && v.from > v.to && 'The lowest level is above the highest.'}><button type="button" disabled={e.busy || v.from > v.to} onClick={() => go('balance', 'Give every fighter a new level, with the same total for every team?')}>Balance the teams</button></Why>
      <Status state={e.state} done="Done. You can undo it in History." />
    </div>
  );
}

// The season -----------------------------------------------------------------------------

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function SeasonForm({ data, tools }: { data: Editor; tools: Tools }) {
  const e = useEdit({ name: data.season.name, ...tools.calendar }), v = e.value, { name, ...calendar } = e.changes, open = !['playoffs', 'complete'].includes(data.season.phase);
  const begun = tools.openWeek > 1, onlyTimes = !('regularWeeks' in calendar) && !('matchesPerWeek' in calendar);
  const ask = !begun ? 'This makes a new schedule and replaces every match. It can’t be undone. Go ahead?'
    : onlyTimes ? `This gives every match from week ${tools.openWeek} on a new day and time. Go ahead?` : `This changes the schedule from week ${tools.openWeek} on. Matches that are taken off can’t be brought back. Go ahead?`;
  const rebuild = Object.keys(calendar).some(k => k !== 'startsOn');
  const save = async () => {
    if (name !== undefined) { const r = await act.renameSeason(data.season.id, name); if (r.error) return r; }
    return Object.keys(calendar).length ? act.saveCalendar(data.season.id, calendar) : { ok: true };
  };
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); if (!rebuild || confirm(ask)) e.run(save); }}>
      <label>Season name<input required maxLength={40} value={v.name} onChange={x => e.set({ name: x.target.value })} /></label>
      <fieldset disabled={!open}><legend>Calendar</legend>
        {!open && <span className="small muted">The regular season is over, so its calendar is set. You can still move matches in Schedule.</span>}
        {open && begun && <span className="small muted">The season is on, so changes start in week {tools.openWeek}. Earlier matches stay as they are.</span>}
        <label>First week<Why reason={open && begun && 'The season has started, so its first week is set.'}><input type="date" required disabled={begun} value={v.startsOn} onChange={x => e.set({ startsOn: x.target.value })} /></Why><span className="small muted">Any day in that week. Weeks start on Monday.</span></label>
        <label>Regular season weeks<input type="number" required min={1} max={30} value={blank(v.regularWeeks)} onChange={x => e.set({ regularWeeks: x.target.valueAsNumber })} /></label>
        <label>Matches a week for each team<select value={v.matchesPerWeek} onChange={x => e.set({ matchesPerWeek: Number(x.target.value) })}>{[2, 4, 6, 8, 10, 12].map(n => <option key={n}>{n}</option>)}</select></label>
        <div>{DAYS.map((d, i) => <label key={d} className="check"><input type="checkbox" checked={v.matchDays.includes(i)} onChange={x => e.set({ matchDays: x.target.checked ? [...v.matchDays, i].sort() : v.matchDays.filter(y => y !== i) })} /> {d}</label>)}</div>
        {v.slotTimesEt.map((t, i) => <div key={i} className="slot"><SlotTime n={i + 1} value={t} onChange={time => e.set({ slotTimesEt: v.slotTimesEt.map((y, j) => (j === i ? time : y)) })} />
          {v.slotTimesEt.length > 1 && <button type="button" aria-label={`Remove ${t}`} onClick={() => e.set({ slotTimesEt: v.slotTimesEt.filter((_, j) => j !== i) })}>Remove</button>}</div>)}
        <button type="button" onClick={() => e.set({ slotTimesEt: [...v.slotTimesEt, ''] })}>Add a time</button>
        <span className="small muted">Times are Eastern, with one match at each. The season needs {data.teams.length * v.matchesPerWeek / 2} a week and this fits {v.matchDays.length * v.slotTimesEt.length}.</span>
      </fieldset>
      <Why reason={unsaved(e)}><button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save season'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

export function DivisionsForm({ data, tools }: { data: Editor; tools: Tools }) {
  const e = useEdit({
    conferences: tools.conferences.map(c => ({ id: c.id as string | null, name: c.name, divisions: c.divisions.map(d => ({ key: d.id, id: d.id as string | null, name: d.name })) })),
    place: Object.fromEntries(tools.conferences.flatMap(c => c.divisions.flatMap(d => d.teamIds.map(t => [t, d.id])))) as Record<string, string>,
  }), v = e.value, fixed = ['playoffs', 'complete'].includes(data.season.phase);
  const set = (ci: number, change: object | null) => e.set({ conferences: change === null ? v.conferences.filter((_, i) => i !== ci) : v.conferences.map((c, i) => (i === ci ? { ...c, ...change } : c)) });
  const fresh = () => ({ key: crypto.randomUUID(), id: null, name: '' });
  const save = () => act.saveDivisions(data.season.id, v.conferences.map(c => ({ id: c.id, name: c.name, divisions: c.divisions.map(d => ({ id: d.id, name: d.name, teamIds: data.teams.filter(t => v.place[t.id] === d.key).map(t => t.id) })) })));
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(save); }}>
      {fixed && <span className="small muted">The playoffs have started, so divisions can’t change.</span>}
      {v.conferences.map((c, ci) => (
        <fieldset key={c.id ?? ci} disabled={fixed}><legend>Conference {ci + 1}</legend>
          <div className="slot"><input aria-label={`Name of conference ${ci + 1}`} required maxLength={40} value={c.name} onChange={x => set(ci, { name: x.target.value })} />
            {v.conferences.length > 1 && <button type="button" onClick={() => set(ci, null)}>Remove</button>}</div>
          {c.divisions.map((d, di) => <div key={d.key} className="slot"><input aria-label={`Name of division ${di + 1} in ${c.name || 'the new conference'}`} required maxLength={40} placeholder="Division name" value={d.name} onChange={x => set(ci, { divisions: c.divisions.map((y, j) => (j === di ? { ...y, name: x.target.value } : y)) })} />
            {c.divisions.length > 1 && <button type="button" onClick={() => set(ci, { divisions: c.divisions.filter((_, j) => j !== di) })}>Remove</button>}</div>)}
          <button type="button" onClick={() => set(ci, { divisions: [...c.divisions, fresh()] })}>Add a division</button>
        </fieldset>
      ))}
      <Why reason={fixed && 'The playoffs have started, so divisions can’t change.'}><button type="button" disabled={fixed} onClick={() => e.set({ conferences: [...v.conferences, { id: null, name: '', divisions: [fresh()] }] })}>Add a conference</button></Why>
      <fieldset disabled={fixed}><legend>Teams</legend>{data.teams.map(t => {
        const here = v.conferences.some(c => c.divisions.some(d => d.key === v.place[t.id]));
        return <label key={t.id}><LinkTip kind="team" id={t.id}>{t.name}</LinkTip><select required value={here ? v.place[t.id] : ''} onChange={x => e.set({ place: { ...v.place, [t.id]: x.target.value } })}>{!here && <option value="">Choose a division</option>}
          {v.conferences.map((c, ci) => <optgroup key={ci} label={c.name || 'New conference'}>{c.divisions.map(d => <option key={d.key} value={d.key}>{d.name || 'New division'}</option>)}</optgroup>)}</select></label>;
      })}</fieldset>
      <Why reason={fixed ? 'The playoffs have started, so divisions can’t change.' : unsaved(e)}><button disabled={fixed || e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save divisions'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

export function SeasonSwitches({ season }: { season: Editor['season'] }) {
  const e = useEdit({}), id = season.id, [name, setName] = useState('');
  const ask = (question: string, what: () => Promise<act.Result>) => { if (confirm(question)) e.run(what); };
  return (
    <div className="card profile">
      {season.phase === 'setup' ? (<>
        <p>Only admins can see {season.name}. When you open it, everyone sees it instead of the season before, and leagues can form.</p>
        <button type="button" disabled={e.busy} onClick={() => { if (confirm(`Open ${season.name} to everyone?`)) e.run(() => act.openSeason(id)); }}>Open to everyone</button>
      </>) : season.phase !== 'complete' && (<>
        <p>{season.paused ? 'The league is paused. No votes open, no matches start, and drafts wait.' : 'Pausing stops votes, matches and drafts until you continue.'}</p>
        <button type="button" disabled={e.busy} onClick={() => { if (!season.paused || confirm('Continue the league? Matches whose time has passed start right away, so move them first if you don’t want that.')) e.run(() => act.pauseSeason(id, !season.paused)); }}>{season.paused ? 'Continue the league' : 'Pause the league'}</button>
        {season.phase === 'drafting' && <button type="button" disabled={e.busy} onClick={() => ask(`Hide ${season.name} from everyone but admins? Its leagues come back when you open it again.`, () => act.seasonStep(id, 'hide'))}>Hide it again</button>}
        <button type="button" disabled={e.busy} onClick={() => ask(`End ${season.name} now? No more matches are played, and its fantasy leagues finish as they stand.`, () => act.seasonStep(id, 'end'))}>End the season early</button>
      </>)}
      {season.phase === 'complete' && <><p>{season.name} is over. If an admin ended it early, you can take that back. It stays paused until you continue it.</p><button type="button" disabled={e.busy} onClick={() => e.run(() => act.seasonStep(id, 'reopen'))}>Reopen the season</button></>}
      <label>To delete this season, type its name<input value={name} onChange={x => setName(x.target.value)} /><span className="small muted">Its teams, matches, votes and fantasy leagues go with it. This can’t be undone.</span></label>
      <Why reason={!e.busy && name !== season.name && `Type ${season.name} above to delete it.`}><button type="button" disabled={e.busy || name !== season.name} onClick={() => ask(`Delete ${season.name} for good?`, () => act.deleteSeason(id, name))}>Delete season</button></Why>
      <Status state={e.state} done="Done." />
    </div>
  );
}

export function Presets({ seasonId, presets }: { seasonId: string; presets: Tools['presets'] }) {
  const e = useEdit({ name: '', preset: '', settings: true, teams: true }), v = e.value, chosen = presets.find(p => p.id === v.preset);
  const pick = (key: 'settings' | 'teams', label: string) => <label className="check"><input type="checkbox" checked={v[key]} onChange={x => e.set({ [key]: x.target.checked })} /> {label}</label>;
  return (
    <div className="card profile">
      <label>Save this season’s setup as<input maxLength={40} value={v.name} placeholder="Name" onChange={x => e.set({ name: x.target.value })} /></label>
      <Why reason={!e.busy && !v.name.trim() && 'Name the preset first.'}><button type="button" disabled={e.busy || !v.name.trim()} onClick={() => { if (!presets.some(p => p.name === v.name.trim()) || confirm(`Replace the preset ${v.name.trim()}?`)) e.run(() => act.savePreset(seasonId, v.name)); }}>Save preset</button></Why>
      {presets.length > 0 && (<>
        <label>Load a preset<select value={chosen ? v.preset : ''} onChange={x => e.set({ preset: x.target.value })}><option value="">Choose one</option><Options list={presets} /></select></label>
        {pick('settings', 'Rules, settings and points')}{pick('teams', 'Teams, fighters, levels, stages and items')}
        <div className="row actions">
          <Why reason={!e.busy && (!chosen ? 'Choose a preset first.' : !(v.settings || v.teams) && 'Tick what to load first.')}><button type="button" disabled={e.busy || !chosen || !(v.settings || v.teams)} onClick={() => { if (confirm(`Load ${chosen!.name} into this season?`)) e.run(() => act.loadPreset(seasonId, chosen!.id, { settings: v.settings, teams: v.teams })); }}>Load preset</button></Why>
          <Why reason={!e.busy && !chosen && 'Choose a preset first.'}><button type="button" disabled={e.busy || !chosen} onClick={() => { if (confirm(`Delete the preset ${chosen!.name}? This can’t be undone.`)) e.run(() => act.deletePreset(chosen!.id)); }}>Delete preset</button></Why>
        </div>
      </>)}
      <Status state={e.state} done="Done." />
    </div>
  );
}

export function NewSeason({ seasons, presets, from, shapes }: { seasons: SeasonListing[]; presets: Tools['presets']; from: string; shapes: SeasonShapes }) {
  const start = (source: string) => { const s = shapes.sources[source]!; return { source, regularWeeks: s.regularWeeks, teams: s.teams, size: s.size, characterIds: s.characterIds }; };
  const e = useEdit({ name: '', startsOn: '', keepTeams: true, own: false, ...start(`season:${from}`) }), v = e.value, router = useRouter();
  const { gameId } = shapes.sources[v.source]!, alone = v.size === 1, canAlone = !!shapes.games[gameId]!.singles, characters = shapes.games[gameId]!.characters, { stops, notes } = shapeNotes(shapes, gameId, v.teams, v.size, v.characterIds.length), blocked = v.own && stops.length > 0;
  const create = async (test: boolean) => {
    const [kind, id] = v.source.split(':');
    const r = await act.createSeason({ name: v.name || 'Test season', ...(v.startsOn ? { startsOn: v.startsOn } : {}), ...(kind === 'season' ? { fromSeason: id } : kind === 'preset' ? { fromPreset: id } : id ? { gameId: id } : {}), keepTeams: v.keepTeams, regularWeeks: v.regularWeeks,
      ...(v.own ? { teams: alone ? v.characterIds.length : v.teams, teamSize: v.size, characterIds: v.characterIds } : {}), test });
    if (r.id) router.push(`/admin/${test ? 'test' : 'season'}?season=${r.id}`);
    return r;
  };
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => create(false)); }}>
      <label>Name<input maxLength={40} value={v.name} placeholder="Season 3" onChange={x => e.set({ name: x.target.value })} /></label>
      <label>First week<input type="date" value={v.startsOn} onChange={x => e.set({ startsOn: x.target.value })} /></label>
      <label>Start from<select value={v.source} onChange={x => e.set(start(x.target.value))}>
        <optgroup label="Copy a season">{seasons.map(s => <option key={s.id} value={`season:${s.id}`}>{s.name}</option>)}</optgroup>
        {presets.length > 0 && <optgroup label="Use a preset">{presets.map(p => <option key={p.id} value={`preset:${p.id}`}>{p.name}</option>)}</optgroup>}
        <optgroup label="Start fresh with the standard settings">
          <option value="none:melee">Melee: 13 pairs</option>
          {[['smash-remix', 'Smash Remix'], ['brawl', 'Brawl'], ['project-m', 'Project M'], ['smash4', 'Smash 4 for Wii U'], ['smash4-3ds', 'Smash 4 for 3DS']].map(([id, name]) => <option key={id} value={`none:${id}`}>{name}: 13 teams of three</option>)}
          <option value="none:ultimate">Ultimate: 32 teams of three</option>
          <option value="none:ssb64">Smash 64: 6 pairs (test seasons only)</option>
        </optgroup></select></label>
      {!v.source.startsWith('none') && <label className="check"><input type="checkbox" checked={v.keepTeams} onChange={x => e.set({ keepTeams: x.target.checked })} /> Keep the same teams, levels, stages and items</label>}
      <label>Regular season weeks<input type="number" min={1} max={30} value={blank(v.regularWeeks)} onChange={x => e.set({ regularWeeks: x.target.valueAsNumber })} /></label>
      <label className="check"><input type="checkbox" checked={v.own} onChange={x => e.set({ own: x.target.checked })} /> Change the teams or who is in</label>
      {v.own && <fieldset><legend>{alone ? 'Fighters' : 'Teams and characters'}</legend>
        <Why reason={!canAlone && !alone && 'This game’s matches can’t be one against one yet.'}><label className="check"><input type="checkbox" disabled={!canAlone && !alone} checked={alone} onChange={x => e.set({ size: x.target.checked ? 1 : 2, teams: Math.floor(v.characterIds.length / 2) })} /> No teams: every fighter competes alone</label></Why>
        {!alone && <><label>Teams<input type="number" min={shapes.limits.teams[0]} max={shapes.limits.teams[1]} value={blank(v.teams)} onChange={x => e.set({ teams: x.target.valueAsNumber })} /></label>
        <label>Fighters on each team<input type="number" min={shapes.limits.size[0]} max={shapes.limits.size[1]} value={blank(v.size)} onChange={x => e.set({ size: x.target.valueAsNumber })} /></label></>}
        <div className="row actions"><b>{v.characterIds.length} of {characters.length} characters are in</b>
          <button type="button" onClick={() => e.set({ characterIds: characters.map(c => c.id) })}>Choose all</button><button type="button" onClick={() => e.set({ characterIds: [] })}>Clear</button></div>
        <div className="tick-grid">{characters.map(c => <label key={c.id} className="check"><input type="checkbox" checked={v.characterIds.includes(c.id)} onChange={x => e.set({ characterIds: x.target.checked ? [...v.characterIds, c.id] : v.characterIds.filter(y => y !== c.id) })} /> {c.name}</label>)}</div>
        <div role="status">{stops.map(t => <p key={t}><b>{t}</b></p>)}{notes.map(t => <p key={t} className="small muted">{t}</p>)}</div>
        <span className="small muted">{alone ? 'Each fighter gets a color, a home stage and a division. Before you open the season, you can change them in All teams and on this page.' : 'The site makes new teams, unless you keep the old ones and their number, size and characters don’t change. Before you open the season, you can rearrange them in All teams and change divisions on this page.'}</span>
      </fieldset>}
      <div className="row actions">
        <Why reason={!e.busy && (blocked ? stops[0] : !v.name.trim() ? 'Name the season first.' : !v.startsOn ? 'Choose its first week first.' : v.source === 'none:ssb64' && 'An empty Smash 64 season can only be a test season.')}><button disabled={blocked || e.busy || !v.name.trim() || !v.startsOn || v.source === 'none:ssb64'}>{e.busy ? 'Creating…' : 'Create season'}</button></Why>
        <Why reason={!e.busy && blocked && stops[0]}><button type="button" disabled={blocked || e.busy} onClick={() => e.run(() => create(true))}>Create test season</button></Why>
      </div>
      <span className="small muted">A new season stays hidden until you open it. A test season has its own clock and made-up results, and only admins see it.</span>
      <Status state={e.state} done="Created." />
    </form>
  );
}

// Test seasons ------------------------------------------------------------------------------

const JUMPS: Array<[act.JumpTo, string]> = [['next', 'Next event'], ['show', 'Next part of the stream'], ['week', 'End of the week'], ['playoffs', 'Start of the playoffs'], ['end', 'End of the season']];

/** Long jumps come back in parts, so this asks again until the API says it's there. */
function useJump(seasonId: string) {
  const [log, setLog] = useState<Array<{ at: string; text: string }>>([]), [state, setState] = useState<act.Result>({}), [busy, start] = useTransition();
  const go = (to: act.JumpTo) => start(async () => {
    const all: typeof log = [];
    setState({});
    for (;;) {
      const r = await act.jump(seasonId, to);
      all.push(...(r.happened ?? []));
      setLog([...all]);
      if (r.error || r.done) { setState(r.error ? { error: r.error } : { ok: true }); return; }
    }
  });
  return { go, log, busy, state };
}
const When = ({ at }: { at: string }) => <time dateTime={at} className="muted">{etDay(at)}, {etTime(at)}</time>;

export function TestPanel({ seasonId, test, viewing }: { seasonId: string; test: TestView; viewing: boolean }) {
  const j = useJump(seasonId), e = useEdit({}), over = !test.upcoming.length;
  return (<>
    <div className="card profile">
      <p>It’s <b>{etDay(test.now)}, {etTime(test.now)}</b> in this season. {test.played} matches played, {test.left} to go.{test.openVotes > 0 && ` ${test.openVotes} votes are open.`}</p>
      <div className="row actions">{JUMPS.map(([to, label]) => <button key={to} type="button" disabled={j.busy || over || (to === 'playoffs' && ['playoffs', 'complete'].includes(test.phase))} onClick={() => j.go(to)}>{label}</button>)}</div>
      <Status state={j.busy ? {} : j.state} done="Jumped." />{j.busy && <span role="status" className="muted">Jumping… {j.log.at(-1)?.text}</span>}
      <div className="row actions">
        <button type="button" disabled={e.busy} onClick={() => e.run(() => act.viewSeason(viewing ? null : seasonId))}>{viewing ? 'Show the real season on the site' : 'Show this season on the site'}</button>
        {['setup', 'drafting'].includes(test.phase) && <button type="button" disabled={e.busy} onClick={() => e.run(() => act.fillLeagues(seasonId))}>Fill leagues with test owners</button>}
      </div>
      <Status state={e.state} done="Done." />
      <span className="small muted">“Next part of the stream” goes through a match night one screen at a time. Show this season on the site, then open the <a href="/live">live page</a> to watch it and move on from there.</span>
      <span className="small muted">Only you see this season on the site. To try a draft, show it on the site, create a league there, then fill it with test owners, who pick for themselves.</span>
    </div>
    {j.log.length > 0 && <><div className="sec"><h2>What just happened</h2></div><ol className="feed">{j.log.slice(-30).map((h, i) => <li key={i}><When at={h.at} /> {h.text}</li>)}</ol></>}
    <div className="sec"><h2>Coming up</h2></div>
    {over ? <p className="notice">This season is over.</p> : <ol className="feed">{test.upcoming.map((u, i) => <li key={i}><When at={u.at} /> {u.text}</li>)}</ol>}
  </>);
}

/** Shown on every page while an admin looks at a test season. */
export function TestBar({ season }: { season: { id: string; name: string; test_now: string | null; phase: string } }) {
  const j = useJump(season.id), [leaving, start] = useTransition();
  return (
    <div className="testbar" role="region" aria-label="Test season">
      <span><b>{season.name}</b> {season.test_now && <>{etDay(season.test_now)}, {etTime(season.test_now)}</>}</span>
      {season.test_now && season.phase !== 'complete' && <button type="button" disabled={j.busy} onClick={() => j.go('next')}>{j.busy ? 'Jumping…' : 'Jump to next event'}</button>}
      <span role="status" className="small">{j.state.error ?? j.log.at(-1)?.text}</span>
      <button type="button" disabled={leaving} onClick={() => start(async () => { await act.viewSeason(null); })}>Back to the real season</button>
    </div>
  );
}

// Points and results ----------------------------------------------------------------------------

const POINTS: Record<string, string> = {
  game_win: 'Game won', ko: 'KO', ko_assist: 'KO assist', stock_lost: 'Stock lost', sd: 'Self-destruct', team_kill: 'Team-kill', stock_remaining: 'Stock left', damage_per_100: 'Every 100% damage to opponents',
  partner_damage_per_100: 'Every 100% damage to partner', spike_ko: 'Spike KO', item_ko: 'Item KO', shutout: 'Shutout', comeback: 'Comeback', last_standing: 'Last one standing',
};

export function ScoringForm({ seasonId, scoring }: { seasonId: string; scoring: Tools['scoring'] }) {
  const e = useEdit<Record<string, number>>({ ...scoring.weights, setWinBonus: scoring.setWinBonus }), [whole, setWhole] = useState(false);
  const field = (k: string, label: string) => <label key={k}>{label}<input type="number" required min={-100} max={100} step={0.01} value={blank(e.value[k]!)} onChange={x => e.set({ [k]: x.target.valueAsNumber })} /></label>;
  return (
    <form className="card profile" onSubmit={x => {
      x.preventDefault();
      const { setWinBonus, ...weights } = e.changes;
      if (!whole || confirm('Work out the whole season again with these points? Fantasy results that are already final can change.')) e.run(() => act.saveScoring(seasonId, { weights, setWinBonus, wholeSeason: whole }));
    }}>
      {Object.entries(POINTS).map(([k, label]) => field(k, label))}
      {field('setWinBonus', 'Bonus for winning the match')}
      <label className="check"><input type="checkbox" checked={whole} onChange={x => setWhole(x.target.checked)} /> Also change matches already played this season</label>
      <button disabled={e.busy || !(e.changed || whole)}>{e.busy ? 'Saving…' : 'Save points'}</button>
      <Status state={e.state} />
    </form>
  );
}

const STATS: Array<[string, string]> = [['kos', 'KOs'], ['ko_assists', 'Assists'], ['stocks_lost', 'Stocks lost'], ['sds', 'SDs'], ['team_kills', 'TKs'], ['stocks_remaining', 'Stocks left'], ['damage_dealt', 'Damage'], ['damage_to_partner', 'To partner'], ['spike_kos', 'Spikes'], ['item_kos', 'Item KOs']];
const FLAGS: Array<[string, string]> = [['last_standing', 'Last standing'], ['shutout', 'Shutout'], ['comeback', 'Comeback']];

export function ResultForm({ s, names }: { s: SetDetail; names: Record<string, string> }) {
  const teams = [{ id: s.away_team_id, name: s.away_name }, { id: s.home_team_id, name: s.home_name }];
  const saved = {
    winners: Object.fromEntries(s.games.map(g => [g.id, g.winner_team_id])) as Record<string, string>, score: [s.home_games_won, s.away_games_won],
    lines: Object.fromEntries(s.games.flatMap(g => g.lines.map(l => [`${g.id} ${l.fighter_id}`, { ...Object.fromEntries(STATS.map(([k]) => [k, (l as any)[k] as number])), last_standing: l.last_standing, shutout: !!l.extras?.shutout, comeback: !!l.extras?.comeback }]))) as Record<string, Record<string, number | boolean>>,
  };
  const e = useEdit(saved), v = e.value, setLine = (id: string, change: Record<string, number | boolean>) => e.set({ lines: { ...v.lines, [id]: { ...v.lines[id], ...change } } });
  const save = () => {
    const games: Record<string, { winnerTeamId?: string; lines?: Record<string, object> }> = {};
    for (const [g, w] of Object.entries(diff(saved.winners, v.winners) ?? {})) games[g] = { winnerTeamId: w };
    for (const [key, l] of Object.entries(diff(saved.lines, v.lines) ?? {})) { const [g, f] = key.split(' ') as [string, string]; games[g] = { ...games[g], lines: { ...games[g]?.lines, [f]: diff(saved.lines[key]!, l)! } }; }
    return act.saveResult(s.id, { games, ...(e.changes.score ? { score: v.score } : {}) });
  };
  const won = (i: number) => <input type="number" required min={0} max={Math.ceil(s.best_of / 2)} value={blank(v.score[i]!)} onChange={x => e.set({ score: v.score.map((n, j) => (j === i ? x.target.valueAsNumber : n)) })} />;
  return (
    <form className="result" onSubmit={x => { x.preventDefault(); e.run(save); }}>
      <div className="profile card"><label>{s.away_name} won{won(1)}</label><label>{s.home_name} won{won(0)}</label>
        <span className="small muted">{s.games.length ? 'This follows the games when you change who won one, unless you set it yourself.' : 'No games were played, so nobody earns fighter points. Use this for a forfeit.'}</span></div>
      {s.games.map(g => (
        <section key={g.id}>
          <div className="sec"><h2>Game {g.game_number}: {g.stage}</h2><label>Won by <select value={v.winners[g.id]} onChange={x => e.set({ winners: { ...v.winners, [g.id]: x.target.value } })}><Options list={teams} /></select></label></div>
          <div className="table-wrap"><table className="bulk">
            <thead><tr><th>Fighter</th>{STATS.map(([k, l]) => <th key={k}>{l}</th>)}{FLAGS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>{g.lines.map(l => {
              const id = `${g.id} ${l.fighter_id}`, line = v.lines[id]!, who = names[l.fighter_id] ?? 'Unknown';
              return (
                <tr key={id}><td>{who}</td>
                  {STATS.map(([k, label]) => <td key={k}><input type="number" required min={0} step={k.startsWith('damage') ? 0.1 : 1} aria-label={`${label}, ${who}, game ${g.game_number}`} value={blank(line[k] as number)} onChange={x => setLine(id, { [k]: x.target.valueAsNumber })} /></td>)}
                  {FLAGS.map(([k, label]) => <td key={k}><input type="checkbox" aria-label={`${label}, ${who}, game ${g.game_number}`} checked={line[k] as boolean} onChange={x => setLine(id, { [k]: x.target.checked })} /></td>)}
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
      ))}
      <div className="row actions"><button className="on" disabled={e.busy || (!e.changed && s.status === 'complete')}>{e.busy ? 'Saving…' : 'Save result'}</button><Status state={e.state} done="Saved. Standings, points and fantasy results are up to date." /></div>
    </form>
  );
}

// People ---------------------------------------------------------------------------------------------

function UserLine({ u, me }: { u: UserRow; me: boolean }) {
  const e = useEdit({ handle: u.handle, displayName: u.displayName }), v = e.value;
  return (
    <tr>
      <td><input aria-label={`Display name of ${u.handle}`} maxLength={40} value={v.displayName} onChange={x => e.set({ displayName: x.target.value })} /></td>
      <td><input aria-label={`Handle of ${u.handle}`} maxLength={20} value={v.handle} onChange={x => e.set({ handle: x.target.value })} /></td>
      <td>{u.isAdmin && <span className="pill gold">Admin</span>} {u.status === 'suspended' && <span className="pill red">Suspended</span>} {u.muted && <span className="pill">Muted</span>}</td>
      <td><span className="acts">
        <Why reason={unsaved(e)}><button type="button" disabled={e.busy || !e.changed} onClick={() => e.run(() => act.saveUser(u.id, e.changes))}>Save</button></Why>
        {!me && <button type="button" disabled={e.busy} onClick={() => { if (confirm(u.isAdmin ? `Remove ${u.handle} as an admin?` : `Make ${u.handle} an admin? They can change everything, including who is an admin.`)) e.run(() => act.saveUser(u.id, { isAdmin: !u.isAdmin })); }}>{u.isAdmin ? 'Remove admin' : 'Make admin'}</button>}
        {!me && <button type="button" disabled={e.busy} onClick={() => { if (u.status === 'suspended' || confirm(`Suspend ${u.handle}? They can’t use their account until you lift it.`)) e.run(() => act.saveUser(u.id, { status: u.status === 'suspended' ? 'active' : 'suspended' })); }}>{u.status === 'suspended' ? 'Lift suspension' : 'Suspend'}</button>}
        <button type="button" disabled={e.busy} onClick={() => e.run(() => act.saveUser(u.id, { muted: !u.muted }))}>{u.muted ? 'Unmute in chat' : 'Mute in chat'}</button>
      </span><Status state={e.state} /></td>
    </tr>
  );
}

export function People({ users, changes, me, query, seasonId }: { users: UserRow[]; changes: SiteChange[]; me: string; query: string; seasonId: string }) {
  const say = (c: SiteChange) => {
    if (c.action === 'season.delete') return `${c.before.name} deleted`;
    if (c.action === 'site.look') return 'Name, colors, menu or home page changed';
    if (c.action === 'site.video') return c.after.id ? 'Live video set' : 'Live video removed';
    if (c.action === 'site.announcement') return c.after.text ? `Announcement: ${c.after.text}` : 'Announcement removed';
    const what = { handle: 'handle', displayName: 'display name', status: 'status', isAdmin: 'admin', muted: 'muted in chat' } as Record<string, string>, show = (x: unknown) => (typeof x === 'boolean' ? (x ? 'yes' : 'no') : String(x));
    return `${c.target}: ${Object.keys(c.after).map(k => `${what[k]} from ${show(c.before[k])} to ${show(c.after[k])}`).join(', ')}`;
  };
  return (<>
    <form className="row actions" action="/admin/people"><input type="hidden" name="season" value={seasonId} /><input name="q" type="search" aria-label="Find a person" placeholder="Name or handle" defaultValue={query} /><button>Find</button></form>
    {users.length ? <div className="table-wrap"><table className="bulk"><thead><tr><th>Name</th><th>Handle</th><th>Role</th><th aria-label="Actions" /></tr></thead><tbody>{users.map(u => <UserLine key={u.id} u={u} me={u.id === me} />)}</tbody></table></div> : <p className="notice">Nobody matches that. People appear here after they first sign in.</p>}
    {changes.length > 0 && <><div className="sec"><h2>Recent changes</h2></div><ul className="feed">{changes.map(c => <li key={c.id}><When at={c.at} /> {say(c)} <span className="muted">by {c.by ?? 'Script'}</span></li>)}</ul></>}
  </>);
}

export function AnnouncementForm({ now }: { now: Partial<Announcement> | null }) {
  const e = useEdit({ text: now?.text ?? '', link: now?.link ?? '', from: now?.from ?? '', until: now?.until ?? '' }), v = e.value;
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => act.saveAnnouncement({ text: v.text, link: v.link || null, from: v.from || null, until: v.until || null })); }}>
      <label>Announcement<input maxLength={300} value={v.text} onChange={x => e.set({ text: x.target.value })} /><span className="small muted">Shown at the top of every page. Empty it to remove it.</span></label>
      <label>Link (optional)<input maxLength={500} placeholder="/schedule or https://…" value={v.link} onChange={x => e.set({ link: x.target.value })} /></label>
      <LocalTime label="Show from (optional, your time zone)" value={v.from} onChange={from => e.set({ from })} />
      <LocalTime label="Show until (optional, your time zone)" value={v.until} onChange={until => e.set({ until })} />
      <Why reason={unsaved(e)}><button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save announcement'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}
export type { Option };
