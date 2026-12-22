import Link from 'next/link';
import { LinkTip } from '../../../components/tip';
import { notFound } from 'next/navigation';
import { DraftEditor, LeagueSettingsForm, LeagueTeams, LineupCard, MatchupLine, Rosters } from '../../../components/admin-leagues';
import { DraftControls, LeagueChat, LeagueDoor, Moves, NewLeague, PointsLine, VoteCard } from '../../../components/admin-step-in';
import { AllTeams, AnnouncementForm, DivisionsForm, LevelTools, NewSeason, People, Presets, ResultForm, ScoringForm, SeasonForm, SeasonSwitches, SettingsForm, TestPanel } from '../../../components/admin-tools';
import { GuidePanel, NewGuided } from '../../../components/guide-panel';
import { NewRun, RunPanel } from '../../../components/run-panel';
import { HeadlinerEditor, AddMatch, FighterList, MatchEditor, MatchRulesForm, RulesForm, TeamForm, UndoButton } from '../../../components/admin-forms';
import { SummonsForm } from '../../../components/admin-summons';
import { AdminFrame, Picker } from '../../../components/admin-frame';
import { SeasonList } from '../../../components/season-list';
import { Section } from '../../../components/ui';
import { findUsers, getAdminLeagues, getAnnouncement, getCanRun, getChanges, getEditor, getGuide, getLeagueEditor, getRun, getSchedule, getSeasonRows, getSeasons, getSet, getShapes, getTest, getTools, getVotes, currentSeason, requireSeason } from '../../../lib/api';
import { isAdminPage } from '../../../lib/admin-pages';
import { describeChange } from '../../../lib/changes';
import { CHEMISTRY, etDay, etTime, LEAGUE_STATUS, roundLabel, statusLabel } from '../../../lib/format';
import { SUMMONS } from '../../../lib/summons';
import { signedIn } from '../../../lib/signed-in';

export const metadata = { title: 'Admin' };

type Props = { params: Promise<{ section?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Admin({ params, searchParams }: Props) {
  const section = (await params).section?.join('/') ?? '';
  const me = await signedIn(`/admin${section && `/${section}`}`);
  if (!me.isAdmin || section === 'runner' || !isAdminPage(section)) notFound();
  const query = await searchParams, one = (k: string) => (typeof query[k] === 'string' ? query[k] : undefined);
  if (section === 'seasons') { // on its own, so it opens whatever happened to the other seasons
    const [rows, shown] = [await getSeasonRows(), await currentSeason()], on = rows.find(s => s.id === one('season')) ?? rows.find(s => s.id === shown?.id) ?? rows[0];
    return <AdminFrame page={section} seasonId={on?.id ?? ''} seasons={[]}><SeasonList seasons={rows} shown={shown?.id ?? null} open={one('delete') ?? null} /></AdminFrame>;
  }
  const current = await requireSeason();
  const seasons = await getSeasons();
  const seasonId = seasons.find(s => s.id === one('season'))?.id ?? current.id;
  const to = (s: string, more = '') => `/admin${s && `/${s}`}?season=${seasonId}${more}`;
  const [data, tools] = await Promise.all([getEditor(seasonId), getTools(seasonId)]);
  const label = (w: (typeof data.weeks)[number]) => { const regular = data.weeks.filter(x => x.phase === 'regular').length; return w.phase === 'playoffs' ? roundLabel(w.number - regular, data.weeks.length - regular) : `Week ${w.number}`; };

  return (
    <AdminFrame page={section} seasonId={seasonId} seasons={seasons.map(({ id, name, phase, test }) => ({ id, name, phase, test: Boolean(test) }))}>
      {['', 'teams', 'all-teams', 'rules', 'schedule'].includes(section) && <p className="small muted">Changes reach every match that hasn’t locked. Settings lock {data.lockMinutes} minutes before a match.</p>}
      {await body()}
    </AdminFrame>
  );

  async function newSeason() {
    const shapes = await getShapes();
    return shapes?.sources[`season:${seasonId}`] ? <NewSeason seasons={seasons} presets={tools.presets} from={seasonId} shapes={shapes} /> : <p className="notice">The site is being updated. Reload this page in a few minutes to make a season.</p>;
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
        <TeamForm key={team.id} team={team} data={{ divisions: data.divisions, stages: data.stages, items: data.items, teams: data.teams, summons: tools.summons }} pair={data.fighters.filter(f => f.teamId === team.id)} partners={tools.partners[team.id]!} chemistry={{ matches: tools.chemistry[team.id]!.matches, state: CHEMISTRY[tools.chemistry[team.id]!.state].toLowerCase() }} />
      </>);
    }
    if (section === 'all-teams') return <><LevelTools seasonId={seasonId} limits={data.limits} range={tools.levelRange} /><AllTeams key={seasonId} data={data} tools={tools} /></>;
    if (section === 'rules') {
      return (<>
        <RulesForm key={seasonId} seasonId={seasonId} rules={data.rules} limits={data.limits} />
        <Section title="Playoffs, chemistry, voting and the show" /><SettingsForm key={`s${seasonId}`} seasonId={seasonId} settings={tools.settings} groups={['Matches', 'Playoffs', 'Chemistry', 'Voting', 'Show']} />
        <Section title="Fantasy points" /><ScoringForm key={`p${seasonId}`} seasonId={seasonId} scoring={tools.scoring} />
      </>);
    }
    if (section === 'votes') {
      const { windows } = await getVotes(seasonId);
      return (<>
        <p className="small muted">Votes whose result can still change something. You see how many shares each choice has, but not who voted for it. Setting a result on a locked match locks it again with that result.</p>
        {windows.length ? windows.map(v => <VoteCard key={v.id} v={v} />) : <p className="notice">No votes are open or waiting to be used.</p>}
      </>);
    }
    if (section === 'season') {
      return (<>
        <SeasonSwitches season={data.season} />
        <Section title="Name and calendar" /><SeasonForm key={seasonId} data={data} tools={tools} />
        <Section title="Divisions" /><DivisionsForm key={`d${seasonId}`} data={data} tools={tools} />
        {tools.summons && <><Section title={tools.summons.kinds.map(k => SUMMONS[k.kind].many).join(' and ')} /><SummonsForm key={`p${seasonId}`} seasonId={seasonId} summons={tools.summons} /></>}
        <Section title="Presets" /><Presets seasonId={seasonId} presets={tools.presets} />
        <Section title="New season" />{await newSeason()}
      </>);
    }
    if (section === 'test') {
      const tests = seasons.filter(s => s.test);
      if (data.season.testNow) {
        const [test, run] = await Promise.all([getTest(seasonId), getRun(seasonId)]), viewing = current.id === seasonId;
        if (run) return <RunPanel key={seasonId} seasonId={seasonId} initial={run} viewing={viewing} />;
        return test.guided ? <GuidePanel key={seasonId} seasonId={seasonId} initial={await getGuide(seasonId)} viewing={viewing} /> : <TestPanel key={seasonId} seasonId={seasonId} test={test} viewing={viewing} />;
      }
      return (<>
        <p>A test season has its own clock. You jump it to the next vote, match, draft pick or week end, and matches get made-up results, so you can run through a whole season in minutes. Real seasons can’t be jumped.</p>
        {tests.length > 0 && <p>{tests.map(s => <Link key={s.id} className="btn" href={`/admin/test?season=${s.id}`}>Open {s.name}</Link>)}</p>}
        <Section title="Automatic season" /><p>Up to 500 leagues play a whole season by themselves. Every owner drafts, votes, trades and sets lineups through the real site, and you get a report at the end.</p><NewRun seasons={seasons.filter(s => !s.test)} from={seasonId} canRun={await getCanRun()} />
        <Section title="Guided run-through" /><p>Several leagues play a whole season while a guide says what is happening and why. You can let it play by itself, stop it anywhere, and change votes, matches and what owners do.</p><NewGuided fromSeason={seasonId} />
        <Section title="Empty test season" />{await newSeason()}
      </>);
    }
    if (section === 'people') {
      const q = one('q') ?? '', { users, changes } = await findUsers(q);
      return <><AnnouncementForm now={await getAnnouncement()} /><Section title="Accounts" /><People users={users} changes={changes} me={me.id} query={q} seasonId={seasonId} /></>;
    }
    if (section === 'leagues') {
      const list = await getAdminLeagues(seasonId), chosen = list.find(l => l.id === one('league'));
      const settings = <><Section title="Rules for new leagues" /><SettingsForm key={seasonId} seasonId={seasonId} settings={tools.settings} groups={['Fantasy', 'League sizes']} /></>;
      const rows = list.length ? (
        <div className="table-wrap"><table><thead><tr><th>League</th><th>Commissioner</th><th className="n">Teams</th><th>Status</th></tr></thead>
          <tbody>{list.map(l => <tr key={l.id}><td><Link href={to('leagues', `&league=${l.id}`)}>{l.name}</Link></td><td>{l.commissioner}</td><td className="n">{l.teams} of {l.maxTeams}</td><td>{LEAGUE_STATUS[l.status]}</td></tr>)}</tbody></table></div>
      ) : <p className="notice">No leagues this season yet.</p>;
      if (!chosen) return <>{rows}{['setup', 'drafting'].includes(data.season.phase) && <><Section title="New league" /><NewLeague key={`n${seasonId}`} seasonId={seasonId} /></>}{settings}</>;
      const wanted = data.weeks.find(w => String(w.number) === one('week'))?.number, league = await getLeagueEditor(chosen.id, wanted), drafted = !['forming', 'drafting'].includes(league.status);
      const fighters = data.fighters.map(f => ({ id: f.id, name: f.name })), names = Object.fromEntries(fighters.map(f => [f.id, f.name])), key = `${league.id} ${league.week}`;
      return (<>
        <Link className="back" href={to('leagues')}>‹ All leagues</Link>
        <Section title={league.settings.name} /><LeagueSettingsForm key={league.id} league={league} />
        <Section title="Teams" /><LeagueTeams key={`t${league.id}`} league={league} />
        {(league.draft || league.status === 'forming') && <Section title="Draft" />}{league.draft && <DraftEditor key={`d${league.id}`} league={league} fighters={fighters} />}
        {['setup', 'drafting'].includes(data.season.phase) && <DraftControls key={`c${league.id} ${league.teams.map(t => t.id)} ${league.draft?.currentPick}`} league={league} fighters={fighters} />}
        {drafted && (<>
          <Section title="Rosters" /><Rosters key={`r${league.id}`} league={league} fighters={fighters} />
          <Section title="Lineups and matchups" />
          <nav className="seg weeks" aria-label="Week">{data.weeks.map(w => <Link key={w.number} aria-current={w.number === league.week ? 'page' : undefined} href={to('leagues', `&league=${league.id}&week=${w.number}`)}>{w.number}</Link>)}</nav>
          <p className="small muted">Changes to a finished week score it again.</p>
          <div className="grid">{league.teams.map(t => <LineupCard key={`${key} ${t.id}`} t={t} week={league.week} starters={league.settings.starters} names={names} />)}</div>
          {league.matchups.length > 0 && <div className="table-wrap"><table className="bulk"><thead><tr><th>Team</th><th>Team</th><th className="n">Points</th><th aria-label="Save" /></tr></thead><tbody>{league.matchups.map(m => <MatchupLine key={m.id} m={m} teams={league.teams} />)}</tbody></table></div>}
          <Section title="Extra points" /><p className="small muted">Added to what a team’s starters score in {label(data.weeks.find(w => w.number === league.week)!)}. Below zero takes points away.</p>
          {league.teams.map(t => <PointsLine key={`${key} p ${t.id}`} t={t} week={league.week} />)}
          <Section title="Trades and waivers" /><Moves key={`m${league.id}`} league={league} fighters={fighters} />
        </>)}
        <Section title="Chat" /><LeagueChat key={`h${league.id}`} league={league} />
        <Section title="Invites and deleting" /><LeagueDoor key={`i${league.id}`} league={league} />
      </>);
    }
    if (section === 'schedule' && one('result')) {
      const s = await getSet(one('result')!);
      return (<>
        <Link className="back" href={to('schedule', `&week=${s.week}`)}>‹ {s.week > data.weeks.filter(w => w.phase === 'regular').length ? 'Playoffs' : `Week ${s.week}`}</Link>
        <Section title={`${s.away_name} at ${s.home_name}`}><span className="small muted">{etDay(s.scheduled_at)}, {etTime(s.scheduled_at)}</span></Section>
        <p className="small muted">Saving works out standings, seeds, fighter points and fantasy results again, including weeks that are already final.</p>
        <ResultForm key={s.id} s={s} names={Object.fromEntries(data.fighters.map(f => [f.id, f.name]))} />
      </>);
    }
    if (section === 'schedule') {
      const open = data.weeks.find(w => !w.final)?.number ?? data.weeks.at(-1)!.number;
      const week = data.weeks.find(w => String(w.number) === one('week')) ?? data.weeks.find(w => w.number === (seasonId === current.id ? Math.max(open, current.currentWeek) : open))!;
      const sets = (await getSchedule(seasonId)).filter(s => s.week === week.number);
      return (<>
        <nav className="seg weeks" aria-label="Week">{data.weeks.map(w => <Link key={w.number} aria-current={w.number === week.number ? 'page' : undefined} href={to('schedule', `&week=${w.number}`)}>{label(w)}</Link>)}</nav>
        <HeadlinerEditor key={seasonId + ':' + week.number} season={seasonId} week={week.number} sets={sets} holidays={data.holidays?.map(h => ({ ...h, href: to('schedule', `&week=${h.week}`) }))} />
        <AddMatch seasonId={seasonId} teams={data.teams} />
        {sets.length ? sets.map(s => (
          <details key={s.id} className="card match">
            <summary><b><LinkTip kind="team" id={s.away_team_id}>{s.away_name}</LinkTip> at <LinkTip kind="team" id={s.home_team_id}>{s.home_name}</LinkTip></b> <span className="muted">{etDay(s.scheduled_at)}, {etTime(s.scheduled_at)}</span> <span className="pill">{statusLabel(s.status)}</span></summary>
            <MatchEditor s={s} teams={data.teams} final={week.final} />
            {['scheduled', 'voting', 'locked'].includes(s.status) && <MatchRulesForm s={s} data={{ stages: data.stages, items: data.items, limits: data.limits, teams: data.teams, summons: tools.summons }} />}
            {!['live', 'void'].includes(s.status) && s.kind !== 'exhibition' && <p><Link href={to('schedule', `&result=${s.id}`)}>{s.status === 'complete' ? 'Correct the result' : 'Enter a result without playing'}</Link></p>}
          </details>
        )) : <p className="notice">No matches this week yet.</p>}
      </>);
    }
    const changes = await getChanges(seasonId);
    if (!changes.length) return <p className="notice">Nothing has been changed yet.</p>;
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
