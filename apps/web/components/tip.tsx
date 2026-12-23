'use client';
// Hover cards: point at a team, fighter, score or rule word to see more without leaving the page.
// A card opens on mouse hover or keyboard focus. On a phone, tapping a link still opens its page, and tapping anything else toggles its card.
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as Pointer, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { ThingKind } from '../lib/art';
import { Render, ThingLine } from './art';
import { StageNames } from './stages';
import { facePath } from '../lib/faces';
import { byKind } from '../lib/summons';
import { useManaged } from './managed';
import { pts } from '../lib/format';
import { explain, num, sentence, signed, type Explained } from '../lib/points';
import { sentence as meaning, term, type GlossaryKey, type TermKey } from '../lib/terms';
import type { MatchPoints, WeekSet } from '../lib/types';
import type { FantasyTipData, FighterTipData, TeamTipData, TipKind } from '../lib/tips';

const OPEN_MS = 250, CLOSE_MS = 150;

/**
 * Wraps `children` and shows `card` beside it. `focusable` lets the keyboard reach a wrapper whose children can't take focus,
 * like a disabled button. `button` makes the children a plain-text button, for numbers and words that aren't links.
 */
export function Tip({ card, children, focusable = false, button = false, tap = false, label, className = '' }: {
  card: ReactNode | (() => ReactNode); children: ReactNode; focusable?: boolean; button?: boolean; /** A tap on the control inside also opens the card, as when it sorts a column. */ tap?: boolean; label?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), over = useRef(false);
  const [place, setPlace] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const id = useId();
  const later = (to: boolean, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(to), ms); };
  const close = useCallback(() => { clearTimeout(timer.current); setOpen(false); }, []);

  // Below the name, or above it when there isn't room, and never past the edge of the window. Measured again when a loaded card grows.
  const measure = useCallback(() => {
    const h = host.current?.getBoundingClientRect(), c = box.current?.getBoundingClientRect();
    if (!h || !c) return;
    const above = h.bottom + 8 + c.height > innerHeight && h.top - 8 - c.height > 0;
    setPlace({ left: Math.max(8, Math.min(h.left, innerWidth - c.width - 8)), top: above ? h.top - 8 - c.height : h.bottom + 8, above });
  }, []);
  useLayoutEffect(() => {
    if (!open) return setPlace(null);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, [open, measure]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const away = (e: PointerEvent) => { if (!host.current?.contains(e.target as Node) && !box.current?.contains(e.target as Node)) close(); };
    addEventListener('keydown', key); addEventListener('scroll', close, true); addEventListener('resize', close); addEventListener('pointerdown', away);
    return () => { removeEventListener('keydown', key); removeEventListener('scroll', close, true); removeEventListener('resize', close); removeEventListener('pointerdown', away); };
  }, [open, close]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hover = {
    onPointerEnter: (e: Pointer) => { if (e.pointerType !== 'touch') { over.current = true; later(true, OPEN_MS); } },
    onPointerLeave: (e: Pointer) => { if (e.pointerType !== 'touch') { over.current = false; later(false, CLOSE_MS); } },
  };
  const content = open ? (typeof card === 'function' ? card() : card) : null;
  return (
    <span ref={host} className={`tip-host ${className}`} {...hover} tabIndex={focusable ? 0 : undefined} aria-label={focusable ? label : undefined}
      aria-describedby={open ? id : undefined} onFocus={e => { if (e.target.matches(':focus-visible')) setOpen(true); }} onBlur={e => { if (!over.current && !box.current?.contains(e.relatedTarget as Node)) later(false, CLOSE_MS); }}
      onClick={e => {
        // A tap toggles the card. A mouse click keeps open the card its hover already opened.
        if ((e.target as Element).closest('a') || !(button || focusable || tap)) return;
        e.preventDefault(); clearTimeout(timer.current);
        setOpen(o => ((e.nativeEvent as PointerEvent).pointerType === 'touch' ? !o : true));
      }}>
      {button ? <button type="button" className="tip-btn" aria-expanded={open}>{children}</button> : children}
      {open && createPortal(
        <div ref={box} id={id} role="tooltip" className={`tip-card${place?.above ? ' above' : ''}`} {...hover}
          style={place ? { left: place.left, top: place.top } : { visibility: 'hidden', left: 0, top: 0 }}>{content}</div>, document.body)}
    </span>
  );
}

/** A disabled control and why it can't be used. Without a reason it is just the control. */
export const Why = ({ reason, children }: { reason: string | null | false | undefined; children: ReactNode }) =>
  reason ? <Tip card={<p className="tip-why">{reason}</p>} focusable label={reason} className="tip-why-host">{children}</Tip> : <>{children}</>;

// Cards that need more than the page has load it once when first opened, and keep it for the visit.
const loaded = new Map<string, Promise<unknown>>();
const fetchTip = (kind: TipKind, id: string) => {
  const key = `${kind}/${id}`;
  if (!loaded.has(key)) loaded.set(key, fetch(`/tips/${key}`).then(r => (r.ok ? r.json() : null)).catch(() => null));
  return loaded.get(key)!;
};
export function Loaded<T>({ kind, id, show }: { kind: TipKind; id: string; show: (d: T) => ReactNode }) {
  const [data, setData] = useState<T | null | undefined>(undefined);
  useEffect(() => { let on = true; fetchTip(kind, id).then(d => on && setData(d as T | null)); return () => { on = false; }; }, [kind, id]);
  if (data === undefined) return <p className="muted tip-wait">Loading…</p>;
  if (data === null) return <p className="muted">{kind === 'trait' ? 'Couldn’t load this.' : 'Couldn’t load this. Open the page instead.'}</p>;
  return <>{show(data)}</>;
}

const Face = ({ slug, game }: { slug: string; game?: string }) => {
  const src = facePath(slug, game);
  return src ? <img className="mark s" src={src} alt="" /> : null;
};
const Head = ({ title, sub, color }: { title: string; sub: ReactNode; color?: string | null }) => (
  <div className="tip-head" style={color ? { borderTopColor: color } : undefined}><b>{title}</b><small>{sub}</small></div>
);
const Label = ({ children }: { children: ReactNode }) => <small className="tip-label">{children}</small>;
const n = (x: number) => String(Math.round(x * 10) / 10);

export function TeamCard({ d }: { d: TeamTipData }) {
  return <>
    <Head title={d.name} color={d.color} sub={<>{d.division} · {d.record}{d.rank ? ` · No. ${d.rank} in division` : ''}</>} />
    <Label>Fighters</Label>
    <ul className="tip-list">{d.fighters.map(f => <li key={f.name}><span className="name"><Face slug={f.slug} game={f.game} />{f.name} <span className="lvl">L{f.level}</span>
      {f.playsAt !== null && <span className="muted small"> plays at L{f.playsAt}</span>}</span><span className="muted">{n(f.points)} pts</span></li>)}</ul>
    {d.chemistry && <><Label>Chemistry</Label><p>{d.chemistry}</p></>}
    {d.stages.length > 0 && <><Label>Home stages</Label><StageNames names={d.stages} game={d.fighters[0]?.game} link={false} /></>}
    {d.items.length > 0 && <><Label>Team items</Label><p><ThingLine kind="item" names={d.items} game={d.fighters[0]?.game} /></p></>}
    {d.rivals.length > 0 && <><Label>Rivals</Label><p>{d.rivals.join(' · ')}</p></>}
  </>;
}

export function FantasyCard({ d }: { d: FantasyTipData }) {
  const row = (f: FantasyTipData['starters'][number]) => <li key={f.name}><span className="name"><Face slug={f.slug} game={f.game} />{f.name} <span className="lvl">L{f.level}</span></span>
    <span className="muted">{f.team ?? 'No team'}</span></li>;
  return <>
    <Head title={d.name} sub={<>{d.owner} · {d.record} · {n(d.pointsFor)} pts</>} />
    {d.starters.length === 0 && d.bench.length === 0 ? <p className="muted">Hasn’t drafted yet.</p> : <>
      <Label>Starting in week {d.week}</Label><ul className="tip-list">{d.starters.map(row)}</ul>
      {d.bench.length > 0 && <><Label>Bench</Label><ul className="tip-list bench">{d.bench.map(row)}</ul></>}
    </>}
  </>;
}

export function FighterCard({ d }: { d: FighterTipData }) {
  const list = (label: string, names?: string[], kind?: ThingKind) => names?.length ? <><Label>{label}</Label><p>{kind ? <ThingLine kind={kind} names={names} game={d.game} /> : names.join(' · ')}</p></> : null;
  return <>
    <Head title={d.name} color={d.team?.color} sub={<>{d.character !== d.name ? `${d.character} · ` : ''}CPU level {d.level}{d.team ? ` · ${d.team.name}` : ' · no team'}</>} />
    {d.slug && <Render f={{ ...d, slug: d.slug }} />}
    {d.team?.place && <p className="muted small">{d.team.place}</p>}
    {d.partners && d.partners.length > 0 && <><Label>{d.partners.length === 1 ? 'Partner' : 'Partners'}</Label>
      <ul className="tip-list">{d.partners.map(f => <li key={f.name}><span className="name"><Face slug={f.slug} game={f.game} />{f.name} <span className="lvl">L{f.level}</span></span></li>)}</ul></>}
    {d.stages && d.stages.length > 0 && <><Label>Home stages</Label><StageNames names={d.stages} game={d.game} link={false} /></>}
    {list('Team items', d.items, 'item')}
    {byKind(d.summons).map(k => <Fragment key={k.kind}>{list(k.label, k.names, k.kind)}</Fragment>)}
    <ul className="tip-list">
      <li><span className="muted">This season</span><b>{n(d.seasonPoints)} pts</b></li>
      {d.perGame !== undefined && d.perGame !== null && <li><span className="muted">Per game</span><span>{n(d.perGame)} pts</span></li>}
      {d.last && <li><span className="muted">Last match, week {d.last.week}</span><span>{n(d.last.points)} pts</span></li>}
      <li><span className="muted">{d.perGame === undefined ? 'Matches won' : 'Won'}</span><span>{d.record}</span></li>
    </ul>
  </>;
}

/** The hover card for a team, fantasy team or fighter, loaded when first opened. */
export function LinkTip({ kind, id, children }: { kind: TipKind; id: string; children: ReactNode }) {
  return <Tip card={() => <Loaded<any> kind={kind} id={id} show={d => kind === 'team' ? <TeamCard d={d} /> : kind === 'fantasy' ? <FantasyCard d={d} /> : <FighterCard d={d} />} />}>{children}</Tip>;
}

/** A word the site uses, with its meaning and a link to the part of How to Play that explains it. */
export function Word({ k, children }: { k: TermKey | GlossaryKey; children?: ReactNode }) {
  const t = term(k, useManaged());
  return <Tip button card={<><p className="tip-def"><b>{t.word}</b>{meaning(t)}</p><Link className="tip-more" href={`/about/${t.page}`}>How to Play ›</Link></>}>{children ?? t.word}</Tip>;
}

const PointLines = ({ e }: { e: Explained }) => <ul className="tip-list">{e.lines.map(l => <li key={l.key}><span>{l.text}</span><span className={l.points < 0 ? 'bad' : ''}>{signed(l.points)}</span></li>)}</ul>;

/** What a fighter's points in one match were for: every kind of point across its games, the average and the bonus. */
export function MatchPointsCard({ p, title }: { p: MatchPoints; title?: string }) {
  const e = explain(p.games);
  return <>
    {title && <b className="tip-title">{title}</b>}
    <PointLines e={e} />
    <ul className="tip-list sum">
      <li><span>All {e.games === 1 ? 'of 1 game' : `${e.games} games`}</span><span>{num(e.sum)}</span></li>
      <li><span>Average per game</span><span>{num(p.avg_game_points)}</span></li>
      {p.set_win_bonus > 0 && <li><span>Won the match</span><span>{signed(p.set_win_bonus)}</span></li>}
      <li className="total"><span>Match points</span><b>{pts(p.total)}</b></li>
    </ul>
  </>;
}

/** A starter's week: each match behind their points, and the total. */
export function WeekPointsCard({ name, week, sets, total }: { name: string; week: number; sets: WeekSet[]; total: number }) {
  return <>
    <b className="tip-title">{name} · week {week}</b>
    {sets.map(s => <div key={s.set_id} className="tip-match">
      <div className="tip-row"><span>{s.home ? `vs ${s.away_name}` : `at ${s.home_name}`}</span><b>{pts(s.total)}</b></div>
      <small className="muted">{sentence(explain(s.games))}{s.set_win_bonus > 0 ? `, ${signed(s.set_win_bonus)} for the win` : ''}</small>
    </div>)}
    <ul className="tip-list sum"><li className="total"><span>Week total</span><b>{pts(total)}</b></li></ul>
  </>;
}

/** Words that open as a rule word when the site explains them, else plain words. */
export const Said = ({ k, children }: { k: TermKey | GlossaryKey | null | undefined; children: ReactNode }) => (k ? <Word k={k}>{children}</Word> : <>{children}</>);

/** Why a save button is off: nothing to save yet. */
export const unsaved = (e: { busy: boolean; changed: boolean }) => !e.busy && !e.changed && 'Nothing has changed yet.';

/**
 * A column heading with a dotted underline that says what it means: by pointer, keyboard focus and tap.
 * With `sort`, the heading is also the button that sorts the column.
 */
export function ColHead({ tip, children, sort }: { tip: string; children: ReactNode; sort?: () => void }) {
  const card = <p className="tip-def">{tip}</p>;
  if (!sort) return <Tip card={card} button className="th-tip">{children}</Tip>;
  return <Tip card={card} tap className="th-tip"><button type="button" onClick={sort}>{children}</button></Tip>;
}
