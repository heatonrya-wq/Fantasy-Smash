import { SPIRITS } from '../../../api/src/domain/spiritCatalog';
import { FINAL, POINTS } from '../../../api/src/domain/traitPoints';
import { HITS } from '../../../api/src/domain/traitTypes';
import { TraitTabs, type TraitTab } from '../../components/spirit-table';
import { TypeSign } from '../../components/trait-type';
import { PageHead } from '../../components/ui';
import { spiritRows } from '../../lib/spirits';

export const metadata = { title: 'Traits' };

export default async function Traits({ searchParams }: { searchParams: Promise<{ tab?: string; find?: string | string[] }> }) {
  const asked = await searchParams, tab: TraitTab = asked.tab === 'negative' ? 'negative' : 'positive', find = String(asked.find ?? '');
  const { levels, percent, launched, stocks } = POINTS.pay;
  return (
    <div className="page">
      <PageHead title="Traits"><span className="small muted">Super Smash Bros. Ultimate</span></PageHead>
      <ul>
        <li>A fighter has one main trait and up to {POINTS.limit} extra ones, none of them twice.</li>
        <li>Positive traits cost points. Negative traits give points, but hurt the fighter.{!FINAL && ' All points are test prices.'}</li>
        <li>At most {POINTS.itemTraits} of a fighter’s traits can bring an item.</li>
        <li><TypeSign type="attack" /> hits <TypeSign type="grab" /> harder, <TypeSign type="grab" /> hits <TypeSign type="shield" /> harder, and <TypeSign type="shield" /> hits <TypeSign type="attack" /> harder, by {HITS.harder}%. The other way round, hits are {HITS.weaker}% weaker. Trait levels don’t change this.</li>
        <li>Only main traits have levels, from 1 to 99. Most of the growth comes late: a level 50 trait has 29% of it.</li>
        <li>A trait that brings an item is only in seasons with that item.</li>
      </ul>
      <TraitTabs key={`${tab} ${find}`} all={spiritRows(SPIRITS.values())} tab={tab} find={find}>
        {tab === 'negative' && <><h2>Other ways to get points</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>What the fighter gives up</th><th className="n">Gives</th></tr></thead>
          <tbody>
            <tr><td>Each CPU level</td><td className="n">{levels.gives}</td></tr>
            <tr><td>Each {percent.step}% it starts every stock with, up to {percent.max}%</td><td className="n">{percent.gives}</td></tr>
            <tr><td>Each {launched.step}% it is launched further, up to {launched.max}%</td><td className="n">{launched.gives}</td></tr>
            <tr><td>Each stock</td><td className="n">{stocks.gives}</td></tr>
          </tbody>
        </table></div><h2>Negative traits</h2></>}
      </TraitTabs>
    </div>
  );
}
