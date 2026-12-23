'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ADMIN_PAGES } from '../lib/admin-pages';
import { useState, useTransition } from 'react';
import * as act from '../app/admin/actions';
import { calendarIssues, clashNote, firstMatchDate, firstMatchNote, fitTimes, lengthNote, mostPerWeek, newIssues, SEASON_LIMITS, startIssues, weeksNote } from '../../api/src/domain/seasonRules';
import { USUAL_CHEMISTRY } from '../../api/src/domain/cpuLeague';
import { chemistryOn, divisionStops, movedStops, nameStops, nowIn, settingMost, settingNotes, settingStops, settingValues, sharedName } from '../lib/season-checks';
import { shapeNotes } from '../lib/season-shape';
import { MANAGER_LIMITS, managerCalendarIssues, managerIssues, managerMostPerWeek } from '../../api/src/domain/managerRules';
import type { Announcement, Editor, SavedSetting, SeasonListing, SeasonShapes, SetDetail, SiteChange, TestView, Tools, UserRow } from '../lib/types';
import { etDay, etTime } from '../lib/format';
import { Checks, Options, Status, useEdit, type Option } from './admin-forms';
import type { ThingKind } from '../lib/art';
import { ThingIcon } from './art';
import { SUMMONS } from '../lib/summons';
import { LocalTime } from './local-time';
import { ColHead, LinkTip, Said, Why, Word } from './tip';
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

export function SettingsForm({ data, tools, groups }: { data: Editor; tools: Tools; groups: string[] }) {
  const { settings } = tools, seasonId = data.season.id, checked = { data, tools };
  const e = useEdit<Record<string, unknown>>(settingValues(tools)), stops = settingStops(checked, e.value), notes = settingNotes(checked, e.changes, e.value);
  // A number that depends on the season stops at what fits, or at what was saved if that is more.
  const most = (s: SavedSetting & { type: 'number' }) => { const n = settingMost(checked, s.key, e.value); return n === undefined || Number.isNaN(n) ? s.max : Math.min(s.max, Math.max(s.min, n, Number(s.value) || 0)); };
  // Chemistry has no switch of its own in the API: it is on when any of its effects is above 0.
  const saved = settingValues(tools), [chemistry, setChemistry] = useState(() => chemistryOn(saved));
  const switchChemistry = (on: boolean) => { setChemistry(on); e.set(Object.fromEntries(Object.entries(USUAL_CHEMISTRY).map(([k, usual]) => [`chemistry.${k}`, !on ? 0 : chemistryOn(saved) ? saved[`chemistry.${k}`] : usual]))); };
  const hidden = (key: string) => (key === 'playoffs.perConference' ? e.value['playoffs.from'] !== 'conferences' : key === 'playoffs.teams' ? e.value['playoffs.from'] !== 'season' : key.startsWith('chemistry.') && !chemistry);
  // A box that disappears keeps what was saved, so a half-typed number in it can't stop the save.
  const chosen = (key: string, x: unknown) => e.set({ [key]: x, ...(key === 'playoffs.from' ? { 'playoffs.perConference': saved['playoffs.perConference'], 'playoffs.teams': saved['playoffs.teams'] } : {}) });
  const field = (s: SavedSetting) => {
    const v = e.value[s.key], set = (x: unknown) => chosen(s.key, x), note = s.note && <span className="small muted">{s.note}</span>;
    if (s.type === 'switch' && !s.optional) return <label key={s.key} className="check"><input type="checkbox" checked={v as boolean} onChange={x => set(x.target.checked)} /> <Said k={settingTerm(s.key)}>{s.label}</Said></label>;
    if (s.type === 'text') return <label key={s.key}><Said k={settingTerm(s.key)}>{s.label}</Said><input maxLength={s.max} value={(v as string | null) ?? ''} onChange={x => set(x.target.value.trim() ? x.target.value : null)} />{note}</label>;
    if (s.type === 'number') return <label key={s.key}><Said k={settingTerm(s.key)}>{s.label}</Said><input type="number" required={!s.optional} min={s.min} max={most(s)} step={s.step ?? 1} placeholder={s.optional && s.group === 'Playoffs' ? 'Same as the regular season' : undefined} value={v === null ? '' : blank(v as number)} onChange={x => set(x.target.value === '' && s.optional ? null : x.target.valueAsNumber)} />{note}</label>;
    const options: Array<[string | number | boolean, string]> = s.type === 'switch' ? [[true, 'Yes'], [false, 'No']] : s.options!.filter(([o]) => !/^fantasy\.sizes\..*\.playoffTeams$/.test(s.key) || Number(o) <= Number(s.key.split('.')[2]) || o === s.value);
    return <label key={s.key}><Said k={settingTerm(s.key)}>{s.label}</Said><select value={String(v)} onChange={x => set(x.target.value === 'null' ? null : options.find(([o]) => String(o) === x.target.value)![0])}>{s.optional && <option value="null">Same as the regular season</option>}{options.map(([o, l]) => <option key={String(o)} value={String(o)}>{l}</option>)}</select>{note}</label>;
  };
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => act.saveSettings(seasonId, e.changes)); }}>
      {groups.map(g => <fieldset key={g}><legend>{g}</legend>{g === 'Chemistry' && <label className="check"><input type="checkbox" checked={chemistry} onChange={x => switchChemistry(x.target.checked)} /> <Word k="chemistry">Chemistry</Word></label>}{settings.filter(s => s.group === g && !hidden(s.key)).map(field)}</fieldset>)}
      <Checks stops={stops} notes={notes} />
      <Why reason={stops[0]}><button disabled={e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save settings'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

// Every team at once -----------------------------------------------------------------

export function AllTeams({ data, tools }: { data: Editor; tools: Tools }) {
  const ids = data.teams.map(t => t.id), team = (id: string) => data.teams.find(t => t.id === id)!;
  const summons = (tools.summons?.kinds ?? []).filter(k => k.on).map(k => ({ kind: k.kind as ThingKind, title: SUMMONS[k.kind].one, list: k.list.filter(s => !k.leftOut.includes(s.slug)) }));
  const owner = new Map(data.teams.flatMap(t => [...t.itemIds, ...(t.summonIds ?? [])].map(i => [i, t.id] as const)));
  const saved = {
    teams: each(ids, id => ({ name: team(id).name, shortName: team(id).shortName, color: team(id).color ?? '#6479a3', divisionId: team(id).divisionId })),
    pairs: each(ids, id => data.fighters.filter(f => f.teamId === id).sort((a, b) => (a.turn ?? 0) - (b.turn ?? 0)).map(f => f.id)),
    levels: Object.fromEntries(data.fighters.map(f => [f.id, f.level])),
    chemistry: each(ids, id => tools.chemistry[id]!.matches),
    stages: each(ids, id => [...team(id).stageIds].sort()),
    owners: Object.fromEntries([...data.items, ...summons.flatMap(k => k.list)].map(i => [i.id, owner.get(i.id) ?? null])) as Record<string, string | null>,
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
  const stops = [...(changes.teams && !alone ? nameStops(Object.values(saved.teams), Object.values(v.teams)) : []), ...(changes.teams ? movedStops(tools, Object.fromEntries(ids.map(id => [id, v.teams[id]!.divisionId]))) : [])];
  const save = (
    <div className="row actions">
      <Checks stops={stops} />
      <Why reason={!e.busy && stops[0]}><button type="button" className="on" disabled={e.busy || !changed || stops.length > 0} onClick={() => e.run(() => act.saveTeams(data.season.id, changes))}>{e.busy ? 'Saving…' : 'Save all teams'}</button></Why>
      <Status state={e.state} />
    </div>
  );
  return (<>
    {save}
    <div className="table-wrap fit"><table className="bulk stack early">
      <thead><tr><th>{alone ? 'Fighter' : 'Team'}</th><th><ColHead tip="Short name, shown where space is tight.">Short</ColHead></th><th>Color</th><th>Division</th><th>{alone ? 'Character' : 'Fighters'} and <Word k="level">level{!alone && 's'}</Word></th>{!alone && <th><Word k="chemistry">Matches together</Word></th>}</tr></thead>
      <tbody>{ids.map(id => {
        const t = v.teams[id]!, edit = (c: Partial<typeof t>) => put('teams', id, { ...t, ...c }), who = team(id).name;
        return (
          <tr key={id}>
            <td><div className="small"><LinkTip kind="team" id={id}>{who}</LinkTip></div><input aria-label={`Name of ${who}`} disabled={alone} maxLength={40} value={t.name} onChange={x => edit({ name: x.target.value })} /></td>
            <td data-label="Short"><input aria-label={`Short name of ${who}`} disabled={alone} size={4} maxLength={4} value={t.shortName} onChange={x => edit({ shortName: x.target.value })} /></td>
            <td data-label="Color"><input type="color" aria-label={`Color of ${who}`} value={t.color} onChange={x => edit({ color: x.target.value })} /></td>
            <td className="span" data-label="Division"><select aria-label={`Division of ${who}`} value={t.divisionId} onChange={x => edit({ divisionId: x.target.value })}>{data.divisions.map(d => <option key={d.id} value={d.id}>{d.conference} · {d.name}</option>)}</select></td>
            <td className="span" data-label={alone ? 'Character and level' : 'Fighters and levels'}>{v.pairs[id]!.map((f, i) => (
              <div key={i} className="pairline">
                <select aria-label={`Fighter ${i + 1} of ${who}`} value={f} onChange={x => place(id, i, x.target.value)}><Options list={fighters} /></select>
                <select aria-label={`Level of ${name(f)}`} value={v.levels[f]} onChange={x => put('levels', f, Number(x.target.value))}>{Array.from({ length: hi - lo + 1 }, (_, n) => lo + n).map(n => <option key={n}>{n}</option>)}</select>
              </div>
            ))}</td>
            {!alone && <td data-label="Matches together"><input type="number" aria-label={`Matches together for ${who}`} min={0} max={100} value={blank(v.chemistry[id]!)} onChange={x => put('chemistry', id, x.target.valueAsNumber)} /></td>}
          </tr>
        );
      })}</tbody>
    </table></div>
    {[{ kind: 'item' as ThingKind, title: 'item', list: data.items as Option[] }, ...summons].map(({ kind, title, list }) => <div key={title}><div className="sec"><h2>Who has each {title === 'item' ? <Word k="teamItems">item</Word> : title}</h2></div>
    <div className="pick-grid">{list.map(i => <label key={i.id}><span className="thing-name"><ThingIcon kind={kind} name={i.name} game={data.fighters[0]?.game} /> {i.name}</span><select value={v.owners[i.id] ?? ''} onChange={x => put('owners', i.id, x.target.value || null)}><option value="">Nobody</option>{ids.map(t => <option key={t} value={t}>{v.teams[t]!.name}</option>)}</select></label>)}</div></div>)}
    <div className="sec"><h2><Word k="homeStages" /></h2></div>
    <ul className="home-stages">{ids.map(t => {
      const own = v.stages[t]!, who = v.teams[t]!.name;
      return (
        <li key={t}><LinkTip kind="team" id={t}><b>{who}</b></LinkTip>
          <span className="chips">{data.stages.filter(s => own.includes(s.id)).map(s => (
            <span key={s.id} className="chip">{s.name} <Why reason={own.length === 1 && 'Every team needs a home stage.'}><button type="button" aria-label={`Remove ${s.name} from ${who}`} disabled={own.length === 1} onClick={() => put('stages', t, own.filter(x => x !== s.id))}>×</button></Why></span>
          ))}</span>
          <select aria-label={`Add a home stage to ${who}`} value="" onChange={x => put('stages', t, [...own, x.target.value].sort())}><option value="">Add a stage</option><Options list={data.stages.filter(s => !own.includes(s.id))} /></select></li>
      );
    })}</ul>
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
      <button type="button" disabled={e.busy || v.from > v.to} onClick={() => go('reroll', 'Give every fighter a new random level?')}>Reroll all levels</button>
      <button type="button" disabled={e.busy || v.from > v.to} onClick={() => go('balance', 'Give every fighter a new level, with the same total for every team?')}>Balance the teams</button>
      <Status state={e.state} done="Done." />
    </div>
  );
}

// The season -----------------------------------------------------------------------------

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function SeasonForm({ data, tools }: { data: Editor; tools: Tools }) {
  const e = useEdit({ name: data.season.name, ...tools.calendar }), v = e.value, { name, ...calendar } = e.changes, open = !['playoffs', 'complete'].includes(data.season.phase);
  const begun = tools.openWeek > 1, onlyTimes = !('regularWeeks' in calendar) && !('matchesPerWeek' in calendar);
  const ask = !begun ? 'Replace every match with a new schedule?'
    : onlyTimes ? `Give every match from week ${tools.openWeek} on a new day and time?` : `Change the schedule from week ${tools.openWeek} on? Matches that are taken off can’t be brought back.`;
  const rebuild = Object.keys(calendar).some(k => k !== 'startsOn'), n = data.teams.length, set = settingValues(tools), perWeek = SEASON_LIMITS.matchesPerWeek.filter(x => x <= mostPerWeek(n) || x === tools.calendar.matchesPerWeek);
  const played = Math.max(1, tools.openWeek - 1), moved = Object.keys(calendar).length > 0;
  const first = begun ? tools.calendar.startsOn : firstMatchDate(v.startsOn, v, n * v.matchesPerWeek / 2) ?? v.startsOn;
  const stops = moved ? [...newIssues(calendarIssues(n, tools.calendar), calendarIssues(n, v)), ...(begun ? [] : startIssues(first, nowIn(data.season), v.startsOn))].map(i => i.text) : [];
  if (moved && begun && v.regularWeeks < played) stops.push(`Week ${played} has already begun`);
  const notes = moved && !stops.length ? [firstMatchNote(v.startsOn, first), clashNote({ ...v, startsOn: first }, tools.playing ?? []), weeksNote(v.regularWeeks), lengthNote(v.slotTimesEt, { bestOf: data.rules.bestOfRegular, timerMinutes: data.rules.timerMinutes, breakSeconds: set['show.break'], betweenSeconds: set['show.postgame'] + set['show.between'] })] : [];
  const save = async () => {
    if (name !== undefined) { const r = await act.renameSeason(data.season.id, name); if (r.error) return r; }
    return Object.keys(calendar).length ? act.saveCalendar(data.season.id, calendar) : { ok: true };
  };
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); if (!rebuild || confirm(ask)) e.run(save); }}>
      <label>Season name<input required maxLength={40} value={v.name} onChange={x => e.set({ name: x.target.value })} /></label>
      <fieldset disabled={!open}><legend>Calendar</legend>
        {!open && <span className="small muted">The regular season is over.</span>}
        {open && begun && <span className="small muted">Changes start in week {tools.openWeek}.</span>}
        <label>First week<Why reason={open && begun && 'The season has started.'}><input type="date" required disabled={begun} value={v.startsOn} onChange={x => e.set({ startsOn: x.target.value })} /></Why></label>
        <label>Regular season weeks<input type="number" required min={begun ? played : SEASON_LIMITS.weeks[0]} max={SEASON_LIMITS.weeks[1]} value={blank(v.regularWeeks)} onChange={x => e.set({ regularWeeks: x.target.valueAsNumber })} /></label>
        <label>Matches a week for each team<select value={v.matchesPerWeek} onChange={x => e.set({ matchesPerWeek: Number(x.target.value) })}>{perWeek.map(x => <option key={x}>{x}</option>)}</select></label>
        <b>Match days</b>
        <div>{DAYS.map((d, i) => <label key={d} className="check"><input type="checkbox" checked={v.matchDays.includes(i)} onChange={x => e.set({ matchDays: x.target.checked ? [...v.matchDays, i].sort() : v.matchDays.filter(y => y !== i) })} /> {d}</label>)}</div>
        <b>Match times (ET)</b>
        {v.slotTimesEt.map((t, i) => <div key={i} className="slot"><SlotTime n={i + 1} value={t} onChange={time => e.set({ slotTimesEt: v.slotTimesEt.map((y, j) => (j === i ? time : y)) })} />
          {v.slotTimesEt.length > 1 && <button type="button" aria-label={`Remove ${t}`} onClick={() => e.set({ slotTimesEt: v.slotTimesEt.filter((_, j) => j !== i) })}>Remove</button>}</div>)}
        <button type="button" disabled={v.slotTimesEt.length >= SEASON_LIMITS.times} onClick={() => e.set({ slotTimesEt: [...v.slotTimesEt, ''] })}>Add a time</button>
      </fieldset>
      <Checks stops={stops} notes={notes} />
      <Why reason={stops[0]}><button disabled={e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save season'}</button></Why>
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
  const teamsIn = (key: string) => data.teams.filter(t => v.place[t.id] === key).length, homeless = data.teams.some(t => !v.conferences.some(c => c.divisions.some(d => d.key === v.place[t.id])));
  const stops = !e.changed ? [] : homeless ? ['Every team needs a division'] : divisionStops(tools, v.conferences.map(c => ({ name: c.name, divisions: c.divisions.map(d => ({ name: d.name, teams: teamsIn(d.key) })) })));
  const twice = e.changed && sharedName(v.conferences);
  if (twice) stops.push(twice);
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
      <button type="button" disabled={fixed} onClick={() => e.set({ conferences: [...v.conferences, { id: null, name: '', divisions: [fresh()] }] })}>Add a conference</button>
      <fieldset disabled={fixed}><legend>Teams</legend>{data.teams.map(t => {
        const here = v.conferences.some(c => c.divisions.some(d => d.key === v.place[t.id]));
        return <label key={t.id}><LinkTip kind="team" id={t.id}>{t.name}</LinkTip><select required value={here ? v.place[t.id] : ''} onChange={x => e.set({ place: { ...v.place, [t.id]: x.target.value } })}>{!here && <option value="">Choose a division</option>}
          {v.conferences.map((c, ci) => <optgroup key={ci} label={c.name || 'New conference'}>{c.divisions.map(d => <option key={d.key} value={d.key}>{d.name || 'New division'}</option>)}</optgroup>)}</select></label>;
      })}</fieldset>
      <Checks stops={stops} />
      <Why reason={!fixed && (stops[0])}><button disabled={fixed || e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save divisions'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

export function SeasonSwitches({ season, startsOn }: { season: Editor['season']; startsOn: string }) {
  const e = useEdit({}), id = season.id, late = season.phase === 'setup' && startIssues(startsOn, nowIn(season))[0]?.text;
  const ask = (question: string, what: () => Promise<act.Result>) => { if (confirm(question)) e.run(what); };
  return (
    <div className="card profile">
      {season.phase === 'setup' ? (<>
        {late && <Checks stops={[late]} />}
        <Why reason={late}><button type="button" disabled={e.busy || !!late} onClick={() => { if (confirm(`Open ${season.name} to everyone?`)) e.run(() => act.openSeason(id)); }}>Open to everyone</button></Why>
      </>) : season.phase !== 'complete' && (<>
        {season.paused && <p>The league is paused.</p>}
        <button type="button" disabled={e.busy} onClick={() => { if (!season.paused || confirm('Continue the league? Matches whose time has passed start right away.')) e.run(() => act.pauseSeason(id, !season.paused)); }}>{season.paused ? 'Continue the league' : 'Pause the league'}</button>
        {season.phase === 'drafting' && <button type="button" disabled={e.busy} onClick={() => ask(`Hide ${season.name} from everyone but admins?`, () => act.seasonStep(id, 'hide'))}>Hide it again</button>}
        <button type="button" disabled={e.busy} onClick={() => ask(`End ${season.name} now? Its fantasy leagues finish as they stand.`, () => act.seasonStep(id, 'end'))}>End the season early</button>
      </>)}
      {season.phase === 'complete' && <button type="button" disabled={e.busy} onClick={() => e.run(() => act.seasonStep(id, 'reopen'))}>Reopen the season</button>}
      <Status state={e.state} done="Done." />
      <Link href={`/admin/seasons?season=${id}&delete=${id}`}>Delete this season ›</Link>
    </div>
  );
}

export function Presets({ seasonId, presets }: { seasonId: string; presets: Tools['presets'] }) {
  const e = useEdit({ name: '', preset: '', settings: true, teams: true }), v = e.value, chosen = presets.find(p => p.id === v.preset);
  const pick = (key: 'settings' | 'teams', label: string) => <label className="check"><input type="checkbox" checked={v[key]} onChange={x => e.set({ [key]: x.target.checked })} /> {label}</label>;
  return (
    <div className="card profile">
      <label>Save this season’s setup as<input maxLength={40} value={v.name} placeholder="Name" onChange={x => e.set({ name: x.target.value })} /></label>
      <button type="button" disabled={e.busy || !v.name.trim()} onClick={() => { if (!presets.some(p => p.name === v.name.trim()) || confirm(`Replace the preset ${v.name.trim()}?`)) e.run(() => act.savePreset(seasonId, v.name)); }}>Save preset</button>
      {presets.length > 0 && (<>
        <label>Load a preset<select value={chosen ? v.preset : ''} onChange={x => e.set({ preset: x.target.value })}><option value="">Choose one</option><Options list={presets} /></select></label>
        {pick('settings', 'Rules, settings and points')}{pick('teams', 'Teams, fighters, levels, stages and items')}
        <div className="row actions">
          <button type="button" disabled={e.busy || !chosen || !(v.settings || v.teams)} onClick={() => { if (confirm(`Load ${chosen!.name} into this season?`)) e.run(() => act.loadPreset(seasonId, chosen!.id, { settings: v.settings, teams: v.teams })); }}>Load preset</button>
          <button type="button" disabled={e.busy || !chosen} onClick={() => { if (confirm(`Delete the preset ${chosen!.name}?`)) e.run(() => act.deletePreset(chosen!.id)); }}>Delete preset</button>
        </div>
      </>)}
      <Status state={e.state} done="Done." />
    </div>
  );
}

/** A number chosen from those that work. One chosen before something else changed stays, so it never changes by itself. */
function PickNumber({ label, value, from, onChange }: { label: string; value: number; from: number[]; onChange: (n: number) => void }) {
  return <label>{label}<select value={value} onChange={x => onChange(Number(x.target.value))}>{[...new Set([...from, value])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n}</option>)}</select></label>;
}

const range = ([from, to]: readonly [number, number]) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

export function NewSeason({ seasons, presets, from, shapes }: { seasons: SeasonListing[]; presets: Tools['presets']; /** The season to copy at first. None when there are no seasons. */ from?: string; shapes: SeasonShapes }) {
  const start = (source: string) => { const s = shapes.sources[source]!; return { source, regularWeeks: s.regularWeeks, teams: s.teams, size: s.size, characterIds: s.characterIds, manager: !!s.manager, owners: s.manager?.owners ?? 8, squads: s.manager?.squads ?? 4, squadSize: s.manager?.size ?? Math.min(s.size || 2, s.atOnce ?? 2), perWeek: 2 }; };
  const e = useEdit({ name: '', startsOn: '', keepTeams: true, own: false, ...start(from ? `season:${from}` : 'none:melee') }), v = e.value, router = useRouter();
  const copied = shapes.sources[v.source]!, { gameId } = copied, alone = v.size === 1, canAlone = !!shapes.games[gameId]!.singles, characters = shapes.games[gameId]!.characters, shape = shapeNotes(shapes, gameId, v.teams, v.size, v.characterIds.length, copied), [least, most] = SEASON_LIMITS.weeks;
  const entries = v.manager ? v.owners * v.squads : !v.own ? copied.teams : alone ? v.characterIds.length : v.teams;
  const plan = fitTimes(entries, { matchDays: copied.matchDays ?? [], slotTimesEt: copied.slotTimesEt ?? [], matchesPerWeek: v.manager ? v.perWeek : copied.matchesPerWeek ?? 2, regularWeeks: v.regularWeeks }, v.manager ? managerMostPerWeek({ owners: v.owners, squads: v.squads }) : undefined);
  const first = firstMatchDate(v.startsOn, plan, entries * plan.matchesPerWeek / 2) ?? v.startsOn;
  const dates = v.startsOn ? startIssues(first, new Date(), v.startsOn).map(i => i.text) : [], weeks = v.regularWeeks >= least && v.regularWeeks <= most ? [] : [`${least} to ${most} weeks`];
  const grid = { owners: v.owners, squads: v.squads }, times = { matchDays: copied.matchDays ?? [], slotTimesEt: copied.slotTimesEt ?? [], matchesPerWeek: v.perWeek, regularWeeks: v.regularWeeks };
  const managed = v.manager ? managerIssues({ ...grid, size: v.squadSize, characters: v.characterIds.length, atOnce: copied.atOnce ?? 2, singlesReady: canAlone }) : [];
  if (v.manager && !managed.length) managed.push(...managerCalendarIssues(grid, times).filter(i => i.code === 'bad_matches_per_week'));
  const resize = (set: { owners?: number; squads?: number }) => { const g = { ...grid, ...set }; e.set({ ...set, perWeek: Math.min(v.perWeek, managerMostPerWeek(g) || 1) }); };
  const stops = [...dates, ...weeks, ...(v.manager ? managed.map(i => i.text) : v.own ? shape.stops : [])], blocked = stops.length > 0, testOnly = gameId === 'ssb64' || (v.manager && gameId === 'ultimate');
  const clash = !blocked && v.startsOn && copied.matchDays && copied.slotTimesEt && clashNote({ ...plan, startsOn: first }, shapes.playing ?? []);
  const create = async (test: boolean) => {
    const [kind, id] = v.source.split(':');
    const r = await act.createSeason({ name: v.name || 'Test season', ...(v.startsOn ? { startsOn: v.startsOn } : {}), ...(kind === 'season' ? { fromSeason: id } : kind === 'preset' ? { fromPreset: id } : id ? { gameId: id } : {}), keepTeams: v.keepTeams, regularWeeks: v.regularWeeks,
      ...(v.manager ? { mode: 'manager', owners: v.owners, squads: v.squads, teamSize: v.squadSize, matchesPerWeek: v.perWeek, characterIds: v.characterIds } : v.own ? { teams: alone ? v.characterIds.length : v.teams, teamSize: v.size, characterIds: v.characterIds } : {}), test });
    if (r.id) router.push(`/admin/${test ? 'test' : 'season'}?season=${r.id}`);
    return r;
  };
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => create(false)); }}>
      <label>Name<input maxLength={40} value={v.name} placeholder="Season 3" onChange={x => e.set({ name: x.target.value })} /></label>
      <label>First week<input type="date" value={v.startsOn} onChange={x => e.set({ startsOn: x.target.value })} /></label>
      <label>Start from<select value={v.source} onChange={x => e.set(start(x.target.value))}>
        {seasons.length > 0 && <optgroup label="Copy a season">{seasons.map(s => <option key={s.id} value={`season:${s.id}`}>{s.name}</option>)}</optgroup>}
        {presets.length > 0 && <optgroup label="Use a preset">{presets.map(p => <option key={p.id} value={`preset:${p.id}`}>{p.name}</option>)}</optgroup>}
        <optgroup label="Start fresh with the standard settings">
          <option value="none:melee">Melee: 13 pairs</option>
          {[['smash-remix', 'Smash Remix'], ['brawl', 'Brawl'], ['project-m', 'Project M'], ['smash4', 'Smash 4 for Wii U'], ['smash4-3ds', 'Smash 4 for 3DS']].map(([id, name]) => <option key={id} value={`none:${id}`}>{name}: 13 teams of three</option>)}
          <option value="none:ultimate">Ultimate: 32 teams of three</option>
          <option value="none:ssb64">Smash 64: 6 pairs (test seasons only)</option>
        </optgroup></select></label>
      {!v.manager && !v.source.startsWith('none') && <label className="check"><input type="checkbox" checked={v.keepTeams} onChange={x => e.set({ keepTeams: x.target.checked })} /> Keep its teams, levels, stages and items</label>}
      <label>Regular season weeks<input type="number" min={least} max={most} value={blank(v.regularWeeks)} onChange={x => e.set({ regularWeeks: x.target.valueAsNumber })} /></label>
      <Checks stops={[...dates, ...weeks]} notes={[!blocked && v.startsOn && firstMatchNote(v.startsOn, first), clash, weeksNote(v.regularWeeks)]} />
      <Why reason={!!copied.manager && 'A copy of a manager season is one too.'}><label className="check"><input type="checkbox" disabled={!!copied.manager} checked={v.manager} onChange={x => e.set({ manager: x.target.checked })} /> Manager season: a few owners run every team</label></Why>
      {v.manager && <fieldset><legend>Owners and teams</legend>
        <PickNumber label="Owners" value={v.owners} from={range(MANAGER_LIMITS.owners)} onChange={owners => resize({ owners })} />
        <PickNumber label="Teams for each owner" value={v.squads} from={range(MANAGER_LIMITS.squads)} onChange={squads => resize({ squads })} />
        <PickNumber label="Fighters on each team" value={v.squadSize} from={range([canAlone ? 1 : 2, copied.atOnce ?? 2])} onChange={squadSize => e.set({ squadSize })} />
        <PickNumber label="Matches a week for each team" value={v.perWeek} from={range([1, managerMostPerWeek(grid)])} onChange={perWeek => e.set({ perWeek })} />
        <details><summary>{v.characterIds.length} of {characters.length} characters are in</summary>
          <div className="row actions"><button type="button" onClick={() => e.set({ characterIds: characters.map(c => c.id) })}>Choose all</button><button type="button" onClick={() => e.set({ characterIds: [] })}>Clear</button></div>
          <div className="tick-grid">{characters.map(c => <label key={c.id} className="check"><input type="checkbox" checked={v.characterIds.includes(c.id)} onChange={x => e.set({ characterIds: x.target.checked ? [...v.characterIds, c.id] : v.characterIds.filter(y => y !== c.id) })} /> {c.name}</label>)}</div></details>
        <Checks stops={managed.map(i => i.text)} notes={[]} />
      </fieldset>}
      {!v.manager && <label className="check"><input type="checkbox" checked={v.own} onChange={x => e.set({ own: x.target.checked })} /> Change the teams or who is in</label>}
      {v.own && !v.manager && <fieldset><legend>{alone ? 'Fighters' : 'Teams and characters'}</legend>
        <Why reason={!canAlone && !alone && 'This game’s matches can’t be one against one yet.'}><label className="check"><input type="checkbox" disabled={!canAlone && !alone} checked={alone} onChange={x => e.set({ size: x.target.checked ? 1 : 2 })} /> No teams: every fighter competes alone</label></Why>
        {!alone && <><PickNumber label="Teams" value={v.teams} from={shape.teams} onChange={teams => e.set({ teams })} />
        <PickNumber label="Fighters on each team" value={v.size} from={shape.sizes} onChange={size => e.set({ size })} /></>}
        <div className="row actions"><b>{v.characterIds.length} of {characters.length} characters are in</b>
          <button type="button" onClick={() => e.set({ characterIds: characters.map(c => c.id) })}>Choose all</button><button type="button" onClick={() => e.set({ characterIds: [] })}>Clear</button></div>
        <div className="tick-grid">{characters.map(c => <label key={c.id} className="check"><input type="checkbox" checked={v.characterIds.includes(c.id)} onChange={x => e.set({ characterIds: x.target.checked ? [...v.characterIds, c.id] : v.characterIds.filter(y => y !== c.id) })} /> {c.name}</label>)}</div>
        <Checks stops={shape.stops} notes={shape.notes} />
      </fieldset>}
      <div className="row actions">
        <Why reason={!e.busy && (blocked ? stops[0] : testOnly && (v.manager ? 'Ultimate manager seasons are test seasons until traits work in league matches.' : 'Smash 64 only has test seasons.'))}><button disabled={blocked || e.busy || !v.name.trim() || !v.startsOn || testOnly}>{e.busy ? 'Creating…' : 'Create season'}</button></Why>
        <Why reason={!e.busy && blocked && stops[0]}><button type="button" disabled={blocked || e.busy} onClick={() => e.run(() => create(true))}>Create test season</button></Why>
      </div>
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
        <button type="button" disabled={e.busy} onClick={() => e.run(() => act.viewSeason(viewing ? null : seasonId))}>{viewing ? 'Show me the real season' : 'Show me this season'}</button>
        {['setup', 'drafting'].includes(test.phase) && <button type="button" disabled={e.busy} onClick={() => e.run(() => act.fillLeagues(seasonId))}>Fill leagues with test owners</button>}
      </div>
      <Status state={e.state} done="Done." />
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
      if (!whole || confirm('Score the whole season again? Final fantasy results can change.')) e.run(() => act.saveScoring(seasonId, { weights, setWinBonus, wholeSeason: whole }));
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
        {!s.games.length && <span className="small muted">No games were played, so nobody earns fighter points.</span>}</div>
      {s.games.map(g => (
        <section key={g.id}>
          <div className="sec"><h2>Game {g.game_number}: {g.stage}</h2><label>Won by <select value={v.winners[g.id]} onChange={x => e.set({ winners: { ...v.winners, [g.id]: x.target.value } })}><Options list={teams} /></select></label></div>
          <div className="table-wrap fit"><table className="bulk stack always">
            <thead><tr><th>Fighter</th>{STATS.map(([k, l]) => <th key={k}>{l}</th>)}{FLAGS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>{g.lines.map(l => {
              const id = `${g.id} ${l.fighter_id}`, line = v.lines[id]!, who = names[l.fighter_id] ?? 'Unknown';
              return (
                <tr key={id}><td><b>{who}</b></td>
                  {STATS.map(([k, label]) => <td key={k} data-label={label}><input type="number" required min={0} step={k.startsWith('damage') ? 0.1 : 1} aria-label={`${label}, ${who}, game ${g.game_number}`} value={blank(line[k] as number)} onChange={x => setLine(id, { [k]: x.target.valueAsNumber })} /></td>)}
                  {FLAGS.map(([k, label]) => <td key={k} data-label={label}><input type="checkbox" aria-label={`${label}, ${who}, game ${g.game_number}`} checked={line[k] as boolean} onChange={x => setLine(id, { [k]: x.target.checked })} /></td>)}
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
      ))}
      <div className="row actions"><button className="on" disabled={e.busy || (!e.changed && s.status === 'complete')}>{e.busy ? 'Saving…' : 'Save result'}</button><Status state={e.state} done="Saved." /></div>
    </form>
  );
}

// People ---------------------------------------------------------------------------------------------

const PART_NAMES = ADMIN_PAGES.map(([label]) => [label.toLowerCase(), label] as const);

function UserLine({ u, me, full, owner }: { u: UserRow; me: boolean; full: boolean; owner: boolean }) {
  const e = useEdit({ handle: u.handle, displayName: u.displayName }), v = e.value, mine = me || !(u.isOwner || (u.isAdmin && !full));
  const parts = u.adminParts ?? PART_NAMES.map(([k]) => k), flip = (k: string) => (parts.includes(k) ? parts.filter(x => x !== k) : [...parts, k]);
  return (
    <tr>
      <td><input disabled={!mine} aria-label={`Display name of ${u.handle}`} maxLength={40} value={v.displayName} onChange={x => e.set({ displayName: x.target.value })} /></td>
      <td className="span" data-label="Handle"><input disabled={!mine} aria-label={`Handle of ${u.handle}`} maxLength={20} value={v.handle} onChange={x => e.set({ handle: x.target.value })} /></td>
      <td className="full">{u.isOwner ? <span className="pill gold">Owner</span> : u.isAdmin && <span className="pill gold">Admin</span>} {u.status === 'suspended' && <span className="pill red">Suspended</span>} {u.muted && <span className="pill">Muted</span>}
        {u.isAdmin && !u.isOwner && !me && full && <fieldset className="parts" disabled={e.busy}><legend>Can change</legend>{PART_NAMES.map(([k, name]) => <label key={k} className="check"><input type="checkbox" checked={parts.includes(k)} disabled={parts.length === 1 && parts.includes(k)} onChange={() => e.run(() => act.saveUser(u.id, { adminParts: flip(k) }))} /> {name}</label>)}</fieldset>}</td>
      <td className="full"><span className="acts">
        <button type="button" disabled={e.busy || !e.changed} onClick={() => e.run(() => act.saveUser(u.id, e.changes))}>Save</button>
        {!me && full && !u.isOwner && <button type="button" disabled={e.busy} onClick={() => { if (confirm(u.isAdmin ? `Remove ${u.handle} as an admin?` : `Make ${u.handle} an admin?`)) e.run(() => act.saveUser(u.id, { isAdmin: !u.isAdmin })); }}>{u.isAdmin ? 'Remove admin' : 'Make admin'}</button>}
        {owner && !me && u.isAdmin && u.status === 'active' && <button type="button" disabled={e.busy} onClick={() => { if (confirm(`Make ${u.handle} the owner? You stay an admin, and only they can undo this.`)) e.run(() => act.saveUser(u.id, { isOwner: true })); }}>Make owner</button>}
        {!me && mine && <button type="button" disabled={e.busy} onClick={() => { if (u.status === 'suspended' || confirm(`Suspend ${u.handle}?`)) e.run(() => act.saveUser(u.id, { status: u.status === 'suspended' ? 'active' : 'suspended' })); }}>{u.status === 'suspended' ? 'Lift suspension' : 'Suspend'}</button>}
        {mine && <button type="button" disabled={e.busy} onClick={() => e.run(() => act.saveUser(u.id, { muted: !u.muted }))}>{u.muted ? 'Unmute in chat' : 'Mute in chat'}</button>}
      </span><Status state={e.state} /></td>
    </tr>
  );
}

export function People({ users, changes, me, parts, owner = false, query, page = 1, more = false, seasonId }: { users: UserRow[]; changes: SiteChange[]; me: string; parts?: string[] | null; owner?: boolean; query: string; page?: number; more?: boolean; seasonId: string }) {
  const at = (n: number) => `/admin/people?${new URLSearchParams({ season: seasonId, q: query, page: String(n) })}`;
  const say = (c: SiteChange) => {
    if (c.action === 'season.delete') return `${c.before.name} deleted`;
    if (c.action === 'site.look') return 'Name, colors, menu or home page changed';
    if (c.action === 'pc.pair') return `Match PC connected: ${c.after.name}`;
    if (c.action === 'pc.rename') return `Match PC ${c.before.name} renamed ${c.after.name}`;
    if (c.action === 'pc.remove') return `Match PC removed: ${c.before.name}`;
    if (c.action === 'pc.priority') return `${c.target ?? 'Match PC'}: order changed`;
    if (c.action === 'pc.order') return `${c.target ?? 'Match PC'}: ${({ league: 'season started', stop: 'stopped', practice: 'practice match', rehearsal: 'rehearsal', next: 'next part', settings: 'settings changed' } as Record<string, string>)[c.after.kind] ?? c.after.kind}`;
    if (c.action === 'site.video') return c.after.id ? 'Live video set' : 'Live video removed';
    if (c.action === 'site.youtube') return c.after.on ? `YouTube lives made ${c.after.hoursBefore} hours before` : 'YouTube lives turned off';
    if (c.action === 'site.announcement') return c.after.text ? `Announcement: ${c.after.text}` : 'Announcement removed';
    const what = { handle: 'handle', displayName: 'display name', status: 'status', isAdmin: 'admin', adminParts: 'can change', isOwner: 'owner', muted: 'muted in chat' } as Record<string, string>, show = (x: unknown) => (Array.isArray(x) ? x.join(', ') : x === null ? 'everything' : typeof x === 'boolean' ? (x ? 'yes' : 'no') : String(x));
    return `${c.target}: ${Object.keys(c.after).map(k => `${what[k]} from ${show(c.before[k])} to ${show(c.after[k])}`).join(', ')}`;
  };
  return (<>
    <form className="row actions" action="/admin/people"><input type="hidden" name="season" value={seasonId} /><input name="q" type="search" aria-label="Find a person" placeholder="Name or handle" defaultValue={query} /><button>Find</button></form>
    {users.length ? <div className="table-wrap fit"><table className="bulk stack early"><thead><tr><th>Name</th><th>Handle</th><th>Role</th><th aria-label="Actions" /></tr></thead><tbody>{users.map(u => <UserLine key={u.id} u={u} me={u.id === me} full={!parts} owner={owner} />)}</tbody></table></div> : <p className="notice">Nobody matches that.</p>}
    {(page > 1 || more) && <p className="row actions">{page > 1 && <Link href={at(page - 1)}>Previous page</Link>}{more && <Link href={at(page + 1)}>Next page</Link>}</p>}
    {changes.length > 0 && <><div className="sec"><h2>Recent changes</h2></div><ul className="feed">{changes.map(c => <li key={c.id}><When at={c.at} /> {say(c)} <span className="muted">by {c.by ?? 'Script'}</span></li>)}</ul></>}
  </>);
}

export function AnnouncementForm({ now }: { now: Partial<Announcement> | null }) {
  const e = useEdit({ text: now?.text ?? '', link: now?.link ?? '', from: now?.from ?? '', until: now?.until ?? '' }), v = e.value;
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => act.saveAnnouncement({ text: v.text, link: v.link || null, from: v.from || null, until: v.until || null })); }}>
      <label>Announcement on every page<input maxLength={300} value={v.text} onChange={x => e.set({ text: x.target.value })} /></label>
      <label>Link (optional)<input maxLength={500} placeholder="/schedule or https://…" value={v.link} onChange={x => e.set({ link: x.target.value })} /></label>
      <LocalTime label="Show from (optional, your time zone)" value={v.from} onChange={from => e.set({ from })} />
      <LocalTime label="Show until (optional, your time zone)" value={v.until} onChange={until => e.set({ until })} />
      <button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save announcement'}</button>
      <Status state={e.state} />
    </form>
  );
}
export type { Option };
