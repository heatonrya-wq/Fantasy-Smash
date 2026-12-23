import Link from 'next/link';
import { renderPath } from '../lib/art';
import { stageLine, stagePath, stageSeries } from '../lib/stages';
import { etDay, setLabel } from '../lib/format';
import type { Stage, StageMine, StageSong } from '../lib/types';
import { Render } from './art';
import { PickSong, SongList, VoteSong } from './stage-songs';
import { Dot, FighterLink, Mark, Section, TeamLink, type TeamMap } from './ui';

/** Whose home stage it is: the fighter, and the team they play for. */
function Home({ h, teams }: { h: Stage['homes'][number]; teams: TeamMap }) {
  const f = h.fighter, t = h.team_id ? teams.get(h.team_id) : undefined;
  return <div>{f && (renderPath(f) ? <Render f={f} /> : <Mark slug={f.slug} game={f.game} size="l" />)}
    <div>{f && <FighterLink f={f} level={false} mark={false} />}{t && <div className="small"><TeamLink t={t} /></div>}</div></div>;
}

/** One game played here: both teams, who fought, and the stocks each side had left. Opens the match. */
function Game({ g, teams }: { g: Stage['games'][number]; teams: TeamMap }) {
  const side = (id: string, fighters: Stage['games'][number]['home']) => <span className={`side ${g.winner_team_id === id ? '' : 'lost'}`}>
    <Dot color={teams.get(id)?.colors.primary} /><b>{teams.get(id)?.name}</b>{fighters.map(f => <span key={f.id} title={f.name}><Mark slug={f.slug} game={f.game} /></span>)}
    <strong>{fighters.reduce((n, f) => n + f.stocks, 0)}</strong></span>;
  return <Link className="card setcard" href={`/sets/${g.set_id}`}>
    <span className="top small muted"><span>{setLabel(g)} · {etDay(g.scheduled_at)} · Game {g.game_number}</span><span>Stocks left</span></span>
    {side(g.away_team_id, g.away)}{side(g.home_team_id, g.home)}
  </Link>;
}

/** The one layout every stage's page has, in every game. `mine` is what the person looking may choose here. */
export function StageView({ stage: s, teams, mine }: { stage: Stage; teams: TeamMap; mine?: StageMine | null }) {
  const src = stagePath(s.slug, s.game_id), series = stageSeries(s.slug, s.game_id), line = stageLine(s.slug, s.game_id);
  // A stage's votes belong to the team, so two fighters of one team share them.
  const voted = s.homes.filter((h, i) => h.songs.length > 0 && s.homes.findIndex(x => x.team_id === h.team_id) === i), picks = mine?.picks ?? [], votes = mine?.votes ?? [];
  const rows = (of: StageSong[]) => s.songs.map(x => { const v = of.find(o => o.id === x.id); return { ...x, chance: v?.chance ?? null, games: s.games.filter(g => g.song_id === x.id).map(g => ({ id: g.id, set: g.set_id, label: `${setLabel(g)}, game ${g.game_number}` })) }; })
    .map(({ chance, ...x }) => ({ ...x, order: chance ?? 0, note: !chance ? undefined : `${Math.round(chance * 100)}%` })).sort((a, b) => b.order - a.order || b.games.length - a.games.length);
  // A list to choose from already has every song in it.
  const lists = (voted.length ? voted : [{ team_id: null, songs: [] }]).filter(h => !votes.some(v => v.team_id === h.team_id));
  return <div className="page">
    <Link className="back" href="/stages">‹ Stages</Link>
    <div className="card stage-head">
      {src && <img src={src} alt={`The stage ${s.name}`} width={512} height={256} />}
      <div>{series && <small className="label">{series}</small>}<h1>{s.name}</h1>{line && <p>{line}</p>}
        {s.homes.length > 0 && <><small className="label">Home stage of</small><div className="stage-homes">{s.homes.map((h, i) => <Home key={i} h={h} teams={teams} />)}</div></>}</div>
    </div>
    {(picks.length > 0 || votes.length > 0) && <><Section title={s.manager ? 'Your song' : 'Songs'} /><div className="grid stage-mine">
      {picks.map(p => <PickSong key={p.fighters[0]!.id} owner={mine!.owner!} stage={s.id} pick={p} songs={rows([])} />)}
      {votes.map(v => <VoteSong key={v.id} vote={v} team={s.homes.length > 1 ? teams.get(v.team_id)?.name : undefined} songs={rows(voted.find(h => h.team_id === v.team_id)?.songs ?? [])} />)}
    </div></>}
    {mine?.idle?.map(name => <p key={name} className="small muted">{name} has no game here coming up, so there is no song to pick.</p>)}
    {s.games.length > 0 && <><Section title="Games played here" /><div className="grid stage-games">{s.games.map(g => <Game key={g.id} g={g} teams={teams} />)}</div></>}
    {s.songs.length > 0 && !picks.length && lists.length > 0 && <div className="grid stage-songs">
      {lists.map(h => <div className="card" key={h.team_id}>{voted.length > 1 && <b>{teams.get(h.team_id!)?.name}</b>}<SongList songs={rows(h.songs)} /></div>)}
    </div>}
  </div>;
}
