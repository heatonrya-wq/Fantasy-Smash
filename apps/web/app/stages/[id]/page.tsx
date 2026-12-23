import type { Metadata } from 'next';
import { StageView } from '../../../components/stage-view';
import { teamMap } from '../../../components/ui';
import { getStage, getStageMine, getStandings, requireSeason } from '../../../lib/api';

type Props = { params: Promise<{ id: string }> };
const read = async ({ params }: Props) => { const season = await requireSeason(); return { season, stage: await getStage((await params).id, season.id) }; };
export const generateMetadata = async (props: Props): Promise<Metadata> => ({ title: (await read(props)).stage.name });

export default async function StagePage(props: Props) {
  const { season, stage } = await read(props);
  const [rows, mine] = await Promise.all([getStandings(season.id), getStageMine(stage.id, season.id)]);
  return <StageView stage={stage} teams={teamMap(rows)} mine={mine} />;
}
