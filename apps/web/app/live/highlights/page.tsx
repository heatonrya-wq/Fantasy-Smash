import type { Metadata } from 'next';
import { Reel } from '../../../components/reel';
import { getLive } from '../../../lib/api';

export const metadata: Metadata = { title: 'Highlights', robots: { index: false } };

/** The graphics around the knockout clips after a match. Clear until OBS says the clips are on (tools/control/stream_guard.lua). */
export default async function HighlightsPage({ searchParams }: { searchParams: Promise<{ rehearsal?: string }> }) {
  return <Reel first={(await searchParams).rehearsal !== undefined ? { state: 'none', video: null } : await getLive()} />;
}
