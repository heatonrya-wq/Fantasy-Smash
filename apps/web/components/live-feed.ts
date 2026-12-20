'use client';
import { useEffect, useRef, useState } from 'react';
import type { Live, LiveKnockout, LiveStats } from '../lib/types';

const POLL_MS = 3000, RETRY_MS = 5000;

/** Keeps the live stream open, and opens it again when it drops. Returns a function that closes it. */
export function openStream(on: { stats: (s: LiveStats) => void; result?: () => void; open?: () => void; lost?: () => void }) {
  let source: EventSource, timer: ReturnType<typeof setTimeout>;
  const open = () => {
    source = new EventSource('/live/stream');
    source.onopen = () => on.open?.();
    source.onmessage = event => on.stats(JSON.parse(event.data));
    source.addEventListener('result', () => on.result?.());
    // The browser reconnects by itself after a dropped connection, but not after a refusal.
    source.onerror = () => { on.lost?.(); if (source.readyState === EventSource.CLOSED) timer = setTimeout(open, RETRY_MS); };
  };
  open();
  return () => { clearTimeout(timer); source.close(); };
}

/** The match on screen. Who is playing is asked for every few seconds; points and knockouts arrive as they happen. */
export function useLive(first: Live) {
  const [live, setLive] = useState(first);
  const [stats, setStats] = useState<LiveStats | null>(first.state === 'none' ? null : first.stats);
  const [lost, setLost] = useState(false);
  const [now, setNow] = useState<number | null>(null); // unknown until the page is in the browser, so both renders match
  const streaming = useRef(false); // while it is open, the stream is ahead of anything asked for
  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await fetch('/live/data', { cache: 'no-store' });
        if (!r.ok) throw new Error();
        const next: Live = await r.json();
        if (!stopped) { setLive(next); setLost(false); if (!streaming.current && next.state !== 'none' && next.stats) setStats(next.stats); }
      } catch { if (!stopped) setLost(true); }
      if (!stopped) { setNow(Date.now()); timer = setTimeout(load, POLL_MS); }
    };
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);
  useEffect(() => openStream({ stats: setStats, open: () => { streaming.current = true; }, lost: () => { streaming.current = false; } }), []);
  return { live, lost, now, stats: live.state !== 'none' && stats?.setId === live.set.id ? stats : null };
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
