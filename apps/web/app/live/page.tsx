import type { Metadata } from 'next';
import { Scoreboard } from '../../components/scoreboard';
import { getLive } from '../../lib/api';

export const metadata: Metadata = { title: 'Live' };

export default async function LivePage() {
  return <Scoreboard first={await getLive()} />;
}
