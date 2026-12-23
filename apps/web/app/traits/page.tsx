import { SPIRITS } from '../../../api/src/domain/spiritCatalog';
import { SpiritTable } from '../../components/spirit-table';
import { PageHead } from '../../components/ui';
import { spiritRows } from '../../lib/spirits';

export const metadata = { title: 'Traits' };

export default function Traits() {
  return (
    <div className="page">
      <PageHead title="Traits"><span className="small muted">Super Smash Bros. Ultimate</span></PageHead>
      <ul>
        <li>A fighter has one main trait and up to 3 extra ones. The extra traits have to fit in the main trait’s slots.</li>
        <li>Attack beats grab, grab beats shield, and shield beats attack.</li>
        <li>Only main traits have levels, from 1 to 99. Most of the growth comes late: a level 50 trait has 29% of it.</li>
        <li>A trait that brings an item is only in seasons with that item.</li>
      </ul>
      <SpiritTable rows={spiritRows(SPIRITS.values())} />
    </div>
  );
}
