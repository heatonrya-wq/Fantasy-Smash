'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { orderPc, removePc, renamePc, retryMatch, saveVideo } from '../app/admin/runner/actions';
import { etTime } from '../lib/format';
import type { MatchPc, PcOrder } from '../lib/types';
import { Options, type Option } from './admin-forms';

/** The PC answers within a few seconds, so the page keeps asking. It never touches what someone is typing. */
export function KeepFresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}

function useSay() {
  const [said, setSaid] = useState(''), [busy, start] = useTransition();
  const run = (act: () => Promise<string | undefined>, done: string) => start(async () => { setSaid(''); setSaid(await act() || done); });
  return { said: <span role="status">{said}</span>, busy, run };
}

const GAME: Record<string, string> = { melee: 'Melee', ssb64: 'Smash 64', 'smash-remix': 'Smash Remix', brawl: 'Brawl', smash4: 'Smash 4', 'smash4-3ds': 'Smash 4 for 3DS', ultimate: 'Ultimate' };
const KIND: Record<string, string> = { league: 'Turn on league matches', stop: 'Stop', practice: 'Practice match', rehearsal: 'Rehearsal', next: 'Next segment', settings: 'Stream and sound settings' };
const ORDER: Record<PcOrder['status'], string> = { waiting: 'waiting for the PC', sent: 'the PC has it', done: 'done', failed: 'didn’t work', expired: 'the PC didn’t answer, so it was dropped' };

/** What the PC is doing, in words. */
export function pcNow(pc: MatchPc) {
  const { on, role, job } = pc.state;
  if (!on) return job?.state === 'failed' && job.error ? `Off. It stopped: ${job.error}` : role && !['Off', 'Active'].includes(role) ? role : 'Off';
  const m = job?.match, side = (names?: string[]) => (names ?? []).map(n => n.replaceAll('-', ' ')).join(' + ');
  const parts = [job?.testSeason ? 'Rehearsal' : job?.practice ? 'Practice match' : 'League matches on'];
  if (job?.waitingFor) parts.push(`waiting for ${job.waitingFor}`); else if (job?.cue?.label) parts.push(job.cue.label); else if (job?.state === 'waiting') parts.push('waiting for the next match');
  if (m) parts.push(`game ${m.game}, ${side(m.away)} at ${side(m.home)}`);
  if (job?.streaming) parts.push(job.streaming.error || job.streaming.warning || `stream ${job.streaming.state}`);
  if (job?.stopping) parts.push('stopping after this match');
  return parts.join(' · ');
}

export function PcControls({ pc, teams, tests }: { pc: MatchPc; teams: Array<{ season: string; teams: Option[] }>; tests: Option[] }) {
  const { state } = pc, s = useSay(), on = !!state.on;
  const [show, setShow] = useState({ screen: '', stream: false, record: false });
  const [season, setSeason] = useState(0), [home, setHome] = useState(''), [away, setAway] = useState(''), [test, setTest] = useState(tests[0]?.id ?? '');
  const screen = show.screen || state.screen || state.screens?.[1]?.id || state.screens?.[0]?.id || 'offscreen';
  const video = show.stream || show.record, ready = !!state.stream?.key && !!state.stream.video;
  const wrong = screen === 'hidden' && video ? 'A hidden match has no video.' : screen === 'offscreen' && !video ? 'Off screen needs the stream or a saved video.'
    : show.stream && !ready ? 'Save the YouTube link and stream key first.' : '';
  const send = (order: object, done = 'Sent to the PC.') => s.run(() => orderPc(pc.id, order), done);
  if (!pc.listening) return <p className="muted">This PC isn’t answering, so it can’t be controlled from here. The Fantasy Smash app has to be open on it, with website control on under League matches.</p>;
  const picked = teams[season]?.teams ?? [];
  return (<>
    <p><b>{pcNow(pc)}</b></p>
    {state.room === false && <p className="bad">The PC is nearly out of disk space, so it can’t save videos.</p>}
    {on ? (
      <div className="row">
        <button className="btn" disabled={s.busy || state.job?.stopping} onClick={() => send({ kind: 'stop', now: false })}>Stop after this match</button>
        <button disabled={s.busy} onClick={() => confirm('Stop now? A game being played starts again from its beginning.') && send({ kind: 'stop', now: true })}>Stop now</button>
        {state.job?.testSeason && <button disabled={s.busy || !state.job.cue?.onAir} onClick={() => send({ kind: 'next' })}>Next segment</button>}
      </div>
    ) : (<>
      <div className="row">
        <label>Show on <select value={screen} onChange={e => setShow({ ...show, screen: e.target.value })}>
          {state.screens?.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}<option value="offscreen">Off screen</option><option value="hidden">Hidden, no video</option></select></label>
        <label className="check"><input type="checkbox" checked={show.stream} onChange={e => setShow({ ...show, stream: e.target.checked })} /> Stream to YouTube</label>
        <label className="check"><input type="checkbox" checked={show.record} onChange={e => setShow({ ...show, record: e.target.checked })} /> Save video on the PC</label>
      </div>
      {wrong && <p className="bad">{wrong}</p>}
      <div className="row"><button className="btn" disabled={s.busy || !!wrong} onClick={() => send({ kind: 'league', ...show, screen })}>Turn on league matches</button></div>
      <details><summary>Practice match</summary>
        <div className="row">
          {teams.length > 1 && <select aria-label="Season" value={season} onChange={e => { setSeason(Number(e.target.value)); setHome(''); setAway(''); }}>{teams.map((t, i) => <option key={t.season} value={i}>{t.season}</option>)}</select>}
          <select aria-label="Visiting team" value={away} onChange={e => setAway(e.target.value)}><option value="">Visitors</option><Options list={picked} /></select> at
          <select aria-label="Home team" value={home} onChange={e => setHome(e.target.value)}><option value="">Home team</option><Options list={picked} /></select>
          <button disabled={s.busy || !!wrong || !home || !away || home === away} onClick={() => send({ kind: 'practice', ...show, screen, home, away })}>Play</button>
        </div></details>
      {tests.length > 0 && <details><summary>Rehearsal of a test season</summary>
        <div className="row"><select aria-label="Test season" value={test} onChange={e => setTest(e.target.value)}><Options list={tests} /></select>
          <button disabled={s.busy || !!wrong || !test || screen === 'hidden'} onClick={() => (!show.stream || confirm('Send this rehearsal to YouTube?')) && send({ kind: 'rehearsal', ...show, screen, season: test })}>Start</button></div></details>}
    </>)}
    <p>{s.said}</p>
    <details><summary>Stream and sound</summary><StreamForm pc={pc} on={on} /></details>
    {pc.orders.length > 0 && <details><summary>Latest orders</summary><ul className="feed">{pc.orders.map(o => <li key={o.id}>{KIND[o.kind] ?? o.kind}: {ORDER[o.status]}{o.error && `. ${o.error}`} <span className="muted">{etTime(o.at)}{o.by && ` by ${o.by}`}</span></li>)}</ul></details>}
    {pc.orders[0]?.status === 'failed' && <p className="bad">{KIND[pc.orders[0].kind]} didn’t work: {pc.orders[0].error}</p>}
  </>);
}

function StreamForm({ pc, on }: { pc: MatchPc; on: boolean }) {
  const s = useSay(), { stream, musicVolume = 0.6, loudness = {} } = pc.state;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), text = (k: string) => String(f.get(k) ?? '').trim(), order: Record<string, unknown> = {};
    if (!on) {
      if (text('video') && text('video') !== link) order.video = text('video');
      if (Number(text('delay')) !== stream?.delay) order.delay = Number(text('delay'));
      if (text('key')) order.key = text('key');
    }
    const music = Number(text('music')) / 100;
    if (Math.abs(music - musicVolume) > 0.004) order.musicVolume = music;
    const games = Object.fromEntries(Object.keys(loudness).map(g => [g, Number(text(`loud-${g}`))] as const).filter(([g, v]) => v !== loudness[g]));
    if (Object.keys(games).length) order.loudness = games;
    if (!Object.keys(order).length) return s.run(async () => undefined, 'Nothing changed.');
    s.run(async () => { const error = await orderPc(pc.id, { kind: 'settings', ...order }); if (!error) (form.elements.namedItem('key') as HTMLInputElement).value = ''; return error; }, 'Sent to the PC.');
  };
  const link = stream?.video ? `https://youtu.be/${stream.video}` : '';
  return (
    <form onSubmit={submit}>
      <fieldset disabled={on}>
        <label>YouTube link <input name="video" defaultValue={link} placeholder="https://youtu.be/…" /></label>
        <label>Seconds the video is behind <input name="delay" type="number" min={0} max={120} required defaultValue={stream?.delay ?? 15} /></label>
        <label>Stream key <input name="key" type="password" autoComplete="off" placeholder={stream?.key ? 'Saved. Leave blank to keep it' : 'From YouTube Studio'} /></label>
      </fieldset>
      {on && <p className="small muted">The link, delay and key can change once matches are off. To fix the live page right now, use “Video on the live page”.</p>}
      <label>Music volume (%) <input name="music" type="number" min={0} max={100} required defaultValue={Math.round(musicVolume * 100)} /></label>
      <details><summary>How loud each game is</summary>{Object.entries(loudness).map(([g, v]) => <label key={g}>{GAME[g] ?? g} <input name={`loud-${g}`} type="number" min={0} max={20} step={0.1} required defaultValue={v} /></label>)}</details>
      <p className="small muted">Sound changes start the next time the stream or a video starts.</p>
      <button className="btn" disabled={s.busy}>Save</button> {s.said}
    </form>
  );
}

export function LiveVideo({ now }: { now: { id: string; delay: number } | null }) {
  const s = useSay();
  return (
    <form className="card" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); s.run(() => saveVideo(String(f.get('link') ?? '').trim() || null, Number(f.get('delay'))), 'Saved.'); }}>
      <p>The PC sets this by itself when a stream starts and ends. Change it here only to fix a wrong video, or to clear one that stayed up.</p>
      <label>YouTube link <input name="link" defaultValue={now ? `https://youtu.be/${now.id}` : ''} placeholder="No video now" /></label>
      <label>Seconds the video is behind <input name="delay" type="number" min={0} max={120} required defaultValue={now?.delay ?? 15} /></label>
      <button className="btn" disabled={s.busy}>Save</button> {now && <button type="button" disabled={s.busy} onClick={() => s.run(() => saveVideo(null, 0), 'The video is off the live page.')}>Take it down</button>} {s.said}
    </form>
  );
}

export function PcName({ id, name }: { id: string; name: string }) {
  const s = useSay();
  return (<>
    <form className="row" onSubmit={e => { e.preventDefault(); const next = String(new FormData(e.currentTarget).get('name')); s.run(() => renamePc(id, next), 'Saved.'); }}>
      <label>Name <input name="name" maxLength={40} required defaultValue={name} /></label><button disabled={s.busy}>Rename</button>
      <button type="button" disabled={s.busy} onClick={() => confirm(`Disconnect ${name}? Its code stops working at once, and a match it is playing goes back in the queue.`) && s.run(() => removePc(id), 'Disconnected.')}>Disconnect</button>
    </form>{s.said}
  </>);
}

export function Retry({ set }: { set: string }) {
  const s = useSay();
  const go = async () => {
    const first = await retryMatch(set, false);
    if (first.code !== 'pc_still_playing') return first.error;
    if (!confirm('A PC is still answering for this match. Take it back anyway? The game being played starts again from its beginning.')) return 'Left as it was.';
    return (await retryMatch(set, true)).error;
  };
  return <><button disabled={s.busy} onClick={() => s.run(go, 'Back in the queue.')}>Retry</button> {s.said}</>;
}
