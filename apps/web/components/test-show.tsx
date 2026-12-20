'use client';
import { useState, useTransition } from 'react';
import * as act from '../app/admin/actions';
import { etDay, etTime } from '../lib/format';

/** For an admin looking at a test season: moves its stream on by one screen. Only they see this, and only they see the season. */
export default function TestShow({ seasonId, now, onMoved }: { seasonId: string; now: string; onMoved: () => void }) {
  const [said, setSaid] = useState(''), [busy, start] = useTransition();
  const next = () => start(async () => {
    for (;;) {
      const r = await act.jump(seasonId, 'show');
      setSaid(r.error ?? r.happened?.at(-1)?.text ?? 'The season is over');
      if (r.error || r.done) break;
    }
    onMoved();
  });
  return (
    <div className="show-test" role="region" aria-label="Test season">
      <span>{etDay(now)}, {etTime(now)}</span>
      <button type="button" disabled={busy} onClick={next}>{busy ? 'Moving…' : 'Next part of the stream'}</button>
      <span role="status">{said}</span>
      <a href={`/admin/test?season=${seasonId}`}>Back to the test season</a>
    </div>
  );
}
