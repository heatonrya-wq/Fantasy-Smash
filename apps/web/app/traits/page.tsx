import { SPIRITS } from '../../../api/src/domain/spiritCatalog';
import { FINAL, NOW, POINTS } from '../../../api/src/domain/traitPoints';
import { HITS } from '../../../api/src/domain/traitTypes';
import { PointsNow, TraitTabs, type TraitTab } from '../../components/spirit-table';
import { TypeSign } from '../../components/trait-type';
import { PageHead } from '../../components/ui';
import { spiritRows } from '../../lib/spirits';

export const metadata = { title: 'Traits' };

export default async function Traits({ searchParams }: { searchParams: Promise<{ tab?: string; find?: string | string[] }> }) {
  const asked = await searchParams, tab: TraitTab = asked.tab === 'negative' ? 'negative' : 'positive', find = String(asked.find ?? '');
  const { percent, launched } = POINTS.pay, giveUp: Array<[string, number]> = [
    ['One CPU level, from 9 down to 5', NOW.pay.levels], ['One CPU level, below 5', NOW.pay.levelsBelow5], ['One stock', NOW.pay.stocks],
    [`Starting every stock with ${percent.step}% (up to ${percent.max}%)`, NOW.pay.percent], [`Being launched ${launched.step}% further (up to ${launched.max}%)`, NOW.pay.launched]];
  return (
    <div className="page">
      <PageHead title="Traits"><span className="small muted">Super Smash Bros. Ultimate</span></PageHead>
      <ul>
        <li>A fighter can have one main trait, and with it up to {POINTS.limit} extra ones, none of them twice.</li>
        <li>Positive traits cost points. Negative traits give points, but hurt the fighter.{!FINAL && ' All points are test prices, and each season keeps those it was made with.'}</li>
        <li>A positive trait that gives points here is free in a season, and so is a negative one that costs them, until the tests are sure of it.</li>
      </ul>
      <TraitTabs key={`${tab} ${find}`} all={spiritRows(SPIRITS.values())} tab={tab} find={find}>
        {tab === 'negative' ? <div className="table-wrap"><table>
          <thead><tr><th>A fighter can also give up</th><th className="n">Points</th></tr></thead>
          <tbody>{giveUp.map(([what, gives]) => <tr key={what}><td>{what}</td><td className="n"><PointsNow n={-gives} /></td></tr>)}</tbody>
        </table></div> : <ul>
          <li>At most {POINTS.itemTraits} of a fighter’s traits can bring an item.</li>
          <li><TypeSign type="attack" /> hits <TypeSign type="grab" /> harder, <TypeSign type="grab" /> hits <TypeSign type="shield" /> harder, and <TypeSign type="shield" /> hits <TypeSign type="attack" /> harder, by {HITS.harder}%. The other way round, hits are {HITS.weaker}% weaker. Trait levels don’t change this.</li>
          <li>Only main traits have levels, from 1 to 99. Most of the growth comes late: a level 50 trait has 29% of it.</li>
          <li>A trait that brings an item is only in seasons with that item.</li>
        </ul>}
      </TraitTabs>
    </div>
  );
}
