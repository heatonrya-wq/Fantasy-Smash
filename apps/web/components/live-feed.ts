'use client';
import { useEffect, useRef, useState } from 'react';
import type { Live, LiveKnockout, LiveStats, LiveVideo } from '../lib/types';

const POLL_MS = 3000, RETRY_MS = 5000;

/** Games with a 16:9 picture. The game takes the top of the space and the two teams go under it (tools/runner/games.py, wide). */
export const WIDE = new Set(['project-m', 'smash4', 'smash4-3ds', 'ultimate']);

/**
 * The show's read ticket from the address. Kept for this tab too: when the site is updated the page reloads itself without
 * the part after the #, which blanked the scoreboard of a whole match on December 22, 2026.
 */
export function showTicket(hash: string, kept: Pick<Storage, 'getItem' | 'setItem'>) {
  const given = new URLSearchParams(hash.slice(1)).get('show');
  if (given) kept.setItem('show', given);
  return given ?? kept.getItem('show') ?? '';
}

/** Runs things later, in order, or at once for a delay of 0. `stop` forgets what is still waiting. */
export function waiting() {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  return {
    run(seconds: number, then: () => void) {
      if (!seconds) return then();
      const timer = setTimeout(() => { timers.delete(timer); then(); }, seconds * 1000);
      timers.add(timer);
    },
    stop() { timers.forEach(clearTimeout); timers.clear(); },
  };
}

/**
 * Keeps the live stream open, and opens it again when it drops. Returns a function that closes it.
 * While there is a video, news waits until the video has shown it. Pass `at once` where the page is next to the game itself.
 */
export function openStream(on: { stats: (s: LiveStats) => void; result?: () => void; open?: () => void; lost?: () => void }, when: 'with the video' | 'at once' = 'with the video') {
  let source: EventSource, timer: ReturnType<typeof setTimeout>;
  const later = waiting(), wait = (event: MessageEvent, then: (data: any) => void) => { const data = JSON.parse(event.data); later.run(when === 'at once' ? 0 : data.delay ?? 0, () => then(data)); };
  const open = () => {
    source = new EventSource('/live/stream');
    source.onopen = () => on.open?.();
    source.onmessage = event => wait(event, on.stats);
    source.addEventListener('result', event => wait(event as MessageEvent, () => on.result?.()));
    // The browser reconnects by itself after a dropped connection, but not after a refusal.
    source.onerror = () => { on.lost?.(); if (source.readyState === EventSource.CLOSED) timer = setTimeout(open, RETRY_MS); };
  };
  open();
  return () => { clearTimeout(timer); later.stop(); source.close(); };
}

/** The video to show here: its ID, why this visitor can't see it, or null when there is none. Undefined while asking. */
export type Video = { id: string } | { why: 'sign-in' | 'join' } | null | undefined;

/** Asks for the video when there is one. Its ID is not part of the live data, which everyone can read. */
export function useVideo(about: LiveVideo | null): Video {
  const [found, setFound] = useState<{ since: string; video: Video } | null>(null);
  const since = about?.since;
  useEffect(() => {
    if (!since || about?.id) return;
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const r = await fetch('/live/video', { cache: 'no-store' });
        if (!r.ok) throw new Error();
        const answer = await r.json();
        if (!stopped) setFound({ since, video: answer.why || answer.id ? answer : null });
      } catch { if (!stopped) timer = setTimeout(ask, RETRY_MS); }
    };
    ask();
    return () => { stopped = true; clearTimeout(timer); };
  }, [since, about?.id]);
  return about?.id ? { id: about.id } : !since ? null : found?.since === since ? found.video : undefined;
}

/**
 * The match on screen. Who is playing is asked for every few seconds; points and knockouts arrive as they happen.
 * With `follow`, someone who can see the video gets everything as late as the video shows it. Until that much time has passed, `synced` is false
 * and the page must not show the match, because it would give away what is coming.
 */
export function useLive(first: Live, follow = false) {
  const [about, setAbout] = useState(first.video);
  const video = useVideo(follow ? about : null);
  const delay = video && 'id' in video ? about?.delay ?? 0 : 0;
  const undecided = video === undefined, hold = useRef(0), later = useRef(waiting());
  hold.current = delay;
  const [syncedTo, setSyncedTo] = useState<string | null>(null);
  const target = delay ? about!.since : null;
  useEffect(() => {
    if (!target) return;
    const timer = setTimeout(() => setSyncedTo(target), delay * 1000);
    return () => clearTimeout(timer);
  }, [target, delay]);
  const [live, setLive] = useState(first);
  const [stats, setStats] = useState<LiveStats | null>(first.state === 'none' ? null : first.stats);
  const [lost, setLost] = useState(false);
  const [now, setNow] = useState<number | null>(null); // unknown until the page is in the browser, so both renders match
  const again = useRef(() => {});
  const streaming = useRef(false); // while it is open, the stream is ahead of anything asked for
  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    // OBS gets a short-lived read ticket in the URL fragment, never the PC token.
    const privateView = new URLSearchParams(location.search).has('rehearsal');
    const ticket = showTicket(location.hash, sessionStorage);
    const load = async () => {
      try {
        const r = await fetch('/live/data', { cache: 'no-store', headers: privateView ? { 'x-show-ticket': ticket } : {} });
        if (!r.ok) throw new Error();
        const next: Live = await r.json();
        if (!stopped) {
          setAbout(next.video); setLost(false);
          const direct = privateView || !!next.test || !streaming.current;
          later.current.run(hold.current, () => { setLive(next); if (direct && next.state !== 'none' && next.stats) setStats(next.stats); });
        }
      } catch { if (!stopped) setLost(true); }
      if (!stopped) { setNow(Date.now()); timer = setTimeout(load, privateView ? 600 : POLL_MS); }
    };
    again.current = () => { clearTimeout(timer); void load(); };
    load();
    const queue = later.current;
    return () => { stopped = true; clearTimeout(timer); queue.stop(); };
  }, []);
  useEffect(() => first.test || new URLSearchParams(location.search).has('rehearsal') ? undefined : openStream({
    stats: s => later.current.run(hold.current, () => setStats(s)), open: () => { streaming.current = true; }, lost: () => { streaming.current = false; },
  }, 'at once'), []);
  return { live, lost, now, refresh: () => again.current(), video, synced: !undecided && (!target || syncedTo === target), stats: live.state !== 'none' && stats?.setId === live.set.id ? stats : null };
}

/** Calls back for each knockout that happens while watching, and once when a game ends. What happened before is not repeated. */
export function useNews(stats: LiveStats | null, onKnockout: (k: LiveKnockout) => void, onEnd: (s: LiveStats) => void = () => {}) {
  const seen = useRef<{ game: string; count: number; done: boolean } | null>(null);
  useEffect(() => {
    if (!stats) return;
    const game = `${stats.setId} ${stats.game}`, count = stats.knockouts.length, before = seen.current;
    seen.current = { game, count, done: stats.done };
    if (!before) return; // just opened
    const known = before.game === game && before.count <= count ? before : { count: 0, done: false }; // a new game, or the same one started over
    stats.knockouts.slice(known.count).forEach(onKnockout);
    if (stats.done && !known.done) onEnd(stats);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats]);
}

export const points = (n: number) => n.toFixed(1).replace('-', '−').replace('−0.0', '0.0');
export const signed = (points: number) => `${points < 0 ? '−' : '+'}${Math.abs(points)}`;
