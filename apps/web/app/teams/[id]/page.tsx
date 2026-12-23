import { redirect } from 'next/navigation';
import { AUTH_ON } from '../../../lib/auth';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Render } from '../../../components/art';
import { StageName } from '../../../components/stages';
import { Things } from '../../../components/things';
import { Word } from '../../../components/tip';
import { FighterLink, Section, SetCard, teamMap } from '../../../components/ui';
import { getStandings, getTeam, isManaged, managePath, ownerOf } from '../../../lib/api';
import { renderPath } from '../../../lib/art';
import { byKind, SUMMONS } from '../../../lib/summons';
import { Songs } from '../../../components/songs';
import { Managed } from '../../../components/managed';
import { CHEMISTRY } from '../../../lib/format';

type Props = { params: Promise<{ id: string }> };
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await getTeam((await params).id)).name });

export default async function TeamPage({ params }: Props) {
  const t = await getTeam((await params).id);
  if (t.fighters.length === 1) redirect(`/fighters/${t.fighters[0]!.id}`); // a season without teams
  const rows = await getStandings(t.season_id), managed = await isManaged(t.season_id), own = managed && await ownerOf(t.season_id, t.id);
  const teams = teamMap(rows);
  const r = teams.get(t.id)!;
  const chem = t.fighters[0]?.chemistry;
  const done = t.schedule.filter(s => s.status === 'complete').reverse();
  const upcoming = t.schedule.filter(s => s.status !== 'complete' && s.status !== 'void');
  return (
    <Managed on={managed}><div className="page">
      <Link className="back" href="/standings">‹ Standings</Link>
      <div className="teamhead" style={{ ['--team' as string]: t.colors.primary }}>
        <div>{t.conference} · {t.division}<h1>{t.logo_url && <img src={t.logo_url} alt="" width={44} height={44} />}{t.name}</h1>
          <div className="row"><span className="pill">{r.wins}–{r.losses}</span><span className="pill">No. {r.divisionRank} in {t.division}</span>{own && <><Link className="pill" href={managePath(own.league_id)}>Week plan</Link><Link className="pill" href={`${managePath(own.league_id)}?tab=matches`}>Match choices</Link></>}</div></div>
      </div>
      <br />
      <div className="grid">
        {t.fighters.length > 0 && <div className="card"><small className="label">Fighters</small><div className={t.fighters.some(f => renderPath(f)) ? 'bodies' : undefined}>{t.fighters.map(f => <p key={f.id}><Render f={f} /><FighterLink f={f} mark={!renderPath(f)} /></p>)}</div></div>}
        {chem && <div className="card"><small className="label"><Word k="chemistry" /></small><p><b>{CHEMISTRY[chem.state]}</b></p>
          {t.fighters.map(f => f.chemistry && f.chemistry.effectiveLevel !== f.level && <p key={f.id} className="muted">{f.name} plays at level {f.chemistry.effectiveLevel}</p>)}</div>}
        {t.homePool.length > 0 && <div className="card"><small className="label"><Word k="homeStages" /></small>{t.homePool.map(s => <div key={s.id}><p><b><StageName name={s.name} game={t.fighters[0]?.game} /></b>{s.has_hazards && <span className="muted"> · hazards</span>}</p><Songs songs={s.songs ?? []} /></div>)}</div>}
        {byKind(t.summons).map(k => <div key={k.kind} className="card"><small className="label">{k.label}</small><Things kind={k.kind} names={k.names} game={t.fighters[0]?.game} /></div>)}
        {(t.items.length > 0 || !managed) && <div className="card"><small className="label"><Word k="teamItems" /></small><Things kind="item" names={t.items.map(i => i.name)} game={t.fighters[0]?.game} />
          {AUTH_ON && !managed && <Link href={`/teams/${t.id}/items`}>{t.summons?.length ? 'Swap votes' : 'Item votes'} &amp; waivers ›</Link>}</div>}
        {t.rivals.length > 0 && <div className="card"><small className="label"><Word k="rival">Rivals</Word></small>{t.rivals.map(x => <p key={x.rival_team_id + x.declared_week}><Link href={`/teams/${x.rival_team_id}`}>{x.name}</Link> <span className="muted">since week {x.declared_week}</span></p>)}</div>}
      </div>
      {upcoming.length > 0 && <><Section title="Upcoming" /><div className="grid">{upcoming.map(s => <SetCard key={s.id} s={s} teams={teams} showDay />)}</div></>}
      {done.length > 0 && <><Section title="Results" /><div className="grid">{done.map(s => <SetCard key={s.id} s={s} teams={teams} showDay />)}</div></>}
    </div></Managed>
  );
}
