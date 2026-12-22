'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import * as act from '../app/admin/actions';
import { etDay, etTime } from '../lib/format';
import type { GuideLeague, GuideMatch, GuideQuestion, GuideView, GuideVote } from '../lib/types';
import './guide-panel.css';

// A guided test season: what is happening, playing it at any speed, and changing what happens next.

const PACES = [['8', 'Skip the quiet parts, slowly'], ['4', 'Skip the quiet parts'], ['1', 'Skip the quiet parts, fast'], ['x60', 'One minute every second'], ['x1', 'Real time']] as const;
const STOPS = { pick: 'It’s my turn to pick', vote: 'I can vote', trade: 'There’s a trade for me to answer or veto', match: 'A match ends', week: 'A week ends' } as const;
type Stop = keyof typeof STOPS;
const PHASES: Record<string, string> = { setup: 'Before the season', drafting: 'Draft time', regular: 'Regular season', playoffs: 'CPU playoffs', complete: 'The season is over' };
const When = ({ at }: { at: string }) => <time dateTime={at}>{etDay(at)}, {etTime(at)}</time>;
const shares = (n: number) => `${n} share${n === 1 ? '' : 's'}`;

/** Why playing should stop after a step, if it should. */
function stopsAt(stops: Record<Stop, boolean>, was: GuideView, now: GuideView) {
  const last = was.log.at(-1)?.id ?? 0, fresh = now.log.filter(e => e.id > last);
  if (stops.pick && now.you.pick) return `It’s your pick in ${now.you.pick.name}.`;
  if (stops.vote && now.you.votes > was.you.votes) return 'You can vote now.';
  if (stops.trade && (now.you.offers > was.you.offers || now.you.vetoes > was.you.vetoes)) return 'There’s a trade for you to look at.';
  if (stops.match && fresh.some(e => e.kind === 'match')) return 'A match ended.';
  if (stops.week && fresh.some(e => e.kind === 'week')) return 'The week ended.';
  return null;
}

export function GuidePanel({ seasonId, initial, viewing }: { seasonId: string; initial: GuideView; viewing: boolean }) {
  const router = useRouter();
  const [view, setView] = useState(initial), [playing, setPlaying] = useState(false), [one, setOne] = useState(false), [long, setLong] = useState(false), [note, setNote] = useState(''), [bad, setBad] = useState('');
  const [pace, setPace] = useState('4'), [stops, setStops] = useState<Record<Stop, boolean>>({ pick: true, vote: true, trade: true, match: false, week: false });
  const [fresh, setFresh] = useState(initial.log.at(-1)?.id ?? 0); // the last entry before the latest step
  const busy = one || long; // a long skip is many requests, and counts as one
  const now = useRef(view), working = useRef(false);
  now.current = view;

  /** Runs one change or step at a time, and shows what the season looks like afterwards. */
  async function run(what: () => Promise<act.GuideResult>) {
    if (working.current) return null;
    working.current = true; setOne(true); setBad('');
    const was = now.current, r = await what().catch((): act.GuideResult => ({ error: 'The league server didn’t answer. Try again.' }));
    working.current = false; setOne(false);
    if (r.view) { setView(r.view); now.current = r.view; if (r.view.log.at(-1)?.id !== was.log.at(-1)?.id) setFresh(was.log.at(-1)?.id ?? 0); }
    if (r.error) { setBad(r.error); setPlaying(false); return null; }
    return { was, r };
  }
  const go = async (to: act.JumpTo, seconds?: number) => {
    setNote('');
    setLong(true);
    for (;;) {
      const x = await run(() => act.guideStep(seasonId, to, seconds));
      if (!x || x.r.done !== false) { setLong(false); return x; }
    }
  };
  const steer = (change: object) => void run(() => act.steer(seasonId, change));

  // What you do elsewhere on the site shows up when you come back here.
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible' && !working.current) void run(() => act.guideLook(seasonId)); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonId]);

  // Playing: one step after another, with a pause to read between them, or with the clock running.
  useEffect(() => {
    if (!playing || view.phase === 'complete' || !view.next) { if (playing) setPlaying(false); return; }
    const speed = pace.startsWith('x') ? +pace.slice(1) : 0, left = speed ? (+new Date(view.next.at) - +new Date(view.now)) / 1000 / speed : +pace;
    const t = setTimeout(async () => {
      const tick = speed > 0 && left > 5.5, x = await go(tick ? 'wait' : 'next', tick ? 5 * speed : undefined);
      const why = x && stopsAt(stops, x.was, now.current);
      if (why) { setPlaying(false); setNote(why); }
    }, Math.max(0, speed ? Math.min(left, 5) : left) * 1000);
    return () => clearTimeout(t);
    // Each step makes a new view, which starts the next wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, view, pace, stops]);

  const over = view.phase === 'complete', latest = view.log.filter(e => e.id > fresh), shown = latest.length ? latest.slice(-6) : view.log.slice(-1);
  const round = view.week > view.regularWeeks ? `playoff round ${view.week - view.regularWeeks}` : `week ${view.week} of ${view.regularWeeks}`;
  const todo = [
    view.you.pick && { href: `/leagues/${view.you.pick.id}`, text: `Pick a fighter in ${view.you.pick.name}` },
    view.you.votes > 0 && { href: '/votes', text: `Vote on ${view.you.votes} question${view.you.votes === 1 ? '' : 's'}` },
    view.you.offers > 0 && { href: `/leagues/${view.trades.find(t => t.status === 'proposed' && t.toYou)?.leagueId ?? ''}/roster`, text: 'Answer a trade offer' },
    view.you.vetoes > 0 && { href: `/leagues/${view.trades.find(t => t.canVeto)?.leagueId ?? ''}/roster`, text: 'Veto a trade, or let it go' },
  ].filter(x => !!x);
  const today = view.votes.filter(v => v.cadence === 'game_day'), weekly = view.votes.filter(v => v.cadence === 'weekly');

  return (
    <div className="guide-run">
      <section className="guide-now card" aria-labelledby="guide-now">
        <p className="small">{PHASES[view.phase]}{['regular', 'playoffs'].includes(view.phase) && `, ${round}`}. <When at={view.now} />. {view.played} match{view.played === 1 ? '' : 'es'} played, {view.left} to go.</p>
        <h2 id="guide-now">What’s happening now</h2>
        <div aria-live="polite">
          {!shown.length && <p>Nothing has happened yet. Press Play, or take one step at a time.</p>}
          {latest.length > shown.length && <p className="muted">{latest.length - shown.length} other things happened first. They’re in the list at the bottom.</p>}
          {shown.map(e => <div key={e.id} className="guide-entry"><p><b>{e.href ? <a href={e.href} target="_blank" rel="noreferrer">{e.text}</a> : e.text}</b>{e.forced && <Forced />}</p>{e.why && <p className="muted">{e.why}</p>}</div>)}
        </div>
        {view.next && <p className="guide-next"><b>Next:</b> {view.next.text}, <When at={view.next.at} />. <span className="muted">{view.next.what}</span></p>}
        {todo.length > 0 && <p className="row"><b>Your move:</b> {todo.map(t => (viewing ? <a key={t.text} className="btn" href={t.href} target="_blank" rel="noreferrer">{t.text}</a> : <span key={t.text}>{t.text}.</span>))}</p>}
        {!viewing && <p className="small"><button type="button" onClick={async () => { await act.viewSeason(seasonId); router.refresh(); }}>Show this season on the site</button> to vote, draft and trade as yourself. Only you see it.</p>}
        {viewing && <p className="small muted">The rest of the site shows you this season. <button type="button" className="link" onClick={async () => { await act.viewSeason(null); router.refresh(); }}>Go back to the real one</button></p>}
      </section>

      {!over && <div className="guide-bar row" role="group" aria-label="Play">
          <button type="button" className="on" disabled={view.paused} onClick={() => { setNote(''); setPlaying(!playing); }}>{playing ? 'Pause' : 'Play'}</button>
          <button type="button" disabled={busy || playing} onClick={() => go('next')}>Next step</button>
          <label>Speed <select value={pace} onChange={e => setPace(e.target.value)}>{PACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <span role="status" className="small">{bad ? <span className="bad">{bad}</span> : note || (busy ? 'Working…' : view.paused ? 'The season is paused.' : '')}</span>
      </div>}

      {!over && <section className="guide-play card" aria-label="Skip and stop">
        <div className="row"><span className="small">Skip to</span>
          {['setup', 'drafting'].includes(view.phase) ? <button type="button" disabled={busy || playing} onClick={() => go('season')}>The season’s start</button> : <button type="button" disabled={busy || playing} onClick={() => go('week')}>The week’s end</button>}
          <button type="button" disabled={busy || playing || view.phase === 'playoffs'} onClick={() => go('playoffs')}>The playoffs</button>
          <button type="button" disabled={busy || playing} onClick={() => go('end')}>The season’s end</button>
        </div>
        <details><summary>Stop by itself when…</summary>{(Object.keys(STOPS) as Stop[]).map(k => <label key={k} className="check"><input type="checkbox" checked={stops[k]} onChange={e => setStops({ ...stops, [k]: e.target.checked })} /> {STOPS[k]}</label>)}</details>
        <p className="small muted">Matches get made-up results here. To play them in the real game, use the command center. <a href={`/admin/schedule?season=${seasonId}`}>Move or cancel a match</a>, or <button type="button" className="link" disabled={busy} onClick={() => run(async () => { const r = await act.pauseSeason(seasonId, !view.paused); return r.error ? r : act.guideLook(seasonId); })}>{view.paused ? 'continue the season' : 'pause the season'}</button>.</p>
      </section>}

      <section aria-labelledby="guide-leagues"><div className="sec"><h2 id="guide-leagues">Leagues</h2></div><div className="guide-grid">{view.leagues.map(l => <LeagueCard key={l.id} l={l} />)}</div></section>

      {!over && <section aria-labelledby="guide-votes"><div className="sec"><h2 id="guide-votes">Open votes</h2></div>
        {!view.votes.length && <p className="muted">No votes are open. When some open, you can watch them here and set how they come out.</p>}
        {today.map(v => <VoteCard key={v.id} v={v} busy={busy} steer={steer} open />)}
        {weekly.length > 0 && <><h3>Weekly votes</h3><p className="small muted">Proposed trades and item exchanges appear under both teams. The votes are counted when the week ends.</p>{weekly.map(v => <VoteCard key={v.id} v={v} busy={busy} steer={steer} />)}</>}
      </section>}

      {view.matches.length > 0 && <section aria-labelledby="guide-matches"><div className="sec"><h2 id="guide-matches">Next matches</h2></div><div className="guide-grid">{view.matches.map(m => <MatchCard key={m.id} m={m} busy={busy} steer={steer} />)}</div></section>}

      {!over && !['setup', 'drafting'].includes(view.phase) && <section aria-labelledby="guide-trades"><div className="sec"><h2 id="guide-trades">Trades between owners</h2></div>
        {!view.trades.length && <p className="muted">No trades are waiting.</p>}
        {view.trades.map(t => <div key={t.id} className="card row"><span><b>{t.league}:</b> {t.from} and {t.to}. {t.status === 'proposed' ? 'Waiting for an answer.' : <>Accepted, with {t.vetoes} veto{t.vetoes === 1 ? '' : 'es'}. Vetoes end <When at={t.vetoDeadline!} />.</>}</span>
          {t.status === 'proposed' ? !t.toYou && <><button type="button" disabled={busy} onClick={() => steer({ do: 'accept', tradeId: t.id })}>Have them accept</button><button type="button" disabled={busy} onClick={() => steer({ do: 'reject', tradeId: t.id })}>Have them refuse</button></>
            : <button type="button" disabled={busy} onClick={() => steer({ do: 'veto', tradeId: t.id })}>Have the league veto it</button>}</div>)}
      </section>}

      {!over && <Owners view={view} busy={busy} steer={steer} />}

      <section aria-labelledby="guide-log"><div className="sec"><h2 id="guide-log">What happened so far</h2></div>
        <ol className="feed guide-log">{[...view.log].reverse().map(e => <li key={e.id}><span className="small muted"><When at={e.at} /></span> {e.text}{e.forced && <Forced />}{e.why && <span className="small muted why">{e.why}</span>}</li>)}</ol>
      </section>
    </div>
  );
}

const Forced = () => <span className="forced">You set this</span>;

function LeagueCard({ l }: { l: GuideLeague }) {
  const name = (id: string) => l.teams.find(t => t.id === id)?.name;
  return (
    <div className="card">
      <h3><a href={`/leagues/${l.id}`} target="_blank" rel="noreferrer">{l.name}</a></h3>
      <p className="small muted">{l.status === 'forming' ? <>Drafts <When at={l.draftAt!} />.</> : l.status === 'drafting' ? `Pick ${l.pick} of ${l.picks}. ${l.onTheClock} is choosing.` : l.status === 'complete' ? 'Finished.' : l.status === 'playoffs' ? 'Fantasy playoffs.' : `${l.starters} of ${l.rosterSize} fighters start each week.`}</p>
      {l.games.length > 0 && <ul className="guide-games">{l.games.map(g => <li key={g.home}><span>{name(g.home)}</span><b>{g.homePoints.toFixed(1)}</b><b>{g.awayPoints.toFixed(1)}</b><span>{name(g.away)}</span></li>)}</ul>}
      <table><thead><tr><th>Team</th><th className="n">Won–lost</th><th className="n">Points</th></tr></thead>
        <tbody>{l.teams.map(t => <tr key={t.id} className={t.you ? 'you' : undefined}><td>{t.name}{t.fighters.length > 0 && <span className="small muted">{t.fighters.join(', ')}</span>}</td><td className="n">{t.wins}–{t.losses}{t.ties > 0 && `–${t.ties}`}</td><td className="n">{t.points.toFixed(1)}</td></tr>)}</tbody></table>
    </div>
  );
}

function VoteCard({ v, busy, steer, open = false }: { v: GuideVote; busy: boolean; steer: (change: object) => void; open?: boolean }) {
  const total = v.owners.reduce((a, o) => a + o.shares, 0);
  return (
    <details className="card guide-vote" open={open}>
      <summary><b>{v.team}</b>{v.home && ` (${v.away} at ${v.home})`} <span className="small muted">{shares(total)}, {v.questions.length} question{v.questions.length === 1 ? '' : 's'}, closes <When at={v.closesAt} /></span>{(v.steered || v.questions.some(q => q.steered)) && <Forced />}</summary>
      {v.questions.map(q => <Question key={q.id} q={q} busy={busy} steer={steer} />)}
      <fieldset><legend>Who can vote</legend>
        {!v.owners.length && <p className="small muted">No owner has a fighter on this team. You can still set the result above.</p>}
        <div className="guide-owners">{v.owners.map(o => <label key={o.id}>{o.you ? 'You' : o.name}<Num label={`${o.name}’s shares`} value={o.shares} busy={busy} save={n => steer({ windowId: v.id, userId: o.id, shares: n })} /></label>)}</div>
        <p className="small muted">An owner’s shares are the fighters they own on this team. Changing a number counts for this vote only.</p>
      </fieldset>
    </details>
  );
}

/** A number that is sent when the admin leaves the field or presses Enter. */
function Num({ label, value, busy, save }: { label: string; value: number; busy: boolean; save: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const done = () => { const n = Number(text); if (text.trim() === '' || !Number.isInteger(n) || n < 0 || n > 99) setText(String(value)); else if (n !== value) save(n); };
  return <input type="number" min={0} max={99} aria-label={label} value={text} disabled={busy} onChange={e => setText(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

function Question({ q, busy, steer }: { q: GuideQuestion; busy: boolean; steer: (change: object) => void }) {
  const cast = q.options.reduce((a, o) => a + o.votes, 0), top = Math.max(...q.options.map(o => o.votes)), ahead = cast ? q.options.find(o => o.votes === top)!.id : null;
  const totals = Object.fromEntries(q.options.map(o => [o.id, o.votes]));
  return (
    <fieldset className="guide-question"><legend>{q.prompt}{q.steered && <Forced />}</legend>
      {q.options.map(o => (
        <div key={o.id} className={`guide-option${o.id === ahead ? ' ahead' : ''}`}>
          <span className="name">{o.label}{o.by && <span className="small muted">{o.by.join(', ')}</span>}</span>
          <span className="bar" aria-hidden="true"><i style={{ width: `${cast ? (100 * o.votes) / cast : 0}%` }} /></span>
          <Num label={`Shares for ${o.label}`} value={o.votes} busy={busy} save={n => steer({ questionId: q.id, totals: { ...totals, [o.id]: n } })} />
        </div>
      ))}
      <div className="row">
        <button type="button" disabled={busy} onClick={() => steer({ questionId: q.id, result: 'tie' })}>Make it a tie</button>
        <button type="button" disabled={busy} onClick={() => steer({ questionId: q.id, result: 'none' })}>Nobody votes</button>
        {q.steered && <button type="button" disabled={busy} onClick={() => steer({ questionId: q.id, result: 'open' })}>Leave it to the owners</button>}
      </div>
    </fieldset>
  );
}

function MatchCard({ m, busy, steer }: { m: GuideMatch; busy: boolean; steer: (change: object) => void }) {
  const value = m.steer ? `${m.steer.winner} ${m.steer.sweep ? 'sweep' : 'close'}` : '', wins = Math.ceil(m.bestOf / 2);
  return (
    <div className="card">
      <p><a href={`/sets/${m.id}`} target="_blank" rel="noreferrer"><b>{m.away} at {m.home}</b></a>{m.steer && <Forced />}<br /><span className="small muted"><When at={m.scheduledAt} />{m.homeGames + m.awayGames > 0 && `. ${m.home} ${m.homeGames}, ${m.away} ${m.awayGames}`}</span></p>
      <p className="small muted">Average level: {m.away} {m.awayLevel}, {m.home} {m.homeLevel}</p>
      <label>Who wins <select value={value} disabled={busy} onChange={e => { const [winner, how] = e.target.value.split(' '); steer({ setId: m.id, winner: winner || null, sweep: how === 'sweep' }); }}>
        <option value="">Leave it to chance</option>
        {(['home', 'away'] as const).flatMap(side => [['sweep', 0], ['close', wins - 1]].map(([how, lost]) => <option key={`${side} ${how}`} value={`${side} ${how}`}>{side === 'home' ? m.home : m.away}, {wins}–{lost}</option>))}
        <option value="underdog close">Upset: the weaker pair</option>
      </select></label>
    </div>
  );
}

function Owners({ view, busy, steer }: { view: GuideView; busy: boolean; steer: (change: object) => void }) {
  const started = !['setup', 'drafting'].includes(view.phase);
  return (
    <section aria-labelledby="guide-people"><div className="sec"><h2 id="guide-people">Test owners</h2></div>
      <p className="small muted">How an owner acts decides how often they vote, trade, claim fighters and set their lineup. {started ? 'You can also have them do something right now.' : 'Once the season starts, you can also have them do something right away.'}</p>
      <div className="table-wrap"><table><thead><tr><th>Owner</th><th>Acts like</th>{started && <th>Do now</th>}</tr></thead><tbody>
        {view.owners.map(o => <tr key={o.id}><td><b>{o.name}</b><span className="small muted">{o.teams.map(t => t.league).join(', ')}</span></td>
          <td><select aria-label={`${o.name} acts like`} value={o.style} disabled={busy} onChange={e => steer({ userId: o.id, style: e.target.value })}>{view.styles.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></td>
          {started && <td><select aria-label={`Have ${o.name} do something`} value="" disabled={busy} onChange={e => { const [what, teamId, toTeamId] = e.target.value.split(' '); steer({ do: what, teamId, toTeamId }); }}>
            <option value="" disabled>Choose…</option>
            {o.teams.map(t => { const you = view.leagues.find(l => l.id === t.leagueId)?.teams.find(x => x.you); return <optgroup key={t.id} label={t.league}>
              {you && <option value={`trade ${t.id} ${you.id}`}>Offer you a trade</option>}<option value={`trade ${t.id}`}>Offer someone a trade</option><option value={`claim ${t.id}`}>Claim a free agent</option><option value={`weak_lineup ${t.id}`}>Start their weakest fighters</option></optgroup>; })}
            <optgroup label="CPU teams"><option value={`fighter ${o.teams[0]!.id}`}>Propose a fighter trade</option><option value={`item ${o.teams[0]!.id}`}>Propose an item exchange</option></optgroup>
          </select></td>}</tr>)}
      </tbody></table></div>
    </section>
  );
}

/** Makes a guided season with the chosen leagues. */
export function NewGuided({ fromSeason }: { fromSeason: string }) {
  const router = useRouter(), [weeks, setWeeks] = useState(6), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const [leagues, setLeagues] = useState([{ name: 'Big league', teams: 8, you: true }, { name: 'Small league', teams: 4, you: true }, { name: 'Two-player league', teams: 2, you: false }]);
  const change = (i: number, edit: object) => setLeagues(leagues.map((l, k) => (k === i ? { ...l, ...edit } : l)));
  return (
    <form className="card guide-new" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setBad('');
      const r = await act.createGuided({ fromSeason, weeks, leagues });
      if (r.id) { await act.viewSeason(r.id); router.push(`/admin/test?season=${r.id}`); } else { setBusy(false); setBad(r.error ?? 'That didn’t work. Try again.'); }
    }}>
      <label>Weeks before the playoffs<input type="number" min={4} max={12} required value={weeks} onChange={e => setWeeks(+e.target.value)} /></label>
      {leagues.map((l, i) => <fieldset key={i}><legend>League {i + 1}</legend>
        <label>Name<input required maxLength={40} value={l.name} onChange={e => change(i, { name: e.target.value })} /></label>
        <label>Owners<select value={l.teams} onChange={e => change(i, { teams: +e.target.value })}>{Array.from({ length: 11 }, (_, n) => <option key={n} value={n + 2}>{n + 2}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={l.you} onChange={e => change(i, { you: e.target.checked })} /> I’m in it</label>
        {leagues.length > 1 && <button type="button" onClick={() => setLeagues(leagues.filter((_, k) => k !== i))}>Remove</button>}
      </fieldset>)}
      <div className="row"><button disabled={busy} className="on">{busy ? 'Setting up…' : 'Set it up'}</button>{leagues.length < 6 && <button type="button" onClick={() => setLeagues([...leagues, { name: `League ${leagues.length + 1}`, teams: 6, you: false }])}>Add a league</button>}</div>
      <span className="small muted">Copies the season chosen above into a test season only you can see. Test owners fill the leagues, vote, trade and manage their teams.</span>
      <span role="status" className="bad">{bad}</span>
    </form>
  );
}
