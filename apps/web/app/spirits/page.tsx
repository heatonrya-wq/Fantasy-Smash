import { SPIRITS } from '../../../api/src/domain/spiritCatalog';
import { SpiritTable } from '../../components/spirit-table';
import { PageHead } from '../../components/ui';
import { spiritRows } from '../../lib/spirits';

export const metadata = { title: 'Spirits' };

export default function Spirits() {
  return (
    <div className="page">
      <PageHead title="Spirits"><span className="small muted">Super Smash Bros. Ultimate</span></PageHead>
      <ul>
        <li>A fighter holds one primary spirit and up to 3 supports. The supports have to fit in the primary’s slots.</li>
        <li>Attack beats grab, grab beats shield, and shield beats attack.</li>
        <li>Only primaries have levels, from 1 to 99. Most of the growth comes late: a level 50 spirit has 29% of it.</li>
        <li>A spirit that brings an item is only in seasons with that item.</li>
      </ul>
      <SpiritTable rows={spiritRows(SPIRITS.values())} />
    </div>
  );
}
