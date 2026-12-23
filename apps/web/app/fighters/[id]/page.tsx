import type { Metadata } from 'next';
import Link from 'next/link';
import { Render } from '../../../components/art';
import { StageNames } from '../../../components/stages';
import { Things } from '../../../components/things';
import { Songs } from '../../../components/songs';
import { AUTH_ON } from '../../../lib/auth';
import { FighterLink, Mark, Section, SetCard, Stat, teamMap } from '../../../components/ui';
import { getFighter, getFighters, getSchedule, getStandings, getTeam, isManaged, managePath, ownerOf } from '../../../lib/api';
import { renderPath } from '../../../lib/art';
import { CHEMISTRY, pts, setLabel } from '../../../lib/format';
import { GameLog } from '../../../components/game-log';
import { count, perGame, show } from '../../../lib/stats';
import type { LogEntry, StatTotals } from '../../../lib/types';

type Props = { params: Promise<{ id: string }> };
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await getFighter((await params).id)).name });

/** Totals over the games in a fighter's log. A stat an older API doesn't send stays out. */
function totals(log: LogEntry[]): StatTotals {
  const games = log.flatMap(e => e.games ?? []);
  const sum = (f: (g: (typeof games)[number]) => number | boolean | undefined) => (games.length && games.every(g => f(g) !== undefined) ? games.reduce((a, g) => a + Number(f(g)), 0) : null);
  return { games: games.length, sets: log.length, games_won: games.filter(g => g.win).length, kos: sum(g => g.kos), ko_assists: sum(g => g.ko_assists), sds: sum(g => g.sds), team_kills: sum(g => g.team_kills),
    stocks_lost: sum(g => g.stocks_lost), stocks_left: sum(g => g.stocks_left), damage_dealt: sum(g => g.damage), damage_taken: sum(g => g.damage_taken), spike_kos: sum(g => g.spike_kos), item_kos: sum(g => g.item_kos) };
}

export default async function FighterPage({ params }: Props) {
  const f = await getFighter((await params).id);
  const [all, rows, sets, team] = await Promise.all([
    getFighters(f.season_id), getStandings(f.season_id), getSchedule(f.season_id), f.cpu_team_id ? getTeam(f.cpu_team_id) : null,
  ]);
  const managed = await isManaged(f.season_id), own = managed && team && await ownerOf(f.season_id, team.id);
  const teams = teamMap(rows);
  const rank = all.findIndex(x => x.id === f.id) + 1;
  const partners = team?.fighters.filter(x => x.id !== f.id) ?? [];
  const alone = team?.fighters.length === 1, record = alone ? teams.get(team.id) : undefined; // a season without teams
  const chem = team?.fighters.find(x => x.id === f.id)?.chemistry;
  const homeStages = team?.homePool.filter(s => alone || s.source_fighter_id === f.id) ?? [];
  const upcoming = team?.schedule.filter(s => s.status !== 'complete' && s.status !== 'void') ?? [];
  const t = { ...totals(f.log), season_points: f.seasonPoints }, games = t.games ?? 0, per = (k: Parameters<typeof perGame>[1]) => show(k, perGame(t, k));
  return (
    <div className="page">
      <Link className="back" href="/fighters">‹ Fighters</Link>
      <div className="teamhead" style={{ ['--team' as string]: team?.colors.primary }}>
        <div>{alone ? `${team.conference} · ${team.division}` : team ? <Link href={`/teams/${team.id}`}>{team.name}</Link> : 'No team'}
          <h1>{f.name}</h1>{f.character !== f.name && <p className="muted">{f.character}</p>}<div className="row"><span className="pill">CPU level {f.level}</span>{f.age && <span className="pill">Getting old: starts every stock at {f.age}%</span>}{f.injury && <span className="pill">Injured: starts every stock of the next match at {f.injury}%</span>}{record && <><span className="pill">{record.wins}–{record.losses}</span><span className="pill">No. {record.divisionRank} in {team!.division}</span></>}{chem && <span className="pill">{CHEMISTRY[chem.state]}</span>}{own && <><Link className="pill" href={managePath(own.league_id)}>Week plan</Link><Link className="pill" href={`${managePath(own.league_id)}?tab=matches`}>Match choices</Link></>}</div></div>
        {renderPath(f) ? <Render f={f} size="l" /> : <Mark slug={f.slug} game={f.game} size="l" />}
      </div>
      <br />
      <div className="grid">
        <Stat label="Season points" value={pts(f.seasonPoints)} note={f.log.length ? `Rank ${rank} of ${all.length}` : 'No matches played yet'} />
        <Stat label="Points per game" value={per('points')} note={games ? `${count(games, 'game')} in ${count(f.log.length, 'match', 'matches')}` : undefined} />
        <Stat label="KOs per game" value={per('kos')} note={games ? `${per('sds')} self-destructs${alone ? '' : ` · ${per('team_kills')} team kills`}` : undefined} />
        <Stat label="Damage per game" value={per('damage_dealt')} note={t.damage_taken === null ? undefined : `${per('damage_taken')} taken`} />
        <Stat label="Games won" value={per('win_rate')} note={games ? `${t.games_won} of ${games}` : undefined} />
        {f.koMost && <div className="card stat"><small>Knocks out most</small><span className="big"><Link href={`/fighters/${f.koMost.id}`}>{f.koMost.name}</Link></span><small>{count(f.koMost.times, 'time')}</small></div>}
        {f.koBy && <div className="card stat"><small>Knocked out most by</small><span className="big"><Link href={`/fighters/${f.koBy.id}`}>{f.koBy.name}</Link></span><small>{count(f.koBy.times, 'time')}</small></div>}
        {!alone && <div className="card"><small className="label">{partners.length > 1 ? 'Partners' : 'Partner'}</small>{partners.length ? partners.map(x => <p key={x.id}><FighterLink f={x} /></p>) : <p>None</p>}</div>}
        {alone && <div className="card"><small className="label">Items</small>{team.items.length ? <Things kind="item" names={team.items.map(i => i.name)} game={f.game} /> : <p>None</p>}{AUTH_ON && !managed && <Link href={`/teams/${team.id}/items`}>Item votes &amp; waivers ›</Link>}</div>}
        {alone && team.rivals.length > 0 && <div className="card"><small className="label">Rivals</small>{team.rivals.map(x => <p key={x.rival_team_id + x.declared_week}><Link href={`/teams/${x.rival_team_id}`}>{x.name}</Link> <span className="muted">since week {x.declared_week}</span></p>)}</div>}
        <div className="card"><small className="label">Home stages for {f.name}</small>{homeStages.length ? <StageNames names={homeStages.map(s => s.name)} game={f.game} /> : <p>None</p>}{alone && <Songs songs={homeStages.flatMap(s => s.songs ?? [])} />}</div>
      </div>
      {alone && upcoming.length > 0 && <><Section title="Upcoming" /><div className="grid">{upcoming.map(s => <SetCard key={s.id} s={s} teams={teams} showDay />)}</div></>}
      <Section title="Game log, per game" />
      {f.log.length ? (
        <GameLog game={f.game} alone={alone} rows={f.log.toReversed().map(e => {
          const s = sets.find(x => x.id === e.set_id);
          // A traded fighter's side in an old match is not in this response, so show both teams.
          return { entry: e, week: s ? setLabel(s).replace('Week ', '') : String(e.week), match: s ? `${teams.get(s.away_team_id)?.short_name} at ${teams.get(s.home_team_id)?.short_name}` : 'View match' };
        })} />
      ) : <p className="notice">{f.name} hasn’t played this season.</p>}
    </div>
  );
}
