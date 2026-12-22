'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import * as act from '../app/admin/actions';
import { etDay, etTime } from '../lib/format';
import type { RunView } from '../lib/types';
import { Status, useEdit } from './admin-forms';
import { long, number, Report } from './run-report';
import './run-panel.css';

// An automatic test season with hundreds of leagues: starting one, watching it, and its report.

const SIZES = [[10, 'Small', '10 leagues'], [50, 'Medium', '50 leagues'], [500, 'Large', '500 leagues']] as const;
const MOMENTS = [['opening', 'Opening match'], ['midseason', 'One midseason match'], ['final', 'The final']] as const;
const STATES: Record<RunView['status'], string> = { ready: 'Ready to start', running: 'Running', waiting: 'Waiting for the match PC', paused: 'Paused', stopped: 'Stopped', failed: 'Failed', complete: 'Finished', cut_off: 'Cut off' };

export function NewRun({ seasons, from, canRun }: { seasons: Array<{ id: string; name: string }>; from: string; canRun: boolean }) {
  const e = useEdit({ fromSeason: from, leagues: 10, weeks: 6, rush: false, moments: [] as string[] }), v = e.value, router = useRouter();
  if (!canRun) return <p className="notice">Automatic seasons run on the match PC, so they never slow this site down. Here you can use a guided run-through with up to 6 leagues.</p>;
  return (
    <form className="card profile" onSubmit={x => { x.preventDefault(); e.run(async () => { const r = await act.createRun(v); if (r.id) router.push(`/admin/test?season=${r.id}`); return r; }); }}>
      <label>Copy the teams and rules of<select value={v.fromSeason} onChange={x => e.set({ fromSeason: x.target.value })}>{seasons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <fieldset><legend>Size</legend>{SIZES.map(([n, name, about]) => <label key={n} className="check"><input type="radio" name="size" checked={v.leagues === n} onChange={() => e.set({ leagues: n })} /> {name}: {about}</label>)}</fieldset>
      <fieldset><legend>Matches to play for real</legend>
        {MOMENTS.map(([id, name]) => <label key={id} className="check"><input type="checkbox" checked={v.moments.includes(id)} onChange={x => e.set({ moments: x.target.checked ? [...v.moments, id] : v.moments.filter(m => m !== id) })} /> {name}</label>)}
        <span className="small muted">All other matches get made-up results. The run waits at each real match until the match PC has played it. You can choose more matches later.</span></fieldset>
      <fieldset><legend>Speed</legend>
        <label className="check"><input type="radio" name="speed" checked={!v.rush} onChange={() => e.set({ rush: false })} /> Fast: as quickly as this PC can</label>
        <label className="check"><input type="radio" name="speed" checked={v.rush} onChange={() => e.set({ rush: true })} /> Rush: draft night, the opening match and the final at real speed, with everyone there at once</label></fieldset>
      <label>Regular season weeks<input type="number" required min={1} max={30} value={Number.isNaN(v.weeks) ? '' : v.weeks} onChange={x => e.set({ weeks: x.target.valueAsNumber })} /></label>
      <button className="on" disabled={e.busy}>{e.busy ? 'Starting…' : 'Start the season'}</button>
      <Status state={e.state} done="Started." />
    </form>
  );
}

export function RunPanel({ seasonId, initial, viewing }: { seasonId: string; initial: RunView; viewing: boolean }) {
  const [view, setView] = useState(initial), [state, setState] = useState<act.Result>({}), [busy, start] = useTransition(), [week, setWeek] = useState(0), asking = useRef(false);
  const on = ['running', 'waiting', 'paused'].includes(view.status), c = view.counts, all = c.played + c.left;
  const go = (work: () => Promise<act.RunResult>) => start(async () => { const r = await work().catch((): act.RunResult => ({ error: 'The league server didn’t answer. Try again.' })); setState(r.error ? { error: r.error } : {}); if (r.view) setView(r.view); });

  useEffect(() => {
    if (!on) return;
    const look = setInterval(async () => {
      if (asking.current || document.visibilityState !== 'visible') return;
      asking.current = true;
      try { const r = await act.run(seasonId, 'look'); if (r.view) setView(r.view); } catch { /* the next look tries again */ } finally { asking.current = false; }
    }, 3000);
    return () => clearInterval(look);
  }, [on, seasonId]);

  const weeks = [...new Set(view.matches.map(m => m.week))], shown = weeks.includes(week) ? week : weeks[0], waiting = view.matches.find(m => m.id === view.waitingFor);
  return (<div className="run">
    <div className="card">
      <p><b className={`run-state ${view.status}`}>{STATES[view.status]}</b> {on && view.progress.doing}</p>
      <progress max={all || 1} value={c.played} aria-label="Matches played" />
      <dl className="run-facts">
        <div><dt>Matches played</dt><dd>{c.played} of {all}</dd></div><div><dt>Leagues drafted</dt><dd>{number(c.drafted)} of {number(view.plan.leagues)}</dd></div>
        <div><dt>Requests</dt><dd>{number(view.progress.requests)}</dd></div><div><dt>Errors</dt><dd className={view.progress.failed ? 'bad' : ''}>{number(view.progress.failed)}</dd></div>
        <div><dt>Season date</dt><dd>{etDay(view.now)}, {etTime(view.now)}</dd></div><div><dt>Running for</dt><dd>{long(view.progress.seconds)}</dd></div>
      </dl>
      {view.status === 'waiting' && waiting && <p className="notice"><b>{waiting.away} at {waiting.home}</b> is next to be played for real. {view.pcReady ? 'The match PC has it.' : 'In the Fantasy Smash app on the match PC, open Rehearsal, find this season and press Start. Turn on “Games only” to skip countdowns and breaks.'} {!view.pcReady && <button type="button" disabled={busy} onClick={() => go(() => act.playForReal(seasonId, waiting.id, false))}>Make up the result instead</button>}</p>}
      {view.status === 'cut_off' && <p className="notice">The run stopped answering, maybe because the PC restarted. Nothing is lost. Continue it from where it was.</p>}
      <div className="row actions">
        {on && view.status !== 'paused' && <button type="button" disabled={busy || !!view.stopping} onClick={() => go(() => act.run(seasonId, 'pause'))}>{view.stopping === 'pause' ? 'Pausing…' : 'Pause'}</button>}
        {!on && view.status !== 'complete' && view.canRun && <button type="button" className="on" disabled={busy} onClick={() => go(() => act.run(seasonId, 'start'))}>{view.status === 'ready' ? 'Start' : 'Continue'}</button>}
        {view.status === 'paused' && <button type="button" className="on" disabled={busy} onClick={() => go(() => act.run(seasonId, 'start'))}>Continue</button>}
        {on && <button type="button" disabled={busy || view.stopping === 'stop'} onClick={() => go(() => act.run(seasonId, 'stop'))}>{view.stopping === 'stop' ? 'Stopping…' : 'Stop and show the report'}</button>}
        <button type="button" disabled={busy} onClick={() => go(async () => act.viewSeason(viewing ? null : seasonId))}>{viewing ? 'Show the real season on the site' : 'Show this season on the site'}</button>
      </div>
      <Status state={state} />
    </div>
    {view.report && <Report r={view.report} />}
    {view.matches.length > 0 && <><div className="sec"><h2>Play for real</h2></div>
      <p>Tick any match the match PC should play in the real game. {view.matches.filter(m => m.real).length} chosen.</p>
      <label>Week <select value={shown} onChange={x => setWeek(Number(x.target.value))}>{weeks.map(w => <option key={w}>{w}</option>)}</select></label>
      <ul className="run-matches">{view.matches.filter(m => m.week === shown).map(m => <li key={m.id}><label><input type="checkbox" checked={m.real} disabled={busy} onChange={x => { const real = x.target.checked; go(() => act.playForReal(seasonId, m.id, real)); }} /> <span>{m.away} at {m.home} <span className="small muted">{etDay(m.scheduled_at)}, {etTime(m.scheduled_at)}</span></span></label></li>)}</ul></>}
  </div>);
}
