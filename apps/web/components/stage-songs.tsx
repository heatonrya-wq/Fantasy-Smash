'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { pickSong, voteSong } from '../app/stages/[id]/actions';
import { etDay, etTime } from '../lib/format';
import type { StagePick, StageVote } from '../lib/types';

/** A stage's song, with what is known about it: its share of the votes, and the games it was played in. */
export interface SongRow { id: string; name: string; note?: string; games: Array<{ id: string; set: string; label: string }> }
const Played = ({ s }: { s: SongRow }) => <>{s.note && <span className="muted">{s.note}</span>}{s.games.map(g => <Link key={g.id} href={`/sets/${g.set}`}>{g.label}</Link>)}</>;

/** The songs to read, folded on every stage. */
export const SongList = ({ songs }: { songs: SongRow[] }) => (
  <details className="small"><summary>{songs.length} {songs.length === 1 ? 'song' : 'songs'}</summary><ul className="song-list">{songs.map(s => <li key={s.id}>{s.name} <Played s={s} /></li>)}</ul></details>
);

/** The same songs to choose from. A click saves. */
function Choose({ songs, picked, locked = false, save }: { songs: SongRow[]; picked: string | null; locked?: boolean; save: (song: string) => Promise<string | null> }) {
  const [busy, start] = useTransition(), [next, setNext] = useState<string | null>(null), [error, setError] = useState<string | null>(null), on = busy ? next : picked;
  const choose = (song: string) => { setNext(song); setError(null); start(async () => setError(await save(song).catch(() => 'That didn’t save. Try again.'))); };
  return <>
    <ul className="song-pick">{songs.map(s => <li key={s.id}><button type="button" aria-pressed={s.id === on} disabled={locked || busy} onClick={() => choose(s.id)}>{s.id === on && '✓ '}{s.name}</button> <Played s={s} /></li>)}</ul>
    <small role="status" className={error ? 'vote-error' : 'muted'}>{busy ? 'Saving…' : error ?? ''}</small>
  </>;
}

/** An owner's own song for their fighter, in a manager season. Only they see it. */
export function PickSong({ owner, stage, pick, songs }: { owner: string; stage: string; pick: StagePick; songs: SongRow[] }) {
  const [m] = pick.matches as [StagePick['matches'][number]];
  return <div className="card">
    <b>{pick.fighters.map(f => f.name).join(' and ')}: {songs.find(s => s.id === pick.song)?.name ?? 'the game picks'}</b>
    <p className="small muted">{pick.matches.length === 1 ? `${etDay(m.at)} against ${m.against}` : `Week ${pick.week}`} · {pick.locked ? 'locked' : `locks ${etTime(m.locksAt)}. Your pick stays until you change it.`}</p>
    <Choose songs={[{ id: '', name: 'The game picks', games: [] }, ...songs]} picked={pick.song ?? ''} locked={pick.locked} save={song => pickSong(owner, stage, pick, song || null)} />
  </div>;
}

/** A shareholder's vote for the stage's song, in a fantasy season. */
export function VoteSong({ vote, team, songs }: { vote: StageVote; team?: string; songs: SongRow[] }) {
  const option = new Map(vote.options.map(o => [o.song, o.id]));
  const mine = vote.options.find(o => o.id === vote.myOptionId)?.song ?? null;
  return <div className="card">
    <b>Your vote{team && ` for ${team}`}{mine && `: ${songs.find(s => s.id === mine)?.name}`}</b>
    <p className="small muted">Closes {etDay(vote.closes_at)} · {etTime(vote.closes_at)}. It stays every week until you change it.</p>
    <Choose songs={songs.filter(s => option.has(s.id))} picked={mine} save={song => voteSong(vote.id, option.get(song)!)} />
  </div>;
}
