'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { deleteSeason } from '../app/admin/actions';
import { GAME_NAME } from '../lib/format';
import type { SeasonRow } from '../lib/types';
import { Why } from './tip';

const PHASE = { setup: 'Not open yet', drafting: 'Before the first match', regular: 'Regular season', playoffs: 'Playoffs', complete: 'Ended' };
const BLOCKED: Record<string, string> = {
  match_is_live: 'One of its matches is being played. Wait until it finishes, then reload this page.',
  run_is_on: 'Its automatic run is on. Pause or stop it in Test mode first, then reload this page.',
  only_season: 'It’s the only season open to everyone, so the site needs it. Open another one first.',
};
const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const about = (s: SeasonRow) => `${GAME_NAME[s.game_id] ?? s.game_id} · ${s.phase === 'setup' || s.phase === 'drafting' ? 'starts' : 'started'} ${day.format(new Date(s.starts_on))}`;
const count = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const goesToo = (s: SeasonRow) => (s.teams === undefined ? 'Its teams, matches, votes and fantasy leagues go with it.'
  : `This also deletes its ${count(s.teams, s.singles ? 'fighter' : 'team')}, ${count(s.matches!, 'match').replace(/matchs$/, 'matches')}, ${count(s.votes!, 'vote')} and ${count(s.leagues!, 'fantasy league')}.`);

function DeleteStep({ s, twin, busy, error, onDelete }: { s: SeasonRow; twin: boolean; busy: boolean; error?: string; onDelete: (name: string) => void }) {
  const [name, setName] = useState(''), [copied, setCopied] = useState(''), text = useRef<HTMLElement>(null), box = useRef<HTMLInputElement>(null);
  const blocked = s.blocked && (BLOCKED[s.blocked] ?? 'It can’t be deleted right now.'), right = name.trim() === s.name.trim();
  const copy = async () => {
    try { await navigator.clipboard.writeText(s.name); setCopied('Copied. Paste it below.'); box.current?.focus(); } catch { // the browser said no, so select it instead
      getSelection()?.selectAllChildren(text.current!);
      setCopied('Selected. Press Ctrl+C to copy it.');
    }
  };
  return (
    <form className="season-delete" id={`delete-${s.id}`} aria-label={`Delete ${s.name}`} onSubmit={x => { x.preventDefault(); if (right && !blocked && !busy) onDelete(name); }}>
      <p><b>Delete {s.name}?</b><br /><span className="small muted">{about(s)} · {PHASE[s.phase]}{s.test && ' · Test season'}</span></p>
      {twin && <p><b>Another season has the same name.</b> Check the game and the date. Only this one is deleted.</p>}
      <p>{goesToo(s)} <b>This can’t be undone.</b></p>
      {blocked ? <p className="bad">You can’t delete this season now. {blocked}</p> : <>
        <div className="copy"><span ref={text} className="copy-name">{s.name}</span><button type="button" onClick={copy}>Copy name</button><span role="status" className="small muted">{copied}</span></div>
        <label>Paste the name here<input ref={box} value={name} autoComplete="off" spellCheck={false} onChange={x => setName(x.target.value)} /></label>
      </>}
      <div className="row actions">
        <Why reason={!busy && (blocked || (!right && (name.trim() ? 'That isn’t this season’s name.' : 'Paste the season’s name first.')))}><button disabled={busy || !right || !!blocked}>{busy ? 'Deleting…' : 'Delete this season'}</button></Why>
        <span role="status" className="bad">{error}</span>
      </div>
    </form>
  );
}

/** Every season. Clicking one opens its delete step in place, without changing which season the admin is working on. */
export function SeasonList({ seasons, shown, open: first }: { seasons: SeasonRow[]; shown: string | null; open: string | null }) {
  const [open, setOpen] = useState(first), [said, setSaid] = useState<{ id: string; error?: string; gone?: string }>(), [busy, start] = useTransition();
  useEffect(() => { if (first) document.getElementById(`delete-${first}`)?.scrollIntoView({ block: 'center' }); }, [first]);
  const news = useRef<HTMLDivElement>(null);
  useEffect(() => { if (said?.gone) news.current?.scrollIntoView({ block: 'center' }); }, [said]); // it is above the list, which can be long
  const remove = (s: SeasonRow, name: string) => start(async () => {
    setSaid(undefined);
    const r = await deleteSeason(s.id, name).catch(() => ({ ok: false, error: 'The site didn’t answer. Reload the page to see whether it was deleted.' }));
    setSaid(r.ok ? { id: s.id, gone: `${s.name} (${GAME_NAME[s.game_id] ?? s.game_id}${s.test ? ', test season' : ''}) was deleted.` } : { id: s.id, error: r.error });
    if (r.ok) setOpen(null);
  });
  const lost = said?.error && !seasons.some(s => s.id === said.id); // someone else deleted it meanwhile
  return (<>
    <p>Click a season to delete it. This doesn’t change which season you’re working on.</p>
    <div role="status" ref={news}>{(said?.gone || lost) && <p className="notice">{said!.gone ?? 'That season is already gone.'}</p>}</div>
    {seasons.length ? <ul className="season-list">{seasons.map(s => (
      <li key={s.id}>
        <button type="button" className="season-row" aria-expanded={open === s.id} aria-controls={open === s.id ? `delete-${s.id}` : undefined} disabled={busy} onClick={() => { setOpen(open === s.id ? null : s.id); setSaid(undefined); }}>
          <span><b>{s.name}</b><span className="small muted">{about(s)}{s.phase !== 'complete' && ` · ${PHASE[s.phase]}`}</span></span>
          <span className="marks">
            {s.id === shown && <span className="pill">On your site now</span>}
            {s.test && <span className="pill gold">Test</span>}
            {!s.test && s.phase === 'setup' && <span className="pill">Hidden</span>}
            {s.phase === 'complete' && <span className="pill">Ended</span>}
          </span>
          <span aria-hidden="true">{open === s.id ? '▴' : '▾'}</span>
        </button>
        {open === s.id && <DeleteStep s={s} twin={seasons.some(x => x.id !== s.id && x.name.trim() === s.name.trim())} busy={busy} error={said?.id === s.id ? said.error : undefined} onDelete={name => remove(s, name)} />}
      </li>
    ))}</ul> : <p className="notice">There are no seasons.</p>}
  </>);
}
