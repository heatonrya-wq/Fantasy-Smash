'use client';
import { useState, useTransition } from 'react';
import { saveYoutube } from '../app/admin/runner/actions';
import { etDay, etTime } from '../lib/format';
import type { YoutubeView } from '../lib/types';
import { youtubeTrouble } from '../lib/youtube';

const when = (at: string) => `${etDay(at)}, ${etTime(at)}`;

export function YoutubeLives({ now }: { now: YoutubeView }) {
  const days = now.hoursBefore % 24 === 0;
  const [on, setOn] = useState(now.on), [unit, setUnit] = useState(days ? 24 : 1), [count, setCount] = useState(String(days ? now.hoursBefore / 24 : now.hoursBefore));
  const [said, setSaid] = useState(''), [busy, start] = useTransition();
  const trouble = youtubeTrouble(now), connected = now.pcs.some(pc => pc.connected);
  const state = (n: YoutubeView['nights'][number]) => n.error ? <span className="bad">{n.error}</span> : n.live ? 'live now' : n.video ? 'ready' : new Date(n.madeAt) > new Date() ? `made ${when(n.madeAt)}` : 'not made yet';
  return (
    <div className="card">
      {trouble && <p className={connected ? 'bad' : 'muted'}>{trouble}</p>}
      <form className="row" onSubmit={e => { e.preventDefault(); start(async () => { setSaid(''); setSaid(await saveYoutube(on, Number(count) * unit) || 'Saved.'); }); }}>
        <label className="check"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> Make a YouTube live for each match night</label>
        <label><input aria-label="How long before" type="number" min={1} max={336 / unit} required disabled={!on} value={count} onChange={e => setCount(e.target.value)} /></label>
        <select aria-label="Hours or days" disabled={!on} value={unit} onChange={e => setUnit(Number(e.target.value))}><option value={1}>hours before</option><option value={24}>days before</option></select>
        <button className="btn" disabled={busy}>Save</button> <span role="status">{said}</span>
      </form>
      {connected && now.nights.map(n => <p key={n.id}>{n.video ? <a href={`https://youtu.be/${n.video}`} target="_blank" rel="noreferrer">{n.title}</a> : n.title} <span className="muted">{when(n.startsAt)}</span> · {state(n)}</p>)}
      {now.problems.map(p => <p key={p.id}>{p.title}: <span className="bad">{p.error}</span></p>)}
    </div>
  );
}
