import type { TraitKind } from '../lib/trait-tip';

/** A shape for each type, so none depends on its colour: a sword, a shield, a claw and a ring. Extra traits have no type in the game: a plus, or a minus for a negative one. */
const SHAPES: Record<TraitKind, string> = {
  attack: 'M13.5 1 15 2.5 7 10.5l1.5 1.5L7 13.5 5 11.5 2.5 14 1.9 13.4 1 12.5 3.5 10 1.5 8 3 6.5 4.5 8z',
  shield: 'M8 1l6 2v5c0 3.5-2.5 5.8-6 7-3.5-1.2-6-3.5-6-7V3z',
  grab: 'M2 2h4v6a2 2 0 0 0 4 0V2h4v6A6 6 0 0 1 2 8z',
  neutral: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  extra: 'M6.5 2h3v4.5h4.5v3H9.5V14h-3V9.5H2v-3h4.5z',
  negative: 'M2 6.5h12v3H2z',
};
/** A trait's type, or that it is an extra or negative one: its sign and its word. Nothing without a type, as from an older API. */
export const TypeSign = ({ type, brief }: { type?: TraitKind; /** The sign alone, inside somebody's own sentence. */ brief?: boolean }) => type && <span className={`type-sign ${type}`}><svg viewBox="0 0 16 16" width="12" height="12" {...(brief ? { role: 'img', 'aria-label': type } : { 'aria-hidden': true })}><path d={SHAPES[type]} fillRule="evenodd" fill="currentColor" /></svg>{!brief && type[0]!.toUpperCase() + type.slice(1)}</span>;

