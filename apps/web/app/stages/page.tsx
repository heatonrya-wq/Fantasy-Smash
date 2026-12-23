import { StageList } from '../../components/stages';
import { PageHead } from '../../components/ui';
import { getStages, requireSeason } from '../../lib/api';

export const metadata = { title: 'Stages' };

export default async function Stages() {
  const { game_id: game } = await requireSeason();
  return <div className="page"><PageHead title="Stages" /><StageList stages={await getStages(game)} game={game} /></div>;
}
