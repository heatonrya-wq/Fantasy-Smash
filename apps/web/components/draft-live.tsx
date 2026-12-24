'use client';
// The draft on a league's page. It asks for what is new in one small request every two seconds, and never loads the rest of the page again for it.
// An answer that doesn't come changes nothing on screen: the next one is asked for by itself.

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { sayInDraft } from '../app/leagues/actions';
import type { Draft, DraftNow } from '../lib/types';
import { DraftRoom, type DraftFighter } from './draft-room';
import { DraftChat, DraftStage, useStage } from './draft-voices';
import { LiveDraft } from './live-draft';
import { FighterLink, Section } from './ui';

const ASK_MS = 2000, SLOW_MS = 8000;

/** The draft as it is now. `again` asks at once, and an answer that was on its way before that is thrown away. */
function useDraft(league: string, first: DraftNow | null) {
  const router = useRouter(), [draft, setDraft] = useState(first), [lost, setLost] = useState(0), ask = useRef(() => {});
  useEffect(() => setDraft(first), [first]);
  const live = draft?.status === 'live';
  useEffect(() => {
    if (!live) { ask.current = () => router.refresh(); return; }
    let turn = 0, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      const mine = ++turn;
      clearTimeout(timer);
      let wait = ASK_MS;
      if (document.visibilityState === 'visible') try {
        const r = await fetch(`/draft-now/${league}`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        if (!r.ok) throw new Error();
        const next = await r.json() as DraftNow;
        if (mine !== turn) return;
        setDraft(next); setLost(0);
        if (next.status !== 'live') return router.refresh(); // the league goes on: its page is another one now
      } catch {
        if (mine !== turn) return;
        setLost(n => n + 1); wait = SLOW_MS;
      }
      if (mine === turn) timer = setTimeout(load, wait);
    };
    ask.current = load;
    const back = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', back);
    timer = setTimeout(load, ASK_MS);
    return () => { turn = -1; clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [league, live, router]);
  return { draft, lost: lost > 0, again: useCallback(() => ask.current(), []) };
}

export function DraftBoard({ draft, fighters }: { draft: Draft; fighters: DraftFighter[] }) {
  const byId = new Map(fighters.map(f => [f.id, f]));
  return (<>
    <Section title="Draft board"><span className="small muted">Snake draft</span></Section>
    <div className="table-wrap"><table>
      <thead><tr><th>Fighter</th><th>Team</th><th className="n">Round</th><th className="n">Pick</th></tr></thead>
      <tbody>{draft.picks.map(p => {
        const f = p.fighter_id ? byId.get(p.fighter_id) : undefined;
        return <tr key={p.id}><td>{f ? <FighterLink f={f} /> : 'Not picked yet'}{p.autopicked && !p.character && <> <span className="pill">Auto</span></>}</td><td>{p.team_name}</td><td className="n">{p.round}</td><td className="n">{p.pick_number}</td></tr>;
      })}</tbody>
    </table></div></>);
}

export function DraftLive({ league, first, fighters, owners, mine, member, teams, queue, forming, stopped, children }: {
  league: { id: string; seasonId: string; manager: boolean }; /** Null before the draft. */ first: DraftNow | null; fighters: DraftFighter[]; /** Who owns each fantasy team. */ owners: Record<string, string>;
  /** The visitor's team while they can queue or pick. */ mine: string | null; member: boolean; /** CPU teams' names, by id. */ teams: Record<string, string>; queue: string[]; forming: boolean; /** A test season whose clock stands still. */ stopped: boolean; children: ReactNode;
}) {
  const { draft, lost, again } = useDraft(league.id, first);
  const onClock = draft?.status === 'live' ? draft.picks.find(p => p.pick_number === draft.current_pick) : undefined;
  const stage = useStage(draft, draft?.messages ?? []), turn = !!mine && onClock?.fantasy_team_id === mine;
  const taken = Object.fromEntries((draft?.picks ?? []).filter(p => p.fighter_id).map(p => [p.fighter_id!, { id: p.fantasy_team_id, name: p.team_name }]));
  const clock = draft && onClock && <LiveDraft computer={!!onClock.character} pick={draft.current_pick} total={draft.picks.length} round={onClock.round} team={onClock.team_name} owner={league.manager ? '' : owners[onClock.fantasy_team_id] ?? ''} secondsLeft={draft.secondsLeft ?? 0} stopped={stopped} lost={lost} />;
  return (
    <div data-asks={onClock ? '' : undefined}>
      {draft && clock && (league.manager ? <div className={`draft-top${turn ? ' turn' : ''}`}>
        <DraftStage draft={draft} now={stage.now} fighter={id => fighters.find(f => f.id === id)?.name ?? ''} clock={clock} />
        <DraftChat messages={stage.chat} claudeReads={draft.claudeReads} post={member ? async text => { const problem = await sayInDraft(league.id, text); if (!problem) again(); return problem; } : null} />
      </div> : clock)}
      <div className={`draft-place${forming ? ' last' : ''}`}>
        {mine && <DraftRoom leagueId={league.id} teamId={mine} seasonId={league.seasonId} myTurn={turn} fighters={fighters} teams={teams} taken={taken} queue={draft?.queue ?? queue} after={again} />}
        <div className="rest">{draft && draft.status !== 'complete' && <DraftBoard draft={draft} fighters={fighters} />}{children}</div>
      </div>
    </div>
  );
}
