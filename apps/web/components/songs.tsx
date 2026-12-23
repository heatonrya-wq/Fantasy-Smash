type Song = { id: string; name: string; chance: number | null; played: number };

/** A home stage's songs: how often the fans' votes make each one play, and how often it has. */
export function Songs({ songs, folded = false }: { songs: Song[]; /** Only their number, until it is opened. */ folded?: boolean }) {
  if (songs.length < (folded ? 1 : 2)) return null;
  const voted = songs.some(s => s.chance !== null);
  // Songs with votes or plays come first. A long list keeps the rest folded away.
  const order = [...songs].sort((a, b) => (b.chance ?? 0) - (a.chance ?? 0) || b.played - a.played), used = order.filter(s => s.chance || s.played);
  const shown = songs.length <= 6 ? order : used, rest = songs.length <= 6 ? [] : order.filter(s => !used.includes(s));
  const row = (s: Song) => <li key={s.id}>{s.name}<span className="muted">{voted && ` · ${Math.round((s.chance ?? 0) * 100)}%`}{s.played > 0 && ` · played ${s.played} ${s.played === 1 ? 'time' : 'times'}`}</span></li>;
  if (folded) return <details className="small"><summary>{songs.length} {songs.length === 1 ? 'song' : 'songs'}</summary><ul>{order.map(row)}</ul></details>;
  return <div className="small">
    <span className="muted">{voted ? 'Songs' : 'Songs · no votes yet'}</span>
    {shown.length > 0 && <ul>{shown.map(row)}</ul>}
    {rest.length > 0 && <details><summary>{rest.length} {shown.length ? 'more ' : ''}songs</summary><ul>{rest.map(row)}</ul></details>}
  </div>;
}
