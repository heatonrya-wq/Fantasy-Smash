import type { Metadata } from 'next';
import { ColHead } from '../../../components/tip';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import type { LeagueMessage } from '../../../lib/types';
import { DraftRoom } from '../../../components/draft-room';
import { Invite, JoinLeagueForm, LeagueSettings, RemoveTeam, StartDraft } from '../../../components/league-forms';
import { DraftChat, DraftStage } from '../../../components/draft-voices';
import { LiveDraft } from '../../../components/live-draft';
import '../../draft-stage.css';
import '../../messages.css';
import { LivePoints, LiveScores, LiveStarters } from '../../../components/live-scores';
import { FantasyLink, FighterLink, PageHead, Section } from '../../../components/ui';
import { currentSeason, getDraft, getDraftQueue, getFighters, getLeague, getMatchups, getOwners, getStandings, need, send, viewer } from '../../../lib/api';
import { etDay, etTime, LEAGUE_STATUS, pts } from '../../../lib/format';
import { perGame } from '../../../lib/stats';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ week?: string | string[] }> };
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await getLeague((await params).id)).name });

export default async function LeaguePage({ params, searchParams }: Props) {
  const l = await getLeague((await params).id);
  const playoffWeeks = l.playoff_teams === 0 ? 0 : l.playoff_teams === 2 ? 1 : 2;
  const weeks = Array.from({ length: l.regular_weeks + playoffWeeks }, (_, i) => i + 1);
  const asked = Number((await searchParams).week);
  const week = weeks.includes(asked) ? asked : Math.min(l.currentWeek, weeks.length);
  const [matchups, draft, fighters, me, season] = await Promise.all([getMatchups(l.id, week), getDraft(l.id), getFighters(l.season_id), viewer(), currentSeason()]);
  const owners = l.manager && l.status !== 'forming' && l.status !== 'drafting' ? await getOwners(l.season_id) : null, cpuNames = owners && new Map((await getStandings(l.season_id)).map(t => [t.id, t.name]));
  const mine = me?.teams.find(t => t.league_id === l.id);
  const commissioner = me?.id === l.commissioner_id;
  const forming = l.status === 'forming';
  const teams = new Map(l.teams.map(t => [t.id, t]));
  const byId = new Map(fighters.map(f => [f.id, f]));
  const upcoming = week > l.currentWeek;
  const drafted = l.status !== 'forming' && l.status !== 'drafting';
  const onClock = draft?.status === 'live' ? draft.picks.find(p => p.pick_number === draft.current_pick) : undefined;
  const talk = `/v1/leagues/${l.id}/messages`, messages = onClock && l.manager ? await need<LeagueMessage[]>(talk) : [];
  async function say(body: string) {
    'use server';
    const r = await send('POST', talk, { body });
    if (!r.error) revalidatePath(`/leagues/${l.id}`);
    return r.error ?? null;
  }
  const board = draft && (<>
        <Section title="Draft board"><span className="small muted">Snake draft</span></Section>
        <div className="table-wrap"><table>
          <thead><tr><th>Fighter</th><th>Team</th><th className="n">Round</th><th className="n">Pick</th></tr></thead>
          <tbody>{draft.picks.map(p => {
            const f = p.fighter_id ? byId.get(p.fighter_id) : undefined;
            return <tr key={p.id}><td>{f ? <FighterLink f={f} /> : 'Not picked yet'}{p.autopicked && !p.character && <> <span className="pill">Auto</span></>}</td><td>{p.team_name}</td><td className="n">{p.round}</td><td className="n">{p.pick_number}</td></tr>;
          })}</tbody>
        </table></div></>);
  // Owners can line up a queue before the draft, and pick during it.
  const drafting = mine && (forming || onClock) ? mine : null;
  const [queue, cpuTeams] = drafting ? await Promise.all([getDraftQueue(drafting.id), getStandings(l.season_id)]) : [[], []];
  const taken = Object.fromEntries((draft?.picks ?? []).filter(p => p.fighter_id).map(p => [p.fighter_id, { id: p.fantasy_team_id, name: p.team_name }]));
  const pool = fighters.map(f => ({ id: f.id, name: f.name, slug: f.slug, game: f.game, picture_url: f.picture_url, level: f.level, teamId: f.cpu_team_id, points: perGame(f, 'points') }));
  // One place on the page before and during the draft, so what is open in it stays when the draft starts. CSS puts it last until then.
  const room = drafting && <DraftRoom leagueId={l.id} teamId={drafting.id} seasonId={l.season_id} myTurn={onClock?.fantasy_team_id === drafting.id} fighters={pool}
    teams={Object.fromEntries(cpuTeams.map(t => [t.id, t.name]))} taken={taken} queue={queue} />;
  return (
    <div className="page">
      <Link className="back" href="/leagues">‹ Leagues</Link>
      <PageHead title={l.name}>{mine && drafted && <Link className="pill" href={`/leagues/${l.id}/${l.manager ? 'manage' : 'roster'}`}>{l.manager ? 'Manage teams' : 'Manage roster'}</Link>}<Link className="pill" href={`/leagues/${l.id}/chat`}>League chat</Link><span className="small muted">{LEAGUE_STATUS[l.status]} · {l.manager ? `${l.teams.length} owners · ${l.roster_size} fighters each` : `${l.teams.length} teams · ${l.roster_size} rostered, ${l.starters} starting`}</span></PageHead>
      {forming && <p className="notice">{l.draft_at ? `Draft: ${etDay(l.draft_at)}, ${etTime(l.draft_at)}` : 'No draft time yet.'}</p>}
      {forming && commissioner && (<>
        {l.invite_code && <Invite code={l.invite_code} />}
        {l.teams.length > 1 || l.manager ? <p className="row actions"><StartDraft leagueId={l.id} teams={l.teams.length} manager={!!l.manager} /></p> : <p className="small muted">The draft needs one more team.</p>}
        <LeagueSettings league={l} />
      </>)}
      {forming && me && !mine && l.teams.length < l.max_teams && <JoinLeagueForm leagueId={l.id} ask={l.manager && !(me.isAdmin && (!me.adminParts || me.adminParts.includes('season')))} />}
      {draft && onClock && (() => {
        const clock = <LiveDraft computer={!!onClock.character} pick={draft.current_pick} total={draft.picks.length} round={onClock.round} team={onClock.team_name}
          owner={teams.get(onClock.fantasy_team_id)?.handle ?? ''} secondsLeft={draft.secondsLeft ?? 0} stopped={!!season?.test_now && season.id === l.season_id && !draft.real_time} />;
        return l.manager ? <DraftStage draft={draft} messages={messages} fighter={f => byId.get(f)?.name ?? ''} clock={clock} /> : clock;
      })()}
      {owners && cpuNames && <div className="table-wrap"><table>
        <thead><tr><th>Owner</th><th>Teams</th><th className="n"><ColHead tip="Matches won and lost by all their teams.">W–L</ColHead></th><th className="n"><ColHead tip="Fantasy points of all their fighters. They break ties.">Points</ColHead></th></tr></thead>
        <tbody>{owners.map(o => <tr key={o.id}><td><b>{o.name}</b>{o.computer && <> <span className="pill">AI</span></>}{me?.isAdmin && o.id !== mine?.id && <> <Link className="small" href={`/leagues/${l.id}/manage?owner=${o.id}`}>Step in</Link></>}</td>
          <td>{o.teams.map((t, i) => <span key={t}>{i > 0 && ', '}<Link href={`/teams/${t}`}>{cpuNames.get(t)}</Link></span>)}</td><td className="n"><b>{o.wins}–{o.losses}</b></td><td className="n">{pts(o.points)}</td></tr>)}</tbody>
      </table></div>}
      {!owners && <div className={`draft-place${forming ? ' last' : ''}${drafting && onClock?.fantasy_team_id === drafting.id ? ' turn' : ''}`}>{room}{l.manager && draft && onClock ? <DraftChat draft={draft} messages={messages} post={mine ? say : null} /> : null}<div className="rest">
      {!drafted && board}
      {/* While AI owners and people draft, the board names everybody, and there is no record yet. */}
      {!(l.manager && l.status === 'drafting') && <><div className="table-wrap"><table>
        <thead><tr><th>Team</th><th>Owner</th><th className="n"><ColHead tip="Wins, losses and ties in head-to-head weeks.">W–L–T</ColHead></th><th className="n"><ColHead tip="Fantasy points their starters scored.">For</ColHead></th><th className="n"><ColHead tip="Fantasy points scored against them.">Against</ColHead></th>{forming && mine && <th aria-label="Actions" />}</tr></thead>
        <tbody>{l.standings.map((r, i) => (
          <tr key={r.id} className={i + 1 === l.playoff_teams ? 'cut' : ''}><td><FantasyLink t={{ id: r.id, name: teams.get(r.id)?.name ?? '' }} /></td><td>{teams.get(r.id)?.handle}</td>
            <td className="n"><b>{r.wins}–{r.losses}–{r.ties}</b></td><td className="n">{pts(r.pointsFor)}</td><td className="n">{pts(r.pointsAgainst)}</td>
            {forming && mine && <td className="n">{r.id !== mine.id ? commissioner && <RemoveTeam leagueId={l.id} team={{ id: r.id, name: teams.get(r.id)?.name ?? '' }} /> : !commissioner && <RemoveTeam leagueId={l.id} team={mine} own />}</td>}</tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">{l.playoff_teams ? `The top ${l.playoff_teams} teams make the playoffs.` : 'No playoffs: the best record wins.'}</p></>}
      </div></div>}

      {drafted && owners && board}
      {drafted && !owners && (<>
      <Section title="Matchups" />
      <nav className="seg weeks" aria-label="Week">
        <span className="muted">Week</span>
        {weeks.map(w => <Link key={w} href={`/leagues/${l.id}?week=${w}`} aria-label={`Week ${w}`} aria-current={w === week ? 'page' : undefined}>{w}</Link>)}
      </nav>
      {matchups.length ? (<LiveScores>
        <div className="grid">{matchups.map(m => (
          <div key={m.id} className="card">
            <div className="row small muted"><span>{m.kind === 'playoff' ? 'Playoffs' : `Week ${m.week_number}`}</span><span className="pill" style={{ marginLeft: 'auto' }}>{upcoming ? 'Upcoming' : m.live ? 'In progress' : 'Final'}</span></div>
            {([[m.home_team_id, m.home_name, m.home_points, m.home_starters], [m.away_team_id, m.away_name, m.away_points, m.away_starters]] as const).map(([team, name, points, starters = []]) => (<div key={team}>
              <p className="row"><FantasyLink t={{ id: team, name }} /><span className="row" style={{ marginLeft: 'auto' }}><LivePoints week={week} fighters={starters.map(f => f.id)} />{!upcoming && <b>{pts(points)}</b>}</span></p>
              <LiveStarters week={week} fighters={starters} />
            </div>))}
          </div>
        ))}</div>
      </LiveScores>) : <p className="notice">No matchups this week.</p>}
      {board}</>)}
    </div>
  );
}
