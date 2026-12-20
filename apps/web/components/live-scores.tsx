'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { LiveStats } from '../lib/types';
import { openStream, points } from './live-feed';

const STALE_MS = 5 * 60_000; // a match that stops sending is no longer live
const Playing = createContext<LiveStats | null>(null);

/** Gives the page the points of the league match being played, and reloads its scores when a match is recorded. */
export function LiveScores({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const [stats, setStats] = useState<LiveStats | null>(null);
  useEffect(() => {
    let lost = false, timer: ReturnType<typeof setTimeout>;
    const close = openStream({
      stats: s => { clearTimeout(timer); setStats(s); timer = setTimeout(() => setStats(null), STALE_MS); },
      result: () => router.refresh(),
      lost: () => { lost = true; },
      open: () => { if (lost) router.refresh(); lost = false; }, // a result may have come in meanwhile
    });
    return () => { clearTimeout(timer); close(); };
  }, [router]);
  return <Playing value={stats && !stats.over && stats.week !== null ? stats : null}>{children}</Playing>;
}

const live = (n: number) => `${n < 0 ? '−' : '+'}${points(Math.abs(n))}`;
const NOT_FINAL = 'Not final. These points count once the match is over.';

function usePlaying(week: number, fighters: string[]) {
  const stats = useContext(Playing);
  return stats?.week === week ? stats.fighters.filter(f => fighters.includes(f.id)) : [];
}

/** What these starters have so far in the match being played. Shown next to the official score, never added to it. */
export function LivePoints({ week, fighters }: { week: number; fighters: string[] }) {
  const playing = usePlaying(week, fighters);
  return playing.length ? <span className="live-points" title={NOT_FINAL}>{live(playing.reduce((sum, f) => sum + f.matchPoints, 0))} live</span> : null;
}

/** The same, by fighter. */
export function LiveStarters({ week, fighters }: { week: number; fighters: Array<{ id: string; name: string }> }) {
  const playing = usePlaying(week, fighters.map(f => f.id));
  return playing.length ? <p className="small muted">Playing now: {playing.map(p => `${fighters.find(f => f.id === p.id)!.name} ${live(p.matchPoints)}`).join(', ')}</p> : null;
}

/** Shown once on a page while any of these fighters is playing. */
export function LiveNote({ week, fighters }: { week: number; fighters: string[] }) {
  return usePlaying(week, fighters).length ? <p className="small muted">Live points are not final. They count once the match is over.</p> : null;
}
