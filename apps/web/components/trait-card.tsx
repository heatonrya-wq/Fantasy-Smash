'use client';
// One card for a trait, the same wherever a trait is named: point at it, focus it or tap it.
import { Fragment, type ReactNode } from 'react';
import { BEATS, beatenBy, harder, weaker, type TraitType } from '../../api/src/domain/traitTypes';
import type { TraitKind, TraitTipData } from '../lib/trait-tip';
import { Loaded, Tip } from './tip';
import { TypeSign } from './trait-type';

const amount = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
/** A trait's points in the colour of what it means for the fighter: one that gives points hurts it. Lists of options can't have colours, there the words say it. */
export const Price = ({ price, children }: { price: number; children: ReactNode }) => <span className={price < 0 ? 'bad' : price ? 'good' : undefined}>{children}</span>;
/** `price` is for a reader who sees prices that aren't final. */
export function TraitCard({ d, level, price = d.price }: { d: TraitTipData; level?: number; price?: number | null }) {
  const beats = BEATS[d.kind as TraitType], loses = beats && beatenBy(d.kind as TraitType);
  return <>
    <p className="tip-def"><b>{d.name}</b><TypeSign type={d.kind} />{level !== undefined && ` · level ${level}`}</p>
    {d.effect && <p>{d.effect}</p>}
    {d.facts?.map(x => <p key={x}>{x}</p>)}
    {beats && loses && <p>Hits <TypeSign type={beats} /> {harder()}<br />Hits <TypeSign type={loses} /> {weaker()}</p>}
    {!!price && <p><Price price={price}>{price < 0 ? `Gives ${amount(-price)}` : `Costs ${amount(price)}`}</Price></p>}
  </>;
}

export interface NamedTrait { /** Missing from an older API: then there is no card. */ id?: number; name: string; type?: TraitKind; level?: number; price?: number | null; brief?: boolean }
/** A trait's name with its mark in front and its card behind it. Without a type there is no mark, for a row that is already labelled. */
export const TraitName = ({ id, name, type, level, price, brief }: NamedTrait) => <span className="trait-name">{type && <><TypeSign type={type} brief={brief} />{!brief && ' '}</>}{id === undefined ? <>{name}{level !== undefined && `, level ${level}`}</> : <Tip button card={() => <Loaded<TraitTipData> kind="trait" id={String(id)} show={d => <TraitCard d={d} level={level} price={price} />} />}>{name}{level !== undefined && `, level ${level}`}</Tip>}</span>;

/** Words somebody wrote, with the main traits in them marked. */
export function TraitText({ text, traits }: { text: string; traits: NamedTrait[] }) {
  const by = new Map(traits.map(t => [t.name, t])), names = [...by.keys()].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!names.length) return text;
  return text.split(new RegExp(`(?<![\\p{L}\\p{N}])(${names.join('|')})(?![\\p{L}\\p{N}])`, 'u')).map((part, i) => { const t = i % 2 ? by.get(part) : undefined; return t ? <TraitName key={i} id={t.id} name={t.name} type={t.type} brief /> : <Fragment key={i}>{part}</Fragment>; });
}
