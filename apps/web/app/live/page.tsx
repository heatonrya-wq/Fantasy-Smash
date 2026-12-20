import type { Metadata } from 'next';
import { Scoreboard } from '../../components/scoreboard';
import { getLive } from '../../lib/api';

export const metadata: Metadata = { title: 'Live' };

/** With ?tv it is the scoreboard next to the game itself, on the TV and in the stream: never the video, and nothing held back. */
export default async function LivePage({ searchParams }: { searchParams: Promise<{ tv?: string; rehearsal?: string }> }) {
  if ((await searchParams).rehearsal !== undefined) return <Scoreboard first={{ state:'none', video:null }} tv />;
  return <Scoreboard first={await getLive()} tv={(await searchParams).tv !== undefined} />;
}
