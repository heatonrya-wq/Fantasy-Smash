'use client';
import type { ReactNode } from 'react';
import { LinkTip, unsaved, Why, Word } from './tip';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { etDay, etTime } from '../lib/format';
import { saveHeadliner, addMatch, cancelMatch, relockMatch, replayMatch, saveFighter, saveMatch, saveRules, saveTeam, undoChange, type Result } from '../app/admin/actions';
import type { Editor, EditorFighter, EditorRules, EditorTeam, ScheduledSet, SeasonHoliday, Tools } from '../lib/types';
import { SUMMONS } from '../lib/summons';
import { handicapIssues, lengthNote, newIssues, settingsIssues } from '../../api/src/domain/seasonRules';
import { lengthsFor, matchNote, matchStops, movedStops, nameStops, settingValues, type Clock } from '../lib/season-checks';
import { ThingIcon } from './art';
import { SummonSlots } from './admin-summons';
import { LocalTime } from './local-time';
import { PictureField } from './picture-field';
import { Mark } from './ui';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Holds only what the admin changed, so a refresh updates everything else and a save sends nothing it shouldn't. */
export function useEdit<T extends object>(saved: T) {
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
export const Status = ({ state, done = 'Saved.' }: { state: Result; done?: string }) => <span role="status" className={state.error ? 'bad' : 'muted'}>{state.error ?? (state.ok ? done : '')}</span>;
/** What can't work, then what may surprise. */
export const Checks = ({ stops = [], notes = [] }: { stops?: string[]; notes?: Array<string | null | undefined | false> }) => <div role="status">{stops.map(t => <p key={t}><b>{t}</b></p>)}{notes.map(t => t && <p key={t} className="small muted">{t}</p>)}</div>;
export type Option = { id: string; name: string };
export const Options = ({ list }: { list: Option[] }) => list.map(o => <option key={o.id} value={o.id}>{o.name}</option>);

// Fighters ------------------------------------------------------------------------

function FighterRow({ f, data, hidden }: { f: EditorFighter; hidden: boolean; data: Pick<Editor, 'characters' | 'teams' | 'fighters' | 'limits'> }) {
  const e = useEdit({ level: f.level, characterId: f.characterId, swapWith: '', nickname: f.nickname ?? '', pictureUrl: f.pictureUrl ?? '' });
  const teams = new Map(data.teams.map(t => [t.id, t.name]));
  const [lo, hi] = data.limits.level;
  const others = data.fighters.filter(x => x.teamId !== f.teamId).map(x => ({ id: x.id, name: `${x.name}, ${teams.get(x.teamId)}` })).sort((a, b) => a.name.localeCompare(b.name));
  const [open, setOpen] = useState(false);
  return (
    <li className="fighter" hidden={hidden}>
      <span className="name"><Mark slug={f.slug} game={f.game} /><span><LinkTip kind="fighter" id={f.id}><b>{f.name}</b></LinkTip><span className="small muted"><LinkTip kind="team" id={f.teamId}>{teams.get(f.teamId)}</LinkTip></span></span></span>
      <label className="lvl-pick"><Word k="level" /><select value={e.value.level} onChange={x => e.set({ level: Number(x.target.value) })}>{Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(n => <option key={n}>{n}</option>)}</select></label>
      <button type="button" aria-expanded={open} aria-label={`${open ? 'Close' : 'Edit'} ${f.name}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Edit'}</button>
      {open && (
        <div className="fighter-more">
          <label>Swap teams with<select value={e.value.swapWith} onChange={x => e.set({ swapWith: x.target.value })}><option value="">Nobody</option><Options list={others} /></select></label>
          <label>Character<Why reason={f.played && 'Has already played this season.'}><select disabled={f.played} value={e.value.characterId} onChange={x => e.set({ characterId: x.target.value })}><Options list={data.characters} /></select></Why>{!f.played && <span className="small muted">Trades characters with whoever has it.</span>}</label>
          <label>Nickname<input maxLength={40} placeholder={f.character} value={e.value.nickname} onChange={x => e.set({ nickname: x.target.value })} /></label>
          <PictureField label="Picture" value={e.value.pictureUrl} onChange={pictureUrl => e.set({ pictureUrl })} />
        </div>
      )}
      {(e.changed || e.state.ok || e.state.error) && <span className="fighter-save">{e.changed && <button type="button" className="on" disabled={e.busy} aria-label={`Save ${f.name}`} onClick={() => e.run(() => saveFighter(f.id, e.changes))}>{e.busy ? 'Saving…' : 'Save'}</button>} <Status state={e.state} /></span>}
    </li>
  );
}

/** Every fighter, found by name, character or team. A fighter with unsaved changes stays in place while the list is searched. */
export function FighterList({ fighters, data }: { fighters: EditorFighter[]; data: Parameters<typeof FighterRow>[0]['data'] }) {
  const [q, setQ] = useState(''), teams = new Map(data.teams.map(t => [t.id, t.name])), want = q.trim().toLowerCase();
  const shown = (f: EditorFighter) => !want || [f.name, f.character, teams.get(f.teamId)].some(x => x?.toLowerCase().includes(want));
  const none = !fighters.some(shown);
  return (<>
    <input className="find" type="search" aria-label="Find a fighter" placeholder="Find a fighter or team" value={q} onChange={x => setQ(x.target.value)} />
    <ul className="fighter-list">{fighters.map(f => <FighterRow key={f.id} f={f} data={data} hidden={!shown(f)} />)}</ul>
    {none && <p className="notice">Nobody matches that.</p>}
  </>);
}

// Teams ---------------------------------------------------------------------------

/** The kinds that are on, with what teams can have of each. */
const summonOptions = (summons: Tools['summons']) => (summons?.kinds ?? []).filter(k => k.on).map(k => ({ kind: k.kind, options: k.list.filter(s => !k.leftOut.includes(s.slug)).map(({ id, name }): Option => ({ id, name })) }));

export function TeamForm({ team, data, chemistry, partners, pair }: { team: EditorTeam; data: Pick<Editor, 'divisions' | 'stages' | 'items' | 'teams'> & { tools: Tools }; chemistry: { matches: number; state: string }; partners: Record<string, string | null>; pair: Array<Option & { game?: string }> }) {
  const { id, ...fields } = team;
  const e = useEdit({ ...fields, color: fields.color ?? '#6479a3', logoUrl: fields.logoUrl ?? '', chemistryMatches: chemistry.matches, partners });
  // A stage that was just removed has no partner to save, and a new one starts without one.
  const changes = e.changes.partners ? { ...e.changes, partners: Object.fromEntries(Object.entries(e.changes.partners).filter(([s, f]) => e.value.stageIds.includes(s) && f !== (partners[s] ?? null))) } : e.changes;
  const v = e.value;
  const owner = new Map(data.teams.flatMap(t => t.itemIds.map(i => [i, t] as const)));
  // An API that is still on an older version doesn’t send summonIds. The page must still show.
  const holder = new Map(data.teams.flatMap(t => (t.summonIds ?? []).map(i => [i, t] as const)));
  const summons = summonOptions(data.tools.summons).map(k => ({ ...k, options: k.options.map(s => ({ ...s, name: holder.has(s.id) && holder.get(s.id)!.id !== id ? `${s.name} (${holder.get(s.id)!.name})` : s.name })) }));
  const items = data.items.map(i => ({ id: i.id, name: owner.has(i.id) && owner.get(i.id)!.id !== id ? `${i.name} (${owner.get(i.id)!.name})` : i.name }));
  const spare = { stageIds: data.stages.find(s => !v.stageIds.includes(s.id)), itemIds: data.items.find(i => !owner.has(i.id) && !v.itemIds.includes(i.id)) ?? data.items.find(i => !v.itemIds.includes(i.id)) };
  const others = data.teams.filter(t => t.id !== id);
  const stops = [...(e.changes.name !== undefined || e.changes.shortName !== undefined ? nameStops(data.teams, [...others, v]) : []), ...(e.changes.divisionId ? movedStops(data.tools, Object.fromEntries([...others.map(t => [t.id, t.divisionId]), [id, v.divisionId]])) : [])];
  const slot = (key: 'stageIds' | 'itemIds', i: number, to: string) => e.set({ [key]: v[key].map((x, j) => (j === i ? to : x)) });
  const game = pair[0]?.game;
  const list = (key: 'stageIds' | 'itemIds', what: string, options: Option[], least: number) => (<>
    {v[key].map((s, i) => <div key={i} className="slot">{key === 'itemIds' && <ThingIcon kind="item" name={options.find(o => o.id === s)?.name ?? ''} game={game} />}<select aria-label={`${what} ${i + 1}`} value={s} onChange={x => slot(key, i, x.target.value)}><Options list={options.filter(o => o.id === s || !v[key].includes(o.id))} /></select>
      {v[key].length > least && <button type="button" aria-label={`Remove ${options.find(o => o.id === s)?.name}`} onClick={() => e.set({ [key]: v[key].filter((_, j) => j !== i) })}>Remove</button>}</div>)}
    {spare[key] && <button type="button" onClick={() => e.set({ [key]: [...v[key], spare[key]!.id] })}>Add {what === 'Item' ? 'an item' : 'a stage'}</button>}
  </>);
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => saveTeam(id, changes)); }}>
      <label>Name<input value={v.name} required maxLength={40} onChange={x => e.set({ name: x.target.value })} /></label>
      <label>Short name<input value={v.shortName} required maxLength={4} onChange={x => e.set({ shortName: x.target.value })} /></label>
      <label>Color<input type="color" value={v.color} onChange={x => e.set({ color: x.target.value })} /></label>
      <PictureField label="Logo" value={v.logoUrl} onChange={logoUrl => e.set({ logoUrl })} />
      <label>Division<select value={v.divisionId} onChange={x => e.set({ divisionId: x.target.value })}>{data.divisions.map(d => <option key={d.id} value={d.id}>{d.conference} · {d.name}</option>)}</select></label>
      <fieldset><legend><Word k="homeStages" /> ({v.stageIds.length})</legend>{list('stageIds', 'Home stage', data.stages, 1)}</fieldset>
      <fieldset><legend>Whose home each stage is</legend>{v.stageIds.map(s => <label key={s}>{data.stages.find(x => x.id === s)?.name}<select value={v.partners[s] ?? ''} onChange={x => e.set({ partners: { ...v.partners, [s]: x.target.value || null } })}><option value="">Both</option><Options list={pair} /></select></label>)}</fieldset>
      <label><Word k="chemistry">Matches together</Word><input type="number" required min={0} max={100} value={Number.isNaN(v.chemistryMatches) ? '' : v.chemistryMatches} onChange={x => e.set({ chemistryMatches: x.target.valueAsNumber })} /><span className="small muted">Now: {chemistry.state}</span></label>
      <fieldset><legend><Word k="teamItems">Items</Word> ({v.itemIds.length})</legend>{list('itemIds', 'Item', items, 0)}</fieldset>
      {summons.map(({ kind, options }) => {
        const own = v.summonIds.filter(x => options.some(o => o.id === x));
        return <fieldset key={kind}><legend>{SUMMONS[kind].many} ({own.length})</legend><SummonSlots kind={kind} game={game} who={team.name} value={own} options={options} onChange={next => e.set({ summonIds: [...v.summonIds.filter(x => !own.includes(x)), ...next] })} /></fieldset>;
      })}
      <Checks stops={stops} />
      <Why reason={unsaved(e) || stops[0]}><button disabled={e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save team'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

// Game rules ------------------------------------------------------------------------

const FREQUENCY: Record<string, string> = { off: 'Off', very_low: 'Very low', low: 'Low', medium: 'Medium', high: 'High', very_high: 'Very high' };

export function RulesForm({ data, tools }: { data: Editor; tools: Tools }) {
  const { rules, limits, season: { id: seasonId } } = data, e = useEdit(rules), v = e.value, set = settingValues(tools), fair = lengthsFor({ data, tools });
  // The playoffs can have a handicap of their own on top of these.
  const handicaps = (r: EditorRules) => [...handicapIssues(r.baseHandicap, r.homeHandicap), ...settingsIssues(set, Infinity, r)];
  const stops = newIssues(handicaps(rules), handicaps(v)).map(i => i.text);
  if (e.changes.chemistry && v.chemistry.halfAtSets > v.chemistry.fullAtSets) stops.push(`Half chemistry comes at ${v.chemistry.halfAtSets} matches and full at ${v.chemistry.fullAtSets}`);
  const long = (e.changes.bestOfRegular !== undefined || e.changes.timerMinutes !== undefined) && lengthNote(tools.calendar.slotTimesEt, { bestOf: v.bestOfRegular, timerMinutes: v.timerMinutes, breakSeconds: set['show.break'], betweenSeconds: set['show.postgame'] + set['show.between'] });
  // An emptied box is not a number yet, so it is sent as one the API refuses.
  const num = (label: ReactNode, value: number, [min, max]: [number, number], set: (n: number) => void, note?: string, step = 1) => (
    <label>{label}<input type="number" required min={min} max={max} step={step} value={Number.isNaN(value) ? '' : value} onChange={x => set(x.target.valueAsNumber)} />{note && <span className="small muted">{note}</span>}</label>
  );
  const best = (label: ReactNode, value: number, from: number[], set: (n: number) => void) => <label>{label}<select value={value} onChange={x => set(Number(x.target.value))}>{limits.bestOf.filter(n => from.includes(n) || n === value).map(n => <option key={n} value={n}>{n === 1 ? 'One game' : `Best of ${n}`}</option>)}</select></label>;
  const chem = (change: Partial<EditorRules['chemistry']>) => e.set({ chemistry: { ...v.chemistry, ...change } });
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => saveRules(seasonId, e.changes)); }}>
      {num(<Word k="stock">Stocks</Word>, v.stocks, limits.stocks, stocks => e.set({ stocks }))}
      {num('Timer (minutes)', v.timerMinutes, limits.timerMinutes, timerMinutes => e.set({ timerMinutes }))}
      <label className="check"><input type="checkbox" checked={v.teamAttack} onChange={x => e.set({ teamAttack: x.target.checked })} /> Partners can hit each other <Word k="tk">(team kills)</Word></label>
      <label><Word k="itemFrequency" /><select value={v.itemFrequencyDefault} onChange={x => e.set({ itemFrequencyDefault: x.target.value })}>{limits.itemFrequency.map(f => <option key={f} value={f}>{FREQUENCY[f]}</option>)}</select></label>
      {best(<Word k="bestOf">Regular season matches</Word>, v.bestOfRegular, [...fair, rules.bestOfRegular], bestOfRegular => e.set({ bestOfRegular }))}
      {best(<Word k="bestOf">Playoff matches</Word>, v.bestOfPlayoff, limits.bestOf, bestOfPlayoff => e.set({ bestOfPlayoff }))}
      {num(<><Word k="handicap" /> (5 is even)</>, v.baseHandicap, limits.baseHandicap, baseHandicap => e.set({ baseHandicap }), undefined, 0.0625)}
      {num(<Word k="homeBoost">Extra handicap at home</Word>, v.homeHandicap, limits.homeHandicap, homeHandicap => e.set({ homeHandicap }), 'At 1, the home team won about 81% of test games. At 0.1875, about 57%.', 0.0625)}
      {num(<Word k="chemistry">Matches together for half chemistry</Word>, v.chemistry.halfAtSets, limits.chemistrySets, halfAtSets => chem({ halfAtSets }))}
      {num(<Word k="chemistry">Matches together for full chemistry</Word>, v.chemistry.fullAtSets, limits.chemistrySets, fullAtSets => chem({ fullAtSets }))}
      {num(<Word k="chemistry">Matches a new pair plays a level lower</Word>, v.chemistry.penaltySets, limits.chemistrySets, penaltySets => chem({ penaltySets }))}
      <Checks stops={stops} notes={[long]} />
      <Why reason={unsaved(e) || stops[0]}><button disabled={e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save rules'}</button></Why>
      <Status state={e.state} />
    </form>
  );
}

// Schedule -------------------------------------------------------------------------

const TeamSelect = ({ label, value, teams, set }: { label: string; value: string; teams: Option[]; set: (id: string) => void }) => (
  <label>{label}<select required value={value} onChange={x => set(x.target.value)}>{!value && <option value="">Choose a team</option>}<Options list={teams} /></select></label>
);

/** The week's special. Without `holidays` the API is still the older one, which can't give a match its own time. */
export function HeadlinerEditor({ season, week, sets, holidays, votes = true }: { votes?: boolean; season: string; week: number; sets: ScheduledSet[]; holidays?: Array<SeasonHoliday & { href: string }> }) {
  const chosen = sets.find(s => s.headliner);
  const saved = chosen?.headliner;
  const e = useEdit({ setId: saved?.automatic ? null : chosen?.id ?? null, title: saved?.title ?? '', holiday: saved?.holiday ?? false, primetimeAt: saved?.primetime ? chosen!.scheduled_at : '' });
  const eligible = sets.filter(s => s.kind !== 'exhibition' && !['void','postponed'].includes(s.status));
  const waiting = (s: ScheduledSet) => ['scheduled', 'voting', 'locked'].includes(s.status), day = (h: SeasonHoliday) => etDay(`${h.date}T17:00:00Z`);
  const here = holidays?.filter(h => h.week === week) ?? [], later = holidays?.filter(h => h.week !== week) ?? [];
  // The chosen match, or else one already on the holiday, or else the last one still to come.
  const use = (h: SeasonHoliday) => {
    const pick = eligible.find(s => s.id === e.value.setId && waiting(s)) ?? eligible.findLast(s => waiting(s) && etDay(s.scheduled_at) === day(h)) ?? eligible.findLast(waiting);
    e.set({ setId: pick?.id ?? e.value.setId, title: `${h.name} Special`, holiday: true, ...(pick && h.at ? { primetimeAt: h.at } : {}) });
  };
  const ahead = later.length > 0 && <p className="small muted">Holidays ahead: {later.map((h, i) => <span key={h.name + h.date}>{i > 0 && ' · '}<Link href={h.href}>{h.name}</Link>, {day(h)}</span>)}</p>;
  if (!eligible.length) return ahead || null;
  return <section className="card">
    <h2>Weekly headliner and specials</h2>
    {chosen && <p>{saved?.primetime && 'In primetime · '}{chosen.away_name} at {chosen.home_name}</p>}
    <form className="profile" onSubmit={x => { x.preventDefault(); e.run(() => saveHeadliner(season, week, { ...e.value, primetimeAt: holidays ? e.value.primetimeAt || null : undefined })); }}>
      {here.map(h => <button key={h.name + h.date} type="button" disabled={e.busy} onClick={() => use(h)}>Fill in a {h.name} special ({day(h)})</button>)}
      <label>Match<select value={e.value.setId ?? ''} onChange={x => e.set({ setId: x.target.value || null, ...(x.target.value ? {} : { primetimeAt: '' }) })}>
        <option value="">Automatic · last match of the week</option>
        {eligible.map(s => <option key={s.id} value={s.id}>{etDay(s.scheduled_at)} {etTime(s.scheduled_at)} · {s.away_name} at {s.home_name}</option>)}
      </select></label>
      <label>Event title (optional)<input value={e.value.title} maxLength={80} placeholder="Winter Classic" onChange={x => e.set({title:x.target.value})} /></label>
      <label className="check"><input type="checkbox" checked={e.value.holiday} onChange={x => e.set({holiday:x.target.checked})} /> Holiday special</label>
      {holidays && e.value.setId && <LocalTime label="Primetime start (your time zone, optional)" value={e.value.primetimeAt} onChange={primetimeAt => e.set({ primetimeAt })}>
        {votes && <span className="small muted">Votes on this match open again.</span>}</LocalTime>}
      <div className="row actions"><Why reason={unsaved(e)}><button disabled={e.busy || !e.changed}>{e.busy ? 'Saving…' : 'Save headliner'}</button></Why><Status state={e.state} /></div>
    </form>
    {ahead}
  </section>;
}

export function MatchEditor({ s, teams, final, clock, sets }: { s: ScheduledSet; teams: Option[]; final: boolean; clock: Clock; sets: ScheduledSet[] }) {
  const e = useEdit({ scheduledAt: s.scheduled_at, homeTeamId: s.home_team_id, awayTeamId: s.away_team_id });
  const [again, setAgain] = useState('');
  const v = e.value, title = `${s.away_name} at ${s.home_name}`;
  const ask = (question: string, act: () => Promise<Result>) => { if (confirm(question)) e.run(act); };
  if (final || s.status === 'void') return <p className="small muted">{s.status === 'void' ? 'Cancelled.' : 'This week is final.'} <Status state={e.state} /></p>;
  if (s.status === 'live' || s.status === 'complete') {
    const m = { id: s.id, at: again }, stops = again ? matchStops(clock, { ...m, home: s.home_team_id, away: s.away_team_id, stay: { week: s.week, code: 'same_week_only' } }, sets) : [];
    return (
      <div className="profile">
        <LocalTime label="Play it again at (your time zone)" value={again} onChange={setAgain} />
        <Checks stops={stops} notes={[matchNote(m, sets)]} />
        <div className="row actions">
          <Why reason={!e.busy && (!again ? 'Choose when to play it again first.' : stops[0])}><button type="button" disabled={e.busy || !again || stops.length > 0} onClick={() => ask(`Replay ${title}? The first result stops counting.`, () => replayMatch(s.id, again))}>Replay match</button></Why>
          {s.kind !== 'playoff' && <button type="button" disabled={e.busy} onClick={() => ask(`Cancel ${title}? Its result stops counting.`, () => cancelMatch(s.id))}>Cancel match</button>}
        </div>
        <Status state={e.state} />
      </div>
    );
  }
  const m = { id: s.id, at: v.scheduledAt }, stops = e.changed ? matchStops(clock, { ...m, home: v.homeTeamId, away: v.awayTeamId, ...(s.kind === 'playoff' ? { stay: { week: s.week, code: 'playoff_week_fixed' as const } } : {}) }, sets) : [];
  return (
    <form className="profile" onSubmit={x => { x.preventDefault(); e.run(() => saveMatch(s.id, e.changes)); }}>
      <LocalTime label="Starts (your time zone)" value={v.scheduledAt} onChange={scheduledAt => e.set({ scheduledAt })} />
      <TeamSelect label="Away" value={v.awayTeamId} teams={teams} set={awayTeamId => e.set({ awayTeamId })} />
      <TeamSelect label="Home" value={v.homeTeamId} teams={teams} set={homeTeamId => e.set({ homeTeamId })} />
      <Checks stops={stops} notes={[e.changed && matchNote(m, sets)]} />
      <div className="row actions">
        <Why reason={unsaved(e) || stops[0]}><button disabled={e.busy || !e.changed || !v.scheduledAt || stops.length > 0}>{e.busy ? 'Saving…' : 'Save match'}</button></Why>
        {s.status === 'locked' && <button type="button" disabled={e.busy} onClick={() => e.run(() => relockMatch(s.id))}>Use the latest settings</button>}
        {s.kind !== 'playoff' && <button type="button" disabled={e.busy} onClick={() => ask(`Cancel ${title}?`, () => cancelMatch(s.id))}>Cancel match</button>}
      </div>
      <Status state={e.state} />
    </form>
  );
}

const OWN = (s: ScheduledSet) => ({
  stocks: s.overrides.stocks ?? null, timerMinutes: s.overrides.timerMinutes ?? null, teamAttack: s.overrides.teamAttack ?? null, itemFrequencyDefault: s.overrides.itemFrequencyDefault ?? null,
  bestOf: s.overrides.bestOf ?? null, itemIds: s.overrides.itemIds ?? null, summons: s.overrides.summons ?? null, stages: s.overrides.stages ?? {},
  baseHandicap: s.overrides.baseHandicap ?? null, homeHandicap: s.overrides.homeHandicap ?? null, chemistry: s.overrides.chemistry ?? null, fighters: s.overrides.fighters ?? {},
});

/** Rules for one match. Anything left alone follows the game rules. */
export function MatchRulesForm({ s, data, lengths, items, handicaps }: { s: ScheduledSet; data: Pick<Editor, 'stages' | 'items' | 'limits' | 'teams' | 'fighters'> & Pick<Tools, 'summons'>; /** The lengths that give everyone a turn. */ lengths: number[]; /** How often items appear unless this match says otherwise. */ items: string; /** What this match's handicaps are otherwise. */ handicaps: { base: number; home: number } }) {
  const e = useEdit(OWN(s)), v = e.value, games = v.bestOf ?? s.best_of, long = data.limits.bestOf.filter(n => s.kind !== 'regular' || lengths.includes(n) || n === s.overrides.bestOf);
  const boost = (m: { baseHandicap: number | null; homeHandicap: number | null }) => handicapIssues(m.baseHandicap ?? handicaps.base, m.homeHandicap ?? handicaps.home), stops = newIssues(boost(OWN(s)), boost(v)).map(i => i.text);
  const num = (label: ReactNode, key: 'stocks' | 'timerMinutes' | 'baseHandicap' | 'homeHandicap') => <label>{label}<input type="number" step={key.endsWith('Handicap') ? 0.0625 : 1} min={data.limits[key][0]} max={data.limits[key][1]} placeholder="Same as the rules" value={v[key] ?? ''} onChange={x => e.set({ [key]: x.target.value === '' ? null : x.target.valueAsNumber })} /></label>;
  const pick = (label: string, value: string, options: Array<[string, string]>, set: (v: string | null) => void) => <label>{label}<select value={value} onChange={x => set(x.target.value || null)}><option value="">Same as the rules</option>{options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select></label>;
  const own = (id: string) => v.fighters[id] ?? {};
  const mine = (id: string, key: 'level' | 'handicap', x: string) => e.set({ fighters: { ...v.fighters, [id]: { ...own(id), [key]: x === '' ? undefined : Number(x) } } });
  const save = () => {
    const stages = Object.fromEntries(Object.entries(v.stages).filter(([n, id]) => id && Number(n) <= games)), rest = Object.fromEntries(Object.entries({ ...v, stages: undefined, chemistry: v.chemistry === false ? false : null, fighters: Object.fromEntries(data.fighters.flatMap(f => (own(f.id).level || own(f.id).handicap ? [[f.id, own(f.id)]] : []))) }).filter(([, x]) => x !== null && x !== undefined));
    return saveMatch(s.id, { overrides: { ...rest, ...(Object.keys(stages).length ? { stages } : {}) } });
  };
  return (
    <details>
      <summary>Rules for this match{Object.keys(s.overrides).length > 0 && ' (changed)'}</summary>
      <form className="profile" onSubmit={x => { x.preventDefault(); e.run(save); }}>
        {num('Stocks', 'stocks')}{num('Timer (minutes)', 'timerMinutes')}
        {pick('Partners can hit each other', v.teamAttack === null ? '' : String(v.teamAttack), [['true', 'Yes'], ['false', 'No']], x => e.set({ teamAttack: x === null ? null : x === 'true' }))}
        {pick('Items appear', v.itemFrequencyDefault ?? '', data.limits.itemFrequency.map(f => [f, FREQUENCY[f]!]), itemFrequencyDefault => e.set({ itemFrequencyDefault }))}
        {pick('Length', v.bestOf === null ? '' : String(v.bestOf), long.map(n => [String(n), n === 1 ? 'One game' : `Best of ${n}`]), x => e.set({ bestOf: x === null ? null : Number(x) }))}
        {num(<Word k="handicap">Handicap</Word>, 'baseHandicap')}{num(<Word k="homeBoost">Extra handicap at home</Word>, 'homeHandicap')}
        {data.fighters.length > 2 && <label className="check"><input type="checkbox" checked={v.chemistry === false} onChange={x => e.set({ chemistry: x.target.checked ? false : null })} /> Leave chemistry out</label>}
        <fieldset><legend>Fighters</legend>{data.fighters.map(f => <div key={f.id} className="own-rules"><b>{f.name}</b>
          <label>Level<input type="number" min={data.limits.level[0]} max={data.limits.level[1]} placeholder={String(f.level)} value={own(f.id).level ?? ''} onChange={x => mine(f.id, 'level', x.target.value)} /></label>
          <label>Handicap<input type="number" min={data.limits.baseHandicap[0]} max={data.limits.baseHandicap[1]} step={0.0625} placeholder="Usual" value={own(f.id).handicap ?? ''} onChange={x => mine(f.id, 'handicap', x.target.value)} /></label></div>)}</fieldset>
        <fieldset><legend>Stage for each game</legend>{Array.from({ length: games }, (_, i) => String(i + 1)).map(n => <label key={n}>Game {n}<select value={v.stages[n] ?? ''} onChange={x => e.set({ stages: { ...v.stages, [n]: x.target.value } })}><option value="">From the home stages</option><Options list={data.stages} /></select></label>)}</fieldset>
        <label className="check"><input type="checkbox" checked={v.itemIds !== null} onChange={x => e.set({ itemIds: x.target.checked ? [] : null })} /> Choose the items</label>
        {v.itemIds && <fieldset><legend>Items ({v.itemIds.length})</legend>{data.items.map(i => <label key={i.id} className="check"><input type="checkbox" checked={v.itemIds!.includes(i.id)} onChange={x => e.set({ itemIds: x.target.checked ? [...v.itemIds!, i.id].sort() : v.itemIds!.filter(y => y !== i.id) })} /> <ThingIcon kind="item" name={i.name} game={data.fighters[0]?.game} /> {i.name}</label>)}</fieldset>}
        <Checks stops={stops} notes={[e.changed && !!v.itemIds?.length && (v.itemFrequencyDefault ?? items) === 'off' && 'Items are off, so these won’t appear']} />
        {summonOptions(data.summons).map(({ kind, options }) => {
          const { many } = SUMMONS[kind], own = v.summons?.[kind];
          const put = (to?: { home: string[]; away: string[] }) => { const { [kind]: _, ...others } = v.summons ?? {}, next = to ? { ...others, [kind]: to } : others; e.set({ summons: Object.keys(next).length ? next : null }); };
          const has = (team: string) => (data.teams.find(t => t.id === team)?.summonIds ?? []).filter(x => options.some(o => o.id === x));
          return (<div key={kind}>
            <label className="check"><input type="checkbox" checked={!!own} onChange={x => put(x.target.checked ? { home: has(s.home_team_id), away: has(s.away_team_id) } : undefined)} /> Choose the {many}</label>
            {own && ([['away', s.away_name], ['home', s.home_name]] as const).map(([side, team]) => <fieldset key={side}><legend>{many} of {team}</legend>
              <SummonSlots kind={kind} game={data.fighters[0]?.game} who={team} value={own[side]} options={options} onChange={next => put({ ...own, [side]: next })} /></fieldset>)}
          </div>);
        })}
        <Why reason={unsaved(e) || stops[0]}><button disabled={e.busy || !e.changed || stops.length > 0}>{e.busy ? 'Saving…' : 'Save rules'}</button></Why>
        <Status state={e.state} />
      </form>
    </details>
  );
}

export function AddMatch({ seasonId, teams, clock, sets }: { seasonId: string; teams: Option[]; clock: Clock; sets: ScheduledSet[] }) {
  const e = useEdit({ scheduledAt: '', homeTeamId: '', awayTeamId: '' }), v = e.value, m = { at: v.scheduledAt }, stops = matchStops(clock, { ...m, home: v.homeTeamId, away: v.awayTeamId }, sets);
  return (
    <details>
      <summary>Add a match</summary>
      <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(() => addMatch(seasonId, v)); }}>
        <LocalTime label="Starts (your time zone)" value={v.scheduledAt} onChange={scheduledAt => e.set({ scheduledAt })} />
        <TeamSelect label="Away" value={v.awayTeamId} teams={teams} set={awayTeamId => e.set({ awayTeamId })} />
        <TeamSelect label="Home" value={v.homeTeamId} teams={teams} set={homeTeamId => e.set({ homeTeamId })} />
        <Checks stops={stops} notes={[matchNote(m, sets)]} />
        <Why reason={!e.busy && (!v.scheduledAt ? 'Choose when it starts first.' : stops[0])}><button disabled={e.busy || !v.scheduledAt || stops.length > 0}>{e.busy ? 'Adding…' : 'Add match'}</button></Why>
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
