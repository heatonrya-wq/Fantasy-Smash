import type { Metadata } from 'next';
import { PopUps } from '../../../components/pop-ups';
import { getLive } from '../../../lib/api';

export const metadata: Metadata = { title: 'Live pop-ups', robots: { index: false } };

/** Only the knockout pop-ups, on a clear background. It goes over the whole picture: a window on the TV, or a browser source in OBS. */
export default async function OverlayPage({ searchParams }: { searchParams: Promise<{ key?: string; rehearsal?: string }> }) {
  return <PopUps first={(await searchParams).rehearsal !== undefined ? {state:'none',video:null} : await getLive()} keyed={(await searchParams).key !== undefined} />;
}
