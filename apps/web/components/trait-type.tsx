import type { TraitType } from '../../api/src/domain/traitTypes';

/** A shape for each type, so none depends on its colour: a sword, a shield, a closing hand and a plain ring. */
const SHAPES: Record<TraitType, string> = {
  attack: 'M13.5 1 15 2.5 7 10.5l1.5 1.5L7 13.5 5 11.5 2.5 14 1.9 13.4 1 12.5 3.5 10 1.5 8 3 6.5 4.5 8z',
  shield: 'M8 1l6 2v5c0 3.5-2.5 5.8-6 7-3.5-1.2-6-3.5-6-7V3z',
  grab: 'M2 2h4v6a2 2 0 0 0 4 0V2h4v6A6 6 0 0 1 2 8z',
  neutral: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
};
/** A main trait's type: its sign and its word. */
export const TypeSign = ({ type }: { type: TraitType }) => <span className={`type-sign ${type}`}><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d={SHAPES[type]} fillRule="evenodd" fill="currentColor" /></svg>{type[0]!.toUpperCase() + type.slice(1)}</span>;

/** The names in a sentence: A, B and C. */
const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
export const hitsHarder = (over: string[]) => (over.length ? `Hits ${and(over)} harder` : null);
