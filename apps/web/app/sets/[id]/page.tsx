import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { Render } from '../../../components/art';
import { edgeText, matchups } from '../../../../api/src/domain/traitTypes';
import { StageName } from '../../../components/stages';
import { Things } from '../../../components/things';
import { ColHead, LinkTip, MatchPointsCard, Tip, Word } from '../../../components/tip';
import { TraitName } from '../../../components/trait-card';
import { Dot, FighterLink, Section, TeamLink, teamMap } from '../../../components/ui';
import { currentSeason, getFighters, getItems, getSet, getStages, getStandings, getOwnerWeek, getTeam, isManaged, isMock, myOwner } from '../../../lib/api';
import { clock, etDay, etTime, played, pts, setLabel, specialName, statusLabel } from '../../../lib/format';
import { MatchChoices } from '../../../components/manage-teams';
import { byKind } from '../../../lib/summons';
import { payText } from '../../../lib/traits';
import type { StockEvent } from '../../../lib/types';

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await getSet((await params).id);
  return { title: `${s.away_name} at ${s.home_name}` };
}

export default async function SetPage({ params }: Props) {
  const s = await getSet((await params).id);
  const [fighters, rows, home, away, season] = await Promise.all([
    getFighters(s.season_id), getStandings(s.season_id), getTeam(s.home_team_id), getTeam(s.away_team_id), currentSeason(),
  ]);
  // An owner makes their choices for the match here too. Nobody else sees them, or that there are any.
  const own = !played(s) && s.kind !== 'exhibition' && s.status !== 'void' && await isManaged(s.season_id) ? await myOwner(s.season_id) : null, as = own && { owner: own.id, stepIn: false };
  const mine = as && s.week ? await getOwnerWeek(as, s.week).catch(() => null) : null, choices = mine?.plan ? mine.matches.filter(m => m.id === s.id) : [];
  const teams = teamMap(rows);
  const byId = new Map(fighters.map(f => [f.id, f]));
  // Locked settings record who actually played. Before that, show the current pairs.
  const homeIds = s.settings?.home_fighters ?? home.fighters.map(f => f.id);
  const awayIds = s.settings?.away_fighters ?? away.fighters.map(f => f.id);
  const order = [...awayIds, ...homeIds], alone = homeIds.length < 2 && awayIds.length < 2; // one against one

  const name = (id: string | null) => (id && byId.get(id)?.name) || 'Unknown';
  const color = (id: string) => teams.get(homeIds.includes(id) ? s.home_team_id : s.away_team_id)?.colors.primary;
  const items = s.settings && season ? (await getItems(season.game_id)).filter(i => s.settings!.item_ids.includes(i.id)) : home.items;
  const fixed = Object.entries(s.overrides.stages ?? {}), stages = fixed.length && season ? await getStages(season.game_id) : [];
  const done = s.status === 'complete', level = (f: string) => (s.settings?.traits?.[f]?.pay?.levels ? s.settings.fighter_mods[f]?.effectiveLevel : undefined) ?? s.overrides.fighters?.[f]?.level ?? byId.get(f)?.level;
  const game = byId.get(order[0]!)?.game;
  // What each team has in this match, once it is locked, and until then what it has now.
  const summons = byKind(s.summons).map(k => <div key={k.kind} className="card"><small className="label">{k.label}</small>
    {([['away', away], ['home', home]] as const).map(([which, t]) => <div key={which}><p>{t.name}</p><Things kind={k.kind} names={s.summons!.filter(x => x.kind === k.kind && x.owner === which).map(x => x.name)} game={game} /></div>)}</div>);

  const held = s.settings?.traits ?? {}, edges = new Map(matchups([awayIds, homeIds].map(ids => ids.flatMap(f => (held[f]?.type ? [{ fighter: f, type: held[f]!.type }] : [])))).flat().map(m => [m.fighter, edgeText({ over: m.over.map(name), under: m.under.map(name) })]));
  const traits = Object.keys(s.settings?.traits ?? {}).length > 0 && ([['away', away, awayIds], ['home', home, homeIds]] as const).map(([which, t, ids]) => <div key={which} className="card"><small className="label">{t.name}</small>
    {ids.map(f => { const x = s.settings!.traits![f]; return <div key={f} className="held"><p>{name(f)}: {x ? <b><TraitName id={x.id} name={x.name} type={x.type} level={x.level} /></b> : 'no traits'}</p>
      {edges.get(f) && <p><b>{edges.get(f)}</b></p>}
      {!!x?.extras.length && <p className="small"><span className="muted">Extra: </span>{x.extras.map((n, i) => <Fragment key={i}>{i > 0 && ', '}{x.extraIds?.[i] ? <TraitName id={x.extraIds[i]} name={n} /> : n}</Fragment>)}</p>}
      {x?.pay && <p className="small muted">{payText(x.pay, s.settings!.fighter_mods[f]?.level).join(', ')}</p>}</div>; })}</div>);

  const side = (id: string, label: string, ids: string[]) => (
    <div><small className="label">{label}</small><span className="tname"><TeamLink t={teams.get(id)!} /></span>
      <span className="pair">{!ids.length ? null : alone ? `CPU level ${level(ids[0]!)}` : ids.map(f => `${name(f)} (L${level(f)})`).join(' & ')}</span>
      <span className="bodies">{ids.map(id => byId.get(id)).map(f => f && <Render key={f.id} f={f} />)}</span></div>
  );
  const event = (e: StockEvent) => {
    const victim = <LinkTip kind="fighter" id={e.victim_fighter_id}><b>{name(e.victim_fighter_id)}</b></LinkTip>;
    const at = e.death_percent === null ? '' : ` at ${Math.round(e.death_percent)}%`;
    if (e.is_sd) return <>{victim} self-destructed{at}</>;
    if (!e.killer_fighter_id) return <>{victim} lost a stock{at}</>;
    return <><LinkTip kind="fighter" id={e.killer_fighter_id}><b>{name(e.killer_fighter_id)}</b></LinkTip> {e.is_team_kill ? 'team-killed' : 'KO’d'} {victim}{at}{e.is_spike && ' with a spike'}</>;
  };

  return (
    <div className="page">
      <Link className="back" href={`/schedule?week=${s.kind === 'exhibition' ? 'practice' : s.week}`}>‹ {s.kind === 'exhibition' ? 'Practice matches' : 'Schedule'}</Link>
      <div className="card">
        {specialName(s.headliner) && <b className="special-name">{specialName(s.headliner)}</b>}
        <div className="sec" style={{ marginTop: 0 }}><h1 style={{ fontSize: 22 }}>{setLabel(s)}</h1>
          <span className="small muted">{etDay(s.scheduled_at)} · {etTime(s.scheduled_at)} · best of {s.best_of}{s.status === 'live' && <> · <Link href="/live">Watch live</Link></>}</span></div>
        <div className="versus">
          {side(s.away_team_id, 'AWAY', awayIds)}
          <div style={{ textAlign: 'center' }}><span className="score-big">{played(s) ? `${s.away_games_won}–${s.home_games_won}` : 'VS'}</span>
            <span className={`pill ${s.status === 'live' ? 'red' : ''}`}>{statusLabel(s.status)}</span></div>
          {side(s.home_team_id, 'HOME', homeIds)}
        </div>
        {isMock(s) && <p style={{ textAlign: 'center', marginBottom: 0 }}><span className="pill mock">Simulated result</span></p>}
      </div>

      {choices.length > 0 && <><Section title="Your choices"><Link className="small" href={`/leagues/${own!.league_id}/manage?week=${s.week}`}>Week plan ›</Link></Section>
        <div className="manage"><MatchChoices w={{ ...mine!, matches: choices }} as={as!} /></div></>}

      {!played(s) && s.status !== 'void' && (<>
        <Section title="Before the set" />
        <div className="grid">
          {s.odds && <div className="card"><small className="label">Estimated win chance</small>
            <p>{away.name} <b>{Math.round(s.odds.away * 100)}%</b></p><p>{home.name} <b>{Math.round(s.odds.home * 100)}%</b></p></div>}
          {(home.homePool.length > 0 || fixed.length > 0 || s.kind === 'playoff') && <div className="card"><small className="label">Possible stages</small>{home.homePool.map(x => <p key={x.id}><b><StageName name={x.name} game={game} /></b></p>)}{fixed.map(([n, id]) => <p key={n}>Game {n}: <b><StageName name={stages.find(x => x.id === id)?.name ?? ''} game={game} /></b></p>)}
            {s.kind === 'playoff' && <p className="muted">{away.name} hosts games 2 and 4.</p>}</div>}
          {items.length > 0 && <div className="card"><small className="label">Items</small><Things kind="item" names={items.map(i => i.name)} game={game} /></div>}
          {summons}
        </div></>)}

      {played(s) && summons.length > 0 && <><Section title="Pokémon and Assist Trophies" /><div className="grid">{summons}</div></>}

      {traits && <><Section title="Traits" /><div className="grid">{traits}</div></>}

      {done && (<>
        <Section title="Fantasy points" />
        <div className="table-wrap"><table>
          <thead><tr><th>Fighter</th><th className="n"><Word k="average" /></th><th className="n"><Word k="bonus" /></th><th className="n">Total</th></tr></thead>
          <tbody>{s.points.toSorted((a, b) => b.total - a.total).map(p => (
            <tr key={p.fighter_id}><td><Dot color={color(p.fighter_id)} /><FighterLink f={byId.get(p.fighter_id)!} /></td>
              <td className="n">{pts(p.avg_game_points)}</td><td className="n">{p.set_win_bonus ? `+${p.set_win_bonus}` : '–'}</td><td className="n"><b>{p.games?.length ? <Tip button card={<MatchPointsCard p={p} title={name(p.fighter_id)} />}>{pts(p.total)}</Tip> : pts(p.total)}</b></td></tr>
          ))}</tbody>
        </table></div></>)}

      {s.games.map(g => (
        <section key={g.id}>
          <Section title={<>Game {g.game_number}: <StageName name={g.stage} game={game} /></>}><span className="small muted">{teams.get(g.winner_team_id)?.name} won{g.duration_frames ? ` in ${clock(g.duration_frames)}` : ''}{g.song && ` · Song: ${g.song}`}</span></Section>
          <div className="table-wrap fit"><table className="stack">
            <thead><tr><th>Fighter</th><th className="n"><ColHead tip="Knockouts: opponents’ stocks they took.">KOs</ColHead></th>{!alone && <th className="n">Assists</th>}<th className="n"><Word k="sd">SDs</Word></th>{!alone && <th className="n"><Word k="tk">TKs</Word></th>}<th className="n">Stocks left</th><th className="n">Damage</th></tr></thead>
            <tbody>{order.map(id => {
              const l = g.lines.find(x => x.fighter_id === id);
              return l && <tr key={id}><td><Dot color={color(id)} /><FighterLink f={byId.get(id)!} /></td><td className="n" data-label="KOs">{l.kos}</td>{!alone && <td className="n" data-label="Assists">{l.ko_assists}</td>}<td className="n" data-label="SDs">{l.sds}</td>
                {!alone && <td className="n" data-label="TKs">{l.team_kills}</td>}<td className="n" data-label="Stocks left">{l.stocks_remaining}</td><td className="n" data-label="Damage">{Math.round(l.damage_dealt)}%</td></tr>;
            })}</tbody>
          </table></div>
          {g.events.length > 0 && <details><summary>Every stock ({g.events.length})</summary><ol className="feed">{g.events.map(e => <li key={e.id}><time>{clock(e.death_frame)}</time> {event(e)}</li>)}</ol></details>}
        </section>
      ))}
      {s.games.length > 0 && <p className="small muted">SD: self-destruct.{!alone && ' TK: team-kill.'}</p>}
    </div>
  );
}
