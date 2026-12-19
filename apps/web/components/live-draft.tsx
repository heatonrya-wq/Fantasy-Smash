'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Who is picking and how long they have. Counts down here and re-reads the board every few seconds. */
export function LiveDraft({ pick, total, round, team, owner, secondsLeft }: { pick: number; total: number; round: number; team: string; owner: string; secondsLeft: number }) {
  const router = useRouter();
  const [left, setLeft] = useState(secondsLeft);
  useEffect(() => {
    const end = Date.now() + secondsLeft * 1000;
    const show = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    show();
    const t = setInterval(show, 250);
    return () => clearInterval(t);
  }, [pick, secondsLeft]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, 3000);
    return () => clearInterval(t);
  }, [router]);
  return (
    <div className="card clock">
      <div><span className="small muted">On the clock · round {round}, pick {pick} of {total}</span><h3>{team}</h3><span className="small muted">{owner}</span></div>
      <b role="timer" className={left <= 10 ? 'low' : ''}>{left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Auto-picking'}</b>
    </div>
  );
}
