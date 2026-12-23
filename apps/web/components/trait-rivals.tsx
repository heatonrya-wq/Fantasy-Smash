// The types this week's opponents own and have played, beside an owner's choice of traits.
import type { OwnerWeek } from '../lib/manager';
import { typesOwned } from '../lib/traits';
import { TypeSign } from './trait-type';
import { TypesPlayed } from './types-played';

/** Only what everyone may see: traits already shown in a match, and matches that have locked. */
export function TraitRivals({ w }: { w: OwnerWeek }) {
  const rivals = [...new Set(w.matches.map(m => m.against.owner))].flatMap(id => w.owners.filter(o => o.owner === id && id !== w.you.owner)).filter(o => o.owns.traits?.length || o.typesPlayed?.length);
  if (!rivals.length) return null;
  return <section><h2>This week’s opponents</h2><div className="two-sides">{rivals.map(o => { const owns = typesOwned(o.owns.traits ?? []); return <div key={o.owner}><h3>{o.name}</h3>
    {owns.length > 0 && <p className="small"><span className="muted">Owns:</span> {owns.map(([type, n], i) => <span key={type}>{i > 0 && ', '}{n} <TypeSign type={type} /></span>)}</p>}
    <TypesPlayed weeks={o.typesPlayed} /></div>; })}</div></section>;
}
