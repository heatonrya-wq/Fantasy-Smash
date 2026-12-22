import Link from 'next/link';
import type { Live } from '../lib/types';
import { Dot } from './ui';

/** Links the home page to the match being played. While there is a video the score is left out, because the video is behind the game. */
export function LiveBanner({ live }: { live: Exclude<Live, { state: 'none' }> }) {
  const { home, away, set, state, video } = live;
  const score = state !== 'next' && !video;
  return (
    <Link className="live-banner" href="/live">
      <span className="live-now"><i className="live-dot" aria-hidden="true" />{state === 'next' ? 'Starting soon' : 'Live now'}</span>
      <span className="live-match">
        <b><Dot color={away.color ?? undefined} />{away.name}</b> {score ? <strong>{away.games}–{home.games}</strong> : <em>at</em>} <b><Dot color={home.color ?? undefined} />{home.name}</b>
        {set.special && <small>{set.special}</small>}
        {set.kind === 'exhibition' && <small>Practice match</small>}
      </span>
      <span className="live-go">Watch live</span>
    </Link>
  );
}
