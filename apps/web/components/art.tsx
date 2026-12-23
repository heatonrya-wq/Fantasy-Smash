import { Fragment } from 'react';
import { renderPath, thingPath, type Pictured, type ThingKind } from '../lib/art';

/** A fighter's large picture, or nothing where there is only a head icon. */
export function Render({ f, size = 'm' }: { f: Pictured & { name: string }; size?: 'l' | 'm' }) {
  const src = renderPath(f, size === 'm');
  return src ? <img className={`render ${size}`} src={src} alt={f.name} loading="lazy" decoding="async" /> : null;
}

interface Of { kind: ThingKind; /** The game they are in. Without a picture there, only the name shows. */ game?: string }

/** A small picture of an item, a Pokémon or an Assist Trophy character, for beside its name. */
export function ThingIcon({ kind, name, game }: Of & { name: string }) {
  const src = thingPath(kind, name, game, true);
  return src ? <img className="thing" src={src} alt={name} loading="lazy" decoding="async" /> : null;
}

/** Names in a row, each with its small picture. */
export function ThingLine({ kind, names, game, between = ' · ' }: Of & { names: string[]; between?: string }) {
  return names.map((name, i) => <Fragment key={name}>{i > 0 && between}{thingPath(kind, name, game) ? <span className="thing-name"><ThingIcon kind={kind} name={name} game={game} /> {name}</span> : name}</Fragment>);
}

/** Large pictures with their names under them, or the names alone. */
export function Things({ kind, names, game }: Of & { names: string[] }) {
  if (!names.some(name => thingPath(kind, name, game))) return names.map(name => <p key={name}><b>{name}</b></p>);
  return <ul className="things">{names.map(name => {
    const src = thingPath(kind, name, game);
    return <li key={name}>{src && <img src={src} alt={name} loading="lazy" decoding="async" />}<b>{name}</b></li>;
  })}</ul>;
}
