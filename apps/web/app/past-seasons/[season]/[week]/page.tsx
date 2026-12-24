import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WeekView } from '../../../../components/past-seasons';
import { PageHead } from '../../../../components/ui';
import { pastSeason, seasonHref, weekHref } from '../../../../lib/past-seasons';

type Props = { params: Promise<{ season: string; week: string }> };
async function find({ params }: Props) {
  const { season: id, week: n } = await params, season = pastSeason(id), week = season?.weeks.find(w => w.id === n && w.games);
  return season && week ? { season, week } : null;
}
export async function generateMetadata(props: Props) {
  const at = await find(props);
  return { title: at ? `${at.week.name}, ${at.season.name} ${at.season.year}`.trim() : 'Past seasons' };
}

export default async function Week(props: Props) {
  const at = await find(props);
  if (!at) notFound();
  const { season, week } = at, weeks = season.weeks.filter(w => w.games), i = weeks.indexOf(week), before = weeks[i - 1], after = weeks[i + 1];
  return <div className="page past"><Link className="back" href={seasonHref(season)}>‹ {season.name} {season.year}</Link>
    <PageHead title={week.name}><span className="week-steps">{before && <Link href={weekHref(season, before)}>‹ {before.name}</Link>}{after && <Link href={weekHref(season, after)}>{after.name} ›</Link>}</span></PageHead>
    <WeekView season={season} week={week} /></div>;
}
