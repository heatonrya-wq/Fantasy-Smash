import Link from 'next/link';
import type { ReactNode } from 'react';
import { facePath } from '../lib/faces';
import { etDay, etTime, played, setLabel, statusLabel, specialName } from '../lib/format';
import type { ScheduledSet, Standing } from '../lib/types';
import { LinkTip } from './tip';

export type TeamMap = Map<string, Standing>;
export const teamMap = (rows: Standing[]): TeamMap => new Map(rows.map(t => [t.id, t]));

export const Dot = ({ color }: { color?: string }) => <span className="dot" style={{ background: color ?? '#6479a3' }} aria-hidden="true" />;
export const Level = ({ n }: { n: number }) => <span className="lvl" title={`CPU level ${n}`}>L{n}</span>;

export function Mark({ slug, game, size = 's' }: { slug: string; game?: string; size?: 's' | 'l' }) {
  const src = facePath(slug, game);
  return src ? <img className={`mark ${size}`} src={src} alt="" loading="lazy" /> : null;
}

// Lists have dozens of these links. Next would ask the server for every one in sight ahead of a click, each at about ten requests to the API.
export const FighterLink = ({ f, level = true, mark = true }: { f: { id: string; name: string; slug: string; game?: string; level: number }; level?: boolean; /** Off beside a bigger picture of them. */ mark?: boolean }) => (
  <span className="name">{mark && <Mark slug={f.slug} game={f.game} />}<LinkTip kind="fighter" id={f.id}><Link prefetch={false} href={`/fighters/${f.id}`}>{f.name}</Link></LinkTip>{level && <Level n={f.level} />}</span>
);
export const TeamLink = ({ t }: { t: { id: string; name: string; colors?: { primary?: string } } }) => (
  <span className="name"><Dot color={t.colors?.primary} /><LinkTip kind="team" id={t.id}><Link prefetch={false} href={`/teams/${t.id}`}>{t.name}</Link></LinkTip></span>
);
/** A fantasy team's name, with its owner, record and lineup on hover. */
export const FantasyLink = ({ t }: { t: { id: string; name: string } }) => (
  <LinkTip kind="fantasy" id={t.id}><Link prefetch={false} href={`/fantasy-teams/${t.id}`}>{t.name}</Link></LinkTip>
);

export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="sec page-head"><h1>{title}</h1>{children}</div>
);
export const Section = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <div className="sec"><h2>{title}</h2>{children}</div>
);
export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="card stat"><small>{label}</small><span className="big">{value}</span>{note && <small>{note}</small>}</div>
);

export function SetCard({ s, teams, showDay = false }: { s: ScheduledSet; teams: TeamMap; showDay?: boolean }) {
  const side = (id: string, name: string, won: number) => (
    <span className={`side ${s.winner_team_id && s.winner_team_id !== id ? 'lost' : ''}`}>
      <Dot color={teams.get(id)?.colors.primary} /><LinkTip kind="team" id={id}><b>{name}</b></LinkTip>{played(s) && <strong>{won}</strong>}
    </span>
  );
  return (
    <Link className={`card setcard${specialName(s.headliner) ? ' special' : ''}`} href={`/sets/${s.id}`}>
      {specialName(s.headliner) && <b className="special-name">{specialName(s.headliner)}</b>}
      <span className="top small muted">
        <span>{showDay ? `${setLabel(s)} · ${etDay(s.scheduled_at)}` : etTime(s.scheduled_at)}</span>
        <span className={`pill ${s.status === 'live' ? 'red' : ''}`}>{statusLabel(s.status)}</span>
      </span>
      {side(s.away_team_id, s.away_name, s.away_games_won)}
      {side(s.home_team_id, s.home_name, s.home_games_won)}
      <span className="small muted">at {s.home_name}</span>
    </Link>
  );
}
