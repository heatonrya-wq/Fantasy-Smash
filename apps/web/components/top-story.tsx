'use client';
import Link from 'next/link';
import { useState } from 'react';
import { renderPath } from '../lib/art';
import { facePath } from '../lib/faces';
import type { StoryView } from '../lib/past-seasons';

/** One big story from a past season. The page picks where to start; it stays the same one while the page is open, also when the page's data is read again. */
export function TopStory({ stories, start }: { stories: StoryView[]; start: number }) {
  const [i] = useState(start), s = stories[i % stories.length]!;
  return <Link className="top-story" href={s.href}>
    <span className="faces">{s.fighters.slice(0, 2).map((f, n) => {
      const src = renderPath({ slug: f, game: s.play }) ?? facePath(f, s.play);
      return src && <img key={f} src={src} alt={s.names[n]} />;
    })}</span>
    <span className="told">
      <small>{s.where}</small>
      <strong>{s.title}</strong>
      <q>{s.quote}</q>
      {s.score && <small>{s.score.away} {s.score.points[0]}, {s.score.home} {s.score.points[1]}</small>}
    </span>
  </Link>;
}
