'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { pickFighter, saveQueue, type Result } from '../app/leagues/actions';
import type { DraftFacts } from '../lib/draft-facts';
import { CHEMISTRY, pts } from '../lib/format';
import { Render } from './art';
import { StageNames } from './stages';
import { ThingTips } from './things';
import { ColHead, Word } from './tip';
import { Level, Mark } from './ui';

/** `points` is per game this season, null before they have played. */
export interface DraftFighter { id: string; name: string; slug: string; game?: string; level: number; picture_url?: string | null; teamId: string | null; points: number | null }
type Sort = 'name' | 'level' | 'points';
type Taken = Record<string, { id: string; name: string }>;

/** The fighter to open instead when the open one has just been drafted: the first in the list that is still available. Null: it stays, because it's free, or was gone when it was opened. */
export const openNext = (open: { id?: string; gone: boolean }, taken: Taken, shown: Array<{ id: string }>, fighters: Array<{ id: string }>) =>
  !open.id || open.gone || !taken[open.id] ? null : [...shown, ...fighters].find(f => !taken[f.id])?.id ?? null;

/** Every fighter's stages, items, matches and the rest. Loaded beside the page and kept, and again only if fighters change teams or levels. */
function useFacts(seasonId: string, fighters: DraftFighter[]) {
  const [facts, setFacts] = useState<DraftFacts | null>(null), [tries, setTries] = useState(0);
  const version = fighters.map(f => `${f.id}${f.teamId}${f.level}`).sort().join();
  useEffect(() => {
    let on = true, again: ReturnType<typeof setTimeout>;
    fetch(`/draft-facts/${seasonId}`).then(r => (r.ok ? r.json() : null)).catch(() => null).then(d => {
      if (!on) return;
      if (d) setFacts(d); else again = setTimeout(() => setTries(n => n + 1), 60_000);
    });
    return () => { on = false; clearTimeout(again); };
  }, [seasonId, version, tries]);
  return facts;
}

/** An owner's side of the draft: their queue, the fighters, what there is to know about one, and picking when it's their turn. */
export function DraftRoom({ leagueId, teamId, seasonId, myTurn, fighters, teams, taken, queue, after }: {
  leagueId: string; teamId: string; seasonId: string; myTurn: boolean; fighters: DraftFighter[]; /** CPU teams' names, by id. */ teams: Record<string, string>;
  /** Who drafted each fighter that is gone. */ taken: Record<string, { id: string; name: string }>; queue: string[]; /** Runs once a pick or the queue has been saved. */ after?: () => void;
}) {
  const [order, setOrder] = useState(queue);
  const [state, setState] = useState<Result>({});
  const [query, setQuery] = useState(''), [team, setTeam] = useState(''), [level, setLevel] = useState(''), [all, setAll] = useState(false);
  const [sort, setSort] = useState<{ key: Sort; up: boolean }>({ key: 'level', up: false });
  const [busy, start] = useTransition();
  const facts = useFacts(seasonId, fighters);
  // Saves go one at a time, so a slow early one can't overwrite a later one.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const saved = queue.join();
  useEffect(() => { if (!pending.current) setOrder(saved ? saved.split(',') : []); }, [saved]);

  const byId = new Map(fighters.map(f => [f.id, f]));
  const waiting = order.filter(f => byId.has(f) && !taken[f]);
  const partners = (f: DraftFighter) => (f.teamId ? fighters.filter(x => x.teamId === f.teamId && x.id !== f.id) : []);
  const alone = !fighters.some(f => partners(f).length);
  const now = fighters.some(f => f.points !== null), before = !now && !!facts && Object.values(facts.fighters).some(f => f.last);
  const points = (f: DraftFighter) => (now ? f.points : facts?.fighters[f.id]?.last?.points ?? null);
  const q = query.trim().toLowerCase(), has = (s?: string) => !!s?.toLowerCase().includes(q);
  const shown = fighters
    .filter(f => (all || !taken[f.id]) && (!team || f.teamId === team) && (!level || f.level === Number(level)) && (!q || has(f.name) || (!alone && has(teams[f.teamId ?? '']))))
    .sort((a, b) => {
      const byName = a.name.localeCompare(b.name), dir = sort.up ? 1 : -1;
      if (sort.key === 'name') return dir * byName;
      const x = sort.key === 'level' ? a.level : points(a), y = sort.key === 'level' ? b.level : points(b);
      if (x === null || y === null) return x === y ? byName : x === null ? 1 : -1;
      return dir * (x - y) || b.level - a.level || byName;
    });

  // Beside the list there is always a fighter open. On a phone the panel is a sheet, up only after a tap.
  const [opened, setOpened] = useState<{ id?: string; gone: boolean }>({ id: shown[0]?.id, gone: false }), [sheet, setSheet] = useState(false), openId = opened.id;
  const open = byId.get(openId ?? ''), panel = useRef<HTMLElement>(null), from = useRef<HTMLElement | null>(null);
  const view = (id: string) => { from.current ??= document.activeElement as HTMLElement; setOpened({ id, gone: !!taken[id] }); setSheet(true); };
  const close = () => { setSheet(false); from.current?.focus({ preventScroll: true }); from.current = null; };
  useEffect(() => { if (sheet && matchMedia('(max-width:899px)').matches) panel.current?.focus({ preventScroll: true }); }, [sheet, openId]);

  // Once the open fighter is drafted, the next one opens. A sheet closes, so nobody drafts another fighter than the one they were reading about.
  const next = openNext(opened, taken, shown, fighters);
  useEffect(() => { if (next) { setOpened({ id: next, gone: false }); if (sheet) close(); } }, [next]);

  function save(next: string[]) {
    setOrder(next);
    pending.current++;
    saving.current = saving.current.then(() => saveQueue(teamId, next))
      .then(setState, () => setState({ error: 'Your queue couldn’t be saved. Try again.' })).finally(() => { if (!--pending.current) after?.(); });
  }
  const pick = (f: string) => start(async () => { setState(await pickFighter(leagueId, f)); after?.(); });
  const up = (i: number) => save(waiting.map((f, j) => (j === i - 1 ? waiting[i]! : j === i ? waiting[i - 1]! : f)));
  const by = (key: Sort) => () => setSort(s => ({ key, up: s.key === key ? !s.up : key === 'name' }));
  const sorted = (key: Sort) => (sort.key === key ? (sort.up ? 'ascending' as const : 'descending' as const) : 'none' as const);
  const acts = (f: DraftFighter) => taken[f.id] ? <span className="small muted">{taken[f.id]!.id === teamId ? 'Yours' : taken[f.id]!.name}</span> : <span className="acts">
    {myTurn && <button type="button" className="on" disabled={busy} onClick={() => pick(f.id)} aria-label={`Draft ${f.name}`}>Draft</button>}
    <button type="button" disabled={waiting.includes(f.id)} onClick={() => save([...waiting, f.id])} aria-label={`Queue ${f.name}`}>{waiting.includes(f.id) ? 'Queued' : 'Queue'}</button>
  </span>;
  const find = alone ? 'Find a fighter' : 'Find a fighter or team';

  return (
    <section className={`card draftroom ${myTurn ? 'turn' : ''}`} aria-label="Your draft">
      <h3>{myTurn ? 'Your pick' : 'Your queue'}</h3>
      <p role="status" className={state.error ? 'bad' : 'small muted'}>{state.error ?? (myTurn ? '' : 'If your time runs out, you get the first fighter in your queue.')}</p>
      {waiting.length > 0 && (
        <ol>{waiting.map((id, i) => { const f = byId.get(id)!; return (
          <li key={id}><button type="button" className="draft-name" onClick={() => view(id)}><Mark slug={f.slug} game={f.game} /><b>{f.name}</b><Level n={f.level} /></button>
            <span className="acts">
              {myTurn && <button type="button" className="on" disabled={busy} onClick={() => pick(id)}>Draft</button>}
              <button type="button" disabled={i === 0} onClick={() => up(i)} aria-label={`Move ${f.name} up`}>▲</button>
              <button type="button" onClick={() => save(waiting.filter(x => x !== id))} aria-label={`Take ${f.name} out of the queue`}>✕</button>
            </span></li>
        ); })}</ol>
      )}
      <div className="col-switch">
        <input className="search" type="search" placeholder={find} aria-label={find} value={query} onChange={e => setQuery(e.target.value)} />
        {!alone && <select aria-label="CPU team" value={team} onChange={e => setTeam(e.target.value)}><option value="">All teams</option>{Object.entries(teams).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
        <select aria-label="Level" value={level} onChange={e => setLevel(e.target.value)}><option value="">All levels</option>{[...new Set(fighters.map(f => f.level))].sort((a, b) => b - a).map(n => <option key={n} value={n}>Level {n}</option>)}</select>
        <select aria-label="Availability" value={all ? 'all' : ''} onChange={e => setAll(!!e.target.value)}><option value="">Still available</option><option value="all">Drafted too</option></select>
      </div>
      <div className="draft-split">
        <div className="pool"><table>
          <thead><tr><th aria-sort={sorted('name')}><button type="button" onClick={by('name')}>Fighter</button></th>
            <th className="n" aria-sort={sorted('level')}><ColHead sort={by('level')} tip="CPU level: how strong the computer plays this fighter.">Lvl</ColHead></th>
            {(now || before) && <th className="n" aria-sort={sorted('points')}><ColHead sort={by('points')} tip={now ? 'Fantasy points per game this season.' : 'Fantasy points per game last season.'}>{now ? 'Pts/G' : 'Last'}</ColHead></th>}
            <th aria-label="Actions" /></tr></thead>
          <tbody>{shown.map(f => {
            const mates = partners(f), p = points(f);
            return (
              <tr key={f.id} className={`${f.id === openId ? 'open' : ''}${taken[f.id] ? ' gone' : ''}`}>
                <td><button type="button" className="draft-name" aria-pressed={f.id === openId} onClick={() => view(f.id)}><Mark slug={f.slug} game={f.game} /><b>{f.name}</b>
                  {facts?.fighters[f.id]?.plays === 'out' && <span className="pill">Never plays</span>}</button>
                  {!alone && <small className="draft-mates">{teams[f.teamId ?? ''] ?? 'No team'}{mates.map((m, i) => <span key={m.id}>{i ? ', ' : ' · with '}{taken[m.id]?.id === teamId ? <b>{m.name} L{m.level} (yours)</b> : `${m.name} L${m.level}`}</span>)}</small>}</td>
                <td className="n">{f.level}</td>
                {(now || before) && <td className="n">{p === null ? '–' : pts(p)}</td>}
                <td className="n">{acts(f)}</td></tr>
            );
          })}</tbody>
        </table>{!shown.length && <p className="muted">No fighters found.</p>}</div>
        {open && <aside ref={panel} tabIndex={-1} className={`draft-facts${sheet ? ' up' : ''}`} aria-label={open.name} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
          <div className="draft-head"><Mark slug={open.slug} game={open.game} /><h3>{open.name}</h3>{acts(open)}<button type="button" className="draft-close" onClick={close} aria-label="Close">✕</button></div>
          <Render f={open} size="l" />
          <Details f={open} facts={facts} team={alone ? undefined : teams[open.teamId ?? '']} mates={partners(open)} taken={taken} mine={teamId} view={view} />
        </aside>}
      </div>
    </section>
  );
}

/** One fighter's facts. Anything the season doesn't have, or an older API doesn't send, is left out. */
function Details({ f, facts, team, mates, taken, mine, view }: { f: DraftFighter; facts: DraftFacts | null; team?: string; mates: DraftFighter[]; taken: Record<string, { id: string; name: string }>; mine: string; view: (id: string) => void }) {
  const own = facts?.fighters[f.id], t = facts?.teams[f.teamId ?? ''], s = t?.sheet;
  const games = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`, list = (names: string[]) => names.join(' · ');
  return (
    <dl>
      <dt><Word k="level" /></dt><dd><b>{f.level}</b>{own?.playsAt != null && own.playsAt !== f.level && ` · plays at ${own.playsAt}`}</dd>
      {team && <><dt>CPU team</dt><dd><b>{team}</b></dd></>}
      {t && (t.conference || t.division) && <><dt>Division</dt><dd>{[t.conference, t.division].filter(Boolean).join(' · ')}</dd></>}
      {mates.length > 0 && <><dt>{mates.length === 1 ? 'Partner' : 'Partners'}</dt><dd>{mates.map(m => <div key={m.id} className="draft-mate"><button type="button" className="draft-name" onClick={() => view(m.id)}><Mark slug={m.slug} game={m.game} /><b>{m.name}</b><Level n={m.level} /></button>
        {taken[m.id] ? taken[m.id]!.id === mine ? <span className="pill yours">Yours</span> : <small className="muted">{taken[m.id]!.name}</small> : <small className="muted">Available</small>}</div>)}</dd></>}
      {s?.chemistry && (s.chemistry.setsTogether > 0 || s.chemistry.state === 'penalty') && <><dt><Word k="chemistry" /></dt><dd>{CHEMISTRY[s.chemistry.state]}</dd></>}
      {own?.plays && own.plays !== 'all' && <><dt>Who plays</dt><dd>{own.plays === 'out' ? 'Never plays' : 'Takes turns'}</dd></>}
      {f.points !== null && <><dt>Points per game</dt><dd><b>{pts(f.points)}</b>{own && ` in ${games(own.games)}`}</dd></>}
      {own?.last && <><dt>{own.last.season}, per game</dt><dd><b>{pts(own.last.points)}</b> points in {games(own.last.games)}</dd></>}
      {own && own.stats.length > 0 && <><dt>Per game</dt><dd>{own.stats.map(([label, v]) => <span key={label} className="draft-stat">{label} <b>{v}</b></span>)}</dd></>}
      {t && t.stages.length > 0 && <><dt><Word k="homeStages" /></dt><dd><StageNames names={t.stages} game={f.game} link={false} /></dd></>}
      {t && t.items.length > 0 && <><dt><Word k="teamItems" /></dt><dd><ThingTips kind="item" names={t.items} game={f.game} /></dd></>}
      {t?.summons.map(k => <div key={k.label} className="draft-pair"><dt>{k.label}</dt><dd><ThingTips kind={k.kind} names={k.names} game={f.game} /></dd></div>)}
      {s && s.sets > 0 && <><dt>Matches</dt><dd>{s.sets}, {s.homeSets} at home</dd></>}
      {s && s.next.length > 0 && <><dt>First matches</dt><dd>{s.next.map(n => <div key={n.id}>Week {n.week} {n.home ? 'vs' : 'at'} {n.opponent}</div>)}</dd></>}
    </dl>
  );
}
