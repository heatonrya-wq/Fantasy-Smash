import { Fragment, type ReactNode } from 'react';
import { thingPath, whatItDoes, type ThingKind } from '../lib/art';
import { ThingIcon } from './art';
import { Tip } from './tip';

interface Of { kind: ThingKind; names: string[]; /** The game they are in. Without a picture there, only the name shows. */ game?: string }

/** Says what it does when pointed at, focused or tapped. Just the children in a game without these lines. */
function Does({ kind, name, game, className, children }: Omit<Of, 'names'> & { name: string; className?: string; children: ReactNode }) {
  const line = whatItDoes(kind, name, game);
  return line ? <Tip button className={className} card={<p className="tip-def"><b>{name}</b>{line}</p>}>{children}</Tip> : children;
}

/** Large pictures with their names under them, or the names alone. */
export function Things({ kind, names, game }: Of) {
  if (!names.some(name => thingPath(kind, name, game))) return names.map(name => <p key={name}><b>{name}</b></p>);
  return <ul className="things">{names.map(name => {
    const src = thingPath(kind, name, game);
    return <li key={name}><Does kind={kind} name={name} game={game} className="thing-tip">{src && <img src={src} alt={name} loading="lazy" decoding="async" />}<b>{name}</b></Does></li>;
  })}</ul>;
}

/** Names in a row, each with its small picture. For a hover card, use ThingLine: a card can't open another. */
export function ThingTips({ kind, names, game, between = ' · ' }: Of & { between?: string }) {
  return names.map((name, i) => <Fragment key={name}>{i > 0 && ' '}{thingPath(kind, name, game)
    ? <span className="thing-name"><ThingIcon kind={kind} name={name} game={game} /> <Does kind={kind} name={name} game={game}>{name}</Does>{i < names.length - 1 && between.trimEnd()}</span> : <>{name}{i < names.length - 1 && between.trimEnd()}</>}</Fragment>);
}
