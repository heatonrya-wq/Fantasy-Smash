// The types an owner has played, week by week. The API only counts matches that have locked (typesPlayed in apps/api/src/services/spirits.ts).
import { TRAIT_TYPES } from '../../api/src/domain/traitTypes';
import type { OwnerWeek } from '../lib/manager';
import { TypeSign } from './trait-type';

/** Nothing before the first locked match. */
export const TypesPlayed = ({ weeks }: { weeks: OwnerWeek['owners'][number]['typesPlayed'] }) => (weeks?.length ? <ul className="types-played small">{weeks.map(w => <li key={w.week}><span className="muted">Played in week {w.week}:</span> {TRAIT_TYPES.filter(t => w.types[t]).map((t, i) => <span key={t}>{i > 0 && ', '}{w.types[t]} <TypeSign type={t} /></span>)}</li>)}</ul> : null);
