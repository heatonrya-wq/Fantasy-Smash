import Link from 'next/link';
import { LinkTip } from '../../../components/tip';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { DraftEditor, LeagueSettingsForm, LeagueTeams, LineupCard, MatchupLine, Rosters } from '../../../components/admin-leagues';
import { AiOwners, Asks, DraftControls, LeagueChat, LeagueDoor, Moves, NewLeague, OwnerTrades, PointsLine, VoteCard } from '../../../components/admin-step-in';
import { AllTeams, AnnouncementForm, DivisionsForm, LevelTools, NewSeason, People, Presets, ResultForm, ScoringForm, SeasonForm, SeasonSwitches, SettingsForm, TestPanel } from '../../../components/admin-tools';
import { LookForm } from '../../../components/admin-look';
import { GuidePanel, NewGuided } from '../../../components/guide-panel';
import { NewRun, RunPanel } from '../../../components/run-panel';
import { HeadlinerEditor, AddMatch, FighterList, MatchEditor, MatchRulesForm, RulesForm, TeamForm, UndoButton } from '../../../components/admin-forms';
import { SummonsForm } from '../../../components/admin-summons';
import { AdminFrame, Picker } from '../../../components/admin-frame';
import { SeasonList } from '../../../components/season-list';
import { Section } from '../../../components/ui';
import { findUsers, getAdminLeagues, getSavedAnnouncement, getCanRun, getChanges, getEditor, getGuide, getLeagueEditor, getLook, getRun, getSchedule, getSeasonRows, getSeasons, getSet, getShapes, getTest, getTools, getVotes, currentSeason } from '../../../lib/api';
import { canOpen, isAdminPage, pagesFor } from '../../../lib/admin-pages';
import { describeChange } from '../../../lib/changes';
import { CHEMISTRY, etDay, etTime, LEAGUE_STATUS, roundLabel, statusLabel } from '../../../lib/format';
import { SUMMONS } from '../../../lib/summons';
import { chemistryOn, clockOf, lengthsFor, settingValues } from '../../../lib/season-checks';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Admin' };
const UPDATING = <p className="notice">The site is being updated. Try again in a few minutes.</p>;

type Props = { params: Promise<{ section?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Admin({ params, searchParams }: Props) {
  const section = (await params).section?.join('/') ?? '';
  const me = await signedIn(`/admin${section && `/${section}`}`);
  if (!me.isAdmin || section === 'runner' || !isAdminPage(section)) notFound();
  if (!canOpen(me.adminParts, section)) redirect(`/admin/${pagesFor(me.adminParts)[0]![1][0]![0]}`);
  const query = await searchParams, one = (k: string) => (typeof query[k] === 'string' ? query[k] : undefined);
  if (section === 'seasons') { // on its own, so it opens whatever happened to the other seasons
    const [rows, shown] = [await getSeasonRows(), await currentSeason()], on = rows.find(s => s.id === one('season')) ?? rows.find(s => s.id === shown?.id) ?? rows[0];
    return <AdminFrame parts={me.adminParts} page={section} seasonId={on?.id ?? ''} seasons={[]}><SeasonList seasons={rows} shown={shown?.id ?? null} open={one('delete') ?? null} />{!rows.length && await firstSeason()}</AdminFrame>;
  }
  // Every season can be hidden, a test or deleted, and an admin still has to get in.
  const current = await currentSeason(), seasons = await getSeasons();
  const seasonId = seasons.find(s => s.id === one('season'))?.id ?? current?.id ?? seasons[0]?.id ?? '';
  const managed = seasons.find(s => s.id === seasonId)?.mode === 'manager';
  if (managed && section === 'votes') redirect(`/admin/schedule?season=${seasonId}`);
  const frame = (body: ReactNode) => <AdminFrame parts={me.adminParts} page={section} seasonId={seasonId} seasons={seasons.map(({ id, name, phase, test, mode }) => ({ id, name, phase, test: Boolean(test), managed: mode === 'manager' }))}>{body}</AdminFrame>;
  // These two are about the whole site.
  if (section === 'look') return frame(<LookForm look={await getLook()} />);
  if (section === 'people') {
    const q = one('q') ?? '', page = Math.max(1, Math.trunc(Number(one('page') ?? 1)) || 1), { users, more, changes } = await findUsers(q, page);
    return frame(<><AnnouncementForm now={await getSavedAnnouncement()} /><Section title="Accounts" /><People users={users} changes={changes} me={me.id} parts={me.adminParts} owner={me.isOwner} query={q} page={page} more={!!more} seasonId={seasonId} /></>);
  }
  if (!seasonId) return frame(<><p className="notice">There are no seasons.</p>{await firstSeason()}</>);
  const to = (s: string, more = '') => `/admin${s && `/${s}`}?season=${seasonId}${more}`;
  const [data, tools] = await Promise.all([getEditor(seasonId), getTools(seasonId)]);
  const label = (w: (typeof data.weeks)[number]) => { const regular = data.weeks.filter(x => x.phase === 'regular').length; return w.phase === 'playoffs' ? roundLabel(w.number - regular, data.weeks.length - regular) : `Week ${w.number}`; };

  return frame(await body());

  async function newSeason() {
    const shapes = await getShapes();
    return shapes?.sources[`season:${seasonId}`] ? <NewSeason seasons={seasons} presets={tools.presets} from={seasonId} shapes={shapes} /> : UPDATING;
  }

  async function firstSeason() {
    const shapes = await getShapes();
    return <><Section title="New season" />{shapes ? <NewSeason seasons={[]} presets={shapes.presets ?? []} shapes={shapes} /> : UPDATING}</>;
  }

  async function body() {
    if (section === '') {
      const teams = new Map(data.teams.map(t => [t.id, t.name]));
      const rows = [...data.fighters].sort((a, b) => teams.get(a.teamId)!.localeCompare(teams.get(b.teamId)!) || a.name.localeCompare(b.name));
      const shared = { characters: data.characters, teams: data.teams, fighters: data.fighters, limits: data.limits };
      return <FighterList key={seasonId} fighters={rows} data={shared} />;
    }
    if (section === 'teams') {
      const team = data.teams.find(t => t.id === one('team')) ?? data.teams[0]!;
      return (<>
        <Picker label="Team" value={to('teams', `&team=${team.id}`)} groups={[{ options: [...data.teams].sort((x, y) => x.name.localeCompare(y.name)).map(t => ({ href: to('teams', `&team=${t.id}`), name: t.name })) }]} />
        <TeamForm key={team.id} team={team} data={{ divisions: data.divisions, stages: data.stages, items: data.items, teams: data.teams, tools }} pair={data.fighters.filter(f => f.teamId === team.id)} partners={tools.partners[team.id]!} chemistry={{ matches: tools.chemistry[team.id]!.matches, state: CHEMISTRY[tools.chemistry[team.id]!.state].toLowerCase() }} />
      </>);
    }
    if (section === 'all-teams') return <><LevelTools seasonId={seasonId} limits={data.limits} range={tools.levelRange} /><AllTeams key={seasonId} data={data} tools={tools} /></>;
    if (section === 'rules') {
      return (<>
        <RulesForm key={seasonId} data={data} tools={tools} />
        <Section title={managed ? 'Matches, playoffs, chemistry and the show' : 'Playoffs, chemistry, voting and the show'} /><SettingsForm key={`s${seasonId}`} data={data} tools={tools} groups={['Matches', 'Playoffs', 'Chemistry', ...(managed ? [] : ['Voting']), 'Show']} />
        <Section title="Fantasy points" /><ScoringForm key={`p${seasonId}`} seasonId={seasonId} scoring={tools.scoring} />
      </>);
    }
    if (section === 'votes') {
      const { windows } = await getVotes(seasonId);
      return (<>
        {windows.length ? windows.map(v => <VoteCard key={v.id} v={v} />) : <p className="notice">No votes now.</p>}
      </>);
    }
    if (section === 'season') {
      return (<>
        <SeasonSwitches season={data.season} startsOn={tools.calendar.startsOn} />
        <Section title="Name and calendar" /><SeasonForm key={seasonId} data={data} tools={tools} />
        <Section title="Divisions" /><DivisionsForm key={`d${seasonId}`} data={data} tools={tools} />
        {tools.summons && <><Section title={tools.summons.kinds.map(k => SUMMONS[k.kind].many).join(' and ')} /><SummonsForm game={data.fighters[0]?.game} key={`p${seasonId}`} seasonId={seasonId} summons={tools.summons} /></>}
        <Section title="Presets" /><Presets seasonId={seasonId} presets={tools.presets} />
        <Section title="New season" />{await newSeason()}
      </>);
    }
    if (section === 'test') {
      const tests = seasons.filter(s => s.test);
      if (data.season.testNow) {
        const [test, run] = await Promise.all([getTest(seasonId), getRun(seasonId)]), viewing = current?.id === seasonId;
        if (run) return <RunPanel key={seasonId} seasonId={seasonId} initial={run} viewing={viewing} />;
        return test.guided ? <GuidePanel key={seasonId} seasonId={seasonId} initial={await getGuide(seasonId)} viewing={viewing} /> : <TestPanel key={seasonId} seasonId={seasonId} test={test} viewing={viewing} />;
      }
      return (<>
        {tests.length > 0 && <p>{tests.map(s => <Link key={s.id} className="btn" href={`/admin/test?season=${s.id}`}>Open {s.name}</Link>)}</p>}
        <Section title="Automatic season" /><NewRun seasons={seasons.filter(s => !s.test)} from={seasonId} canRun={await getCanRun()} />
        <Section title="Guided run-through" /><NewGuided fromSeason={seasonId} />
        <Section title="Empty test season" />{await newSeason()}
      </>);
    }
    if (section === 'leagues') {
      const room = { fighters: data.fighters.length, opens: data.weeks[0]!.startsAt, testNow: data.season.testNow };
      const list = await getAdminLeagues(seasonId), chosen = list.find(l => l.id === one('league'));
      const settings = <><Section title="Rules for new leagues" /><SettingsForm key={seasonId} data={data} tools={tools} groups={['Fantasy', 'League sizes']} /></>;
      const rows = list.length ? (
        <div className="table-wrap"><table><thead><tr><th>League</th><th>Commissioner</th><th className="n">Teams</th><th>Status</th></tr></thead>
          <tbody>{list.map(l => <tr key={l.id}><td><Link href={to('leagues', `&league=${l.id}`)}>{l.name}</Link></td><td>{l.commissioner}</td><td className="n">{l.teams} of {l.maxTeams}</td><td>{LEAGUE_STATUS[l.status]}</td></tr>)}</tbody></table></div>
      ) : <p className="notice">No leagues this season yet.</p>;
      if (!chosen) return <>{rows}{['setup', 'drafting'].includes(data.season.phase) && <><Section title="New league" /><NewLeague key={`n${seasonId}`} seasonId={seasonId} room={room} /></>}{settings}</>;
      const wanted = data.weeks.find(w => String(w.number) === one('week'))?.number, league = await getLeagueEditor(chosen.id, wanted), drafted = !['forming', 'drafting'].includes(league.status);
      const fighters = data.fighters.map(f => ({ id: f.id, name: f.name })), names = Object.fromEntries(fighters.map(f => [f.id, f.name])), key = `${league.id} ${league.week}`;
      return (<>
        <Link className="back" href={to('leagues')}>‹ All leagues</Link>
        <Section title={league.settings.name} /><LeagueSettingsForm key={league.id} league={league} room={room} />
        {league.asks.length > 0 && <><Section title="Wants to join" /><Asks key={`w${league.id} ${league.asks.length}`} league={league} /></>}
        <Section title="Teams" /><LeagueTeams key={`t${league.id}`} league={league} />
        {(league.draft || league.status === 'forming') && <Section title="Draft" />}{league.draft && <DraftEditor key={`d${league.id}`} league={league} fighters={fighters} />}
        {['setup', 'drafting'].includes(data.season.phase) && <DraftControls key={`c${league.id} ${league.teams.map(t => t.id)} ${league.draft?.currentPick}`} league={league} fighters={fighters} />}
        {drafted && (<>
          <Section title="Rosters" /><Rosters key={`r${league.id}`} league={league} fighters={fighters} />
          <Section title="Lineups and matchups" />
          <nav className="seg weeks" aria-label="Week">{data.weeks.map(w => <Link key={w.number} aria-current={w.number === league.week ? 'page' : undefined} href={to('leagues', `&league=${league.id}&week=${w.number}`)}>{w.number}</Link>)}</nav>
          <div className="grid">{league.teams.map(t => <LineupCard key={`${key} ${t.id}`} t={t} week={league.week} starters={league.settings.starters} names={names} />)}</div>
          {league.matchups.length > 0 && <div className="table-wrap fit"><table className="bulk stack"><thead><tr><th>Team</th><th>Team</th><th className="n">Points</th><th aria-label="Save" /></tr></thead><tbody>{league.matchups.map(m => <MatchupLine key={m.id} m={m} teams={league.teams} />)}</tbody></table></div>}
          <Section title={`Extra points: ${label(data.weeks.find(w => w.number === league.week)!)}`} />
          {league.teams.map(t => <PointsLine key={`${key} p ${t.id}`} t={t} week={league.week} />)}
          {league.managerTrades ? <><Section title="Trades" /><OwnerTrades key={`o${league.id}`} trades={league.managerTrades} /></> : <><Section title="Trades and waivers" /><Moves key={`m${league.id}`} league={league} fighters={fighters} /></>}
        </>)}
        {league.talk.owners.length > 0 && <><Section title="AI owners" /><AiOwners key={`a${league.id}`} league={league} /></>}
        <Section title="Chat" /><LeagueChat key={`h${league.id}`} league={league} />
        <Section title="Invites and deleting" /><LeagueDoor key={`i${league.id}`} league={league} />
      </>);
    }
    if (section === 'schedule' && one('result')) {
      const s = await getSet(one('result')!);
      return (<>
        <Link className="back" href={to('schedule', `&week=${s.week}`)}>‹ {s.week > data.weeks.filter(w => w.phase === 'regular').length ? 'Playoffs' : `Week ${s.week}`}</Link>
        <Section title={`${s.away_name} at ${s.home_name}`}><span className="small muted">{etDay(s.scheduled_at)}, {etTime(s.scheduled_at)}</span></Section>
        <ResultForm key={s.id} s={s} names={Object.fromEntries(data.fighters.map(f => [f.id, f.name]))} />
      </>);
    }
    if (section === 'schedule') {
      const open = data.weeks.find(w => !w.final)?.number ?? data.weeks.at(-1)!.number;
      const week = data.weeks.find(w => String(w.number) === one('week')) ?? data.weeks.find(w => w.number === (seasonId === current?.id ? Math.max(open, current.currentWeek) : open))!;
      const sets = (await getSchedule(seasonId)).filter(s => s.week === week.number), clock = clockOf(data), lengths = lengthsFor({ data, tools }), values = settingValues(tools), playoffItems = values['playoffRules.itemFrequencyDefault'] as string | null, own = (kind: string, key: string): number | null => (kind === 'playoff' ? values[`playoffRules.${key}`] : null);
      return (<>
        <nav className="seg weeks" aria-label="Week">{data.weeks.map(w => <Link key={w.number} aria-current={w.number === week.number ? 'page' : undefined} href={to('schedule', `&week=${w.number}`)}>{label(w)}</Link>)}</nav>
        <HeadlinerEditor key={seasonId + ':' + week.number} season={seasonId} votes={!managed} week={week.number} sets={sets} holidays={data.holidays?.map(h => ({ ...h, href: to('schedule', `&week=${h.week}`) }))} />
        <AddMatch seasonId={seasonId} teams={data.teams} clock={clock} sets={sets} />
        {sets.length ? sets.map(s => (
          <details key={s.id} className="card match">
            <summary><b><LinkTip kind="team" id={s.away_team_id}>{s.away_name}</LinkTip> at <LinkTip kind="team" id={s.home_team_id}>{s.home_name}</LinkTip></b> <span className="muted">{etDay(s.scheduled_at)}, {etTime(s.scheduled_at)}</span> <span className="pill">{statusLabel(s.status)}</span></summary>
            <MatchEditor s={s} teams={data.teams} final={week.final} clock={clock} sets={sets} />
            {['scheduled', 'voting', 'locked'].includes(s.status) && <MatchRulesForm s={s} chemistry={chemistryOn(settingValues(tools))} data={{ stages: data.stages, items: data.items, limits: data.limits, teams: data.teams, fighters: data.fighters.filter(f => f.teamId === s.home_team_id || f.teamId === s.away_team_id), summons: tools.summons }} lengths={lengths} items={(s.kind === 'playoff' && playoffItems) || data.rules.itemFrequencyDefault} handicaps={{ base: own(s.kind, 'baseHandicap') ?? data.rules.baseHandicap, home: own(s.kind, 'homeHandicap') ?? data.rules.homeHandicap }} />}
            {!['live', 'void'].includes(s.status) && s.kind !== 'exhibition' && <p><Link href={to('schedule', `&result=${s.id}`)}>{s.status === 'complete' ? 'Correct the result' : 'Enter a result without playing'}</Link></p>}
          </details>
        )) : <p className="notice">No matches this week yet.</p>}
      </>);
    }
    const changes = await getChanges(seasonId);
    if (!changes.length) return <p className="notice">No changes yet.</p>;
    const schedule = await getSchedule(seasonId), leagues = new Map((await getAdminLeagues(seasonId)).map(l => [l.id, l.name])), labels = Object.fromEntries(tools.settings.map(s => [s.key, s.label]));
    return (
      <div className="table-wrap"><table>
        <thead><tr><th>Change</th><th>By</th><th>When</th><th aria-label="Undo" /></tr></thead>
        <tbody>{changes.map(c => {
          const what = describeChange(c, data, schedule, labels, leagues, tools.summons?.kinds.flatMap(k => k.list));
          return <tr key={c.id}><td>{what}</td><td>{c.by ?? 'Script'}</td><td>{etDay(c.at)}, {etTime(c.at)}</td><td className="n">{c.undone ? <span className="muted">Undone</span> : c.canUndo && <UndoButton id={c.id} what={what} />}</td></tr>;
        })}</tbody>
      </table></div>
    );
  }
}
