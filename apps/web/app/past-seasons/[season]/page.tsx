import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SeasonView } from '../../../components/past-seasons';
import { PageHead } from '../../../components/ui';
import { pastSeason } from '../../../lib/past-seasons';

type Props = { params: Promise<{ season: string }> };
export async function generateMetadata({ params }: Props) {
  const s = pastSeason((await params).season);
  return { title: s ? `${s.name} ${s.year}`.trim() : 'Past seasons' };
}

export default async function Season({ params }: Props) {
  const season = pastSeason((await params).season);
  if (!season) notFound();
  return <div className="page past"><Link className="back" href="/past-seasons">‹ Past seasons</Link>
    <PageHead title={season.name}>{season.year && <span className="muted">{season.year}</span>}</PageHead><SeasonView season={season} /></div>;
}
