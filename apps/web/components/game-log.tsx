'use client';
// A fighter's matches with stats averaged over the games they played, each opening into its games.
import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { LogEntry, LogGame } from '../lib/types';
import { pts } from '../lib/format';
import { count } from '../lib/stats';
import { StageName } from './stages';
import { ColHead } from './tip';

export interface LogRow { entry: LogEntry; week: string; match: string }

const avg = (games: LogGame[], f: (g: LogGame) => number) => (games.length ? games.reduce((a, g) => a + f(g), 0) / games.length : 0);
const one = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
/** The rest of a game's line. Self-destructs and team kills are columns on wide screens, so here only on phones. */
const extra = (g: LogGame, alone: boolean) => {
  const rest = [
    !alone && g.ko_assists !== undefined && count(g.ko_assists, 'assist'), g.spike_kos !== undefined && count(g.spike_kos, 'spike KO'), g.item_kos !== undefined && count(g.item_kos, 'item KO'),
    count(g.stocks_lost, 'stock lost', 'stocks lost'), g.stocks_left !== undefined && `${g.stocks_left} left`, g.damage_taken !== undefined && `${Math.round(g.damage_taken)}% damage taken`,
    g.last_standing && 'last one standing',
  ].filter(Boolean).join(' · ');
  return <><span className="narrow">{count(g.sds, 'self-destruct')}{!alone && ` · ${count(g.team_kills, 'team kill')}`} · </span>{rest}</>;
};

export function GameLog({ rows, alone, game }: { rows: LogRow[]; game?: string; /** A season without teams: no team kills or assists. */ alone: boolean }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const all = rows.length > 0 && rows.every(r => open.has(r.entry.set_id));
  const flip = (id: string) => setOpen(o => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const span = alone ? 7 : 8;
  return (<>
    <p><button type="button" onClick={() => setOpen(all ? new Set() : new Set(rows.map(r => r.entry.set_id)))}>{all ? 'Close all games' : 'Open all games'}</button></p>
    <div className="table-wrap"><table>
      <thead><tr>
        <th><ColHead tip="Week of the season, or the playoff round.">Wk</ColHead></th><th>Match</th><th>Result</th>
        <th className="n"><ColHead tip="Knockouts per game: opponents’ stocks they took.">KOs</ColHead></th>
        <th className="n col-wide"><ColHead tip="Self-destructs per game: stocks lost without being hit.">SDs</ColHead></th>
        {!alone && <th className="n col-wide"><ColHead tip="Team kills per game: knocked out a teammate.">TKs</ColHead></th>}
        <th className="n"><ColHead tip="Damage dealt per game, in percent.">Dmg</ColHead></th>
        <th className="n"><ColHead tip="Fantasy points for the match: the average per game plus the bonus for winning it. An opened game shows that game’s points.">Pts</ColHead></th>
      </tr></thead>
      <tbody>{rows.map(({ entry: e, week, match }) => {
        const games = e.games ?? [], won = games.filter(g => g.win).length, lost = games.length - won, shown = open.has(e.set_id);
        return (
          <Fragment key={e.set_id}>
            <tr><td><button type="button" className="log-toggle" aria-expanded={shown} aria-label={`${shown ? 'Close' : 'Open'} the games of ${match}`} onClick={() => flip(e.set_id)} disabled={!games.length}>{shown ? '▾' : '▸'}</button>{week}</td>
              <td><Link href={`/sets/${e.set_id}`}>{match}</Link></td>
              <td>{won > lost ? <b className="good">W</b> : 'L'} {won}–{lost}</td>
              <td className="n">{one(avg(games, g => g.kos))}</td><td className="n col-wide">{one(avg(games, g => g.sds))}</td>{!alone && <td className="n col-wide">{one(avg(games, g => g.team_kills))}</td>}
              <td className="n">{Math.round(avg(games, g => g.damage))}%</td><td className="n"><b>{pts(e.points)}</b></td></tr>
            {shown && games.map(g => (
              <Fragment key={g.game}>
                <tr className="log-game"><td colSpan={2}>Game {g.game}{g.stage && <> · <StageName name={g.stage} game={game} /></>}</td><td>{g.win ? <b className="good">W</b> : 'L'}</td>
                  <td className="n">{g.kos}</td><td className="n col-wide">{g.sds}</td>{!alone && <td className="n col-wide">{g.team_kills}</td>}
                  <td className="n">{Math.round(g.damage)}%</td><td className="n">{g.points === null || g.points === undefined ? '–' : pts(g.points)}</td></tr>
                <tr className="log-game"><td colSpan={span} className="small muted">{extra(g, alone)}</td></tr>
              </Fragment>
            ))}
          </Fragment>
        );
      })}</tbody>
    </table></div>
  </>);
}
