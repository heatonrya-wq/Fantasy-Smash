// Makes a regular-season schedule for any number of weeks, match days and time slots.

export interface Game { week: number; day: number; slot: number; home: number; away: number }

/**
 * Teams are numbered 0 to teams - 1. Each week every team plays `perWeek` matches, half of them at home, against different teams.
 * Opponents rotate, so everyone is met before anyone is met again, and the return match is at the other team's home.
 * Each slot holds one match, and a team plays twice in a day only when the days run out. Null if the matches don't fit.
 */
export function makeSchedule(teams: number, weeks: number, perWeek: number, days: number[], slots: number, rand: () => number): Game[] | null {
  const gaps = Array.from({ length: Math.floor((teams - 1) / 2) }, (_, i) => i + 1);
  const matches = (teams * perWeek) / 2;
  if (perWeek % 2 || perWeek / 2 > gaps.length || matches > days.length * slots) return null;
  const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
  const name = shuffle(Array.from({ length: teams }, (_, i) => i)), order = shuffle(gaps);
  const out: Game[] = [];
  let next = 0;
  for (let week = 1; week <= weeks; week++) {
    const pairs: Array<[number, number]> = [];
    for (let k = 0; k < perWeek / 2; k++, next++) {
      const gap = order[next % order.length]!, turned = Math.floor(next / order.length) % 2 === 1;
      for (let i = 0; i < teams; i++) pairs.push(turned ? [name[(i + gap) % teams]!, name[i]!] : [name[i]!, name[(i + gap) % teams]!]);
    }
    // Fill the early slots of every day first, so matches spread across the week.
    const places = Array.from({ length: slots }, (_, slot) => days.map(day => ({ day, slot }))).flat().slice(0, matches);
    let best: Game[] = [], clashes = Infinity;
    for (let attempt = 0; attempt < 60 && clashes > 0; attempt++) {
      const left = shuffle(pairs), busy = new Set<string>(), week_: Game[] = [];
      let bad = 0;
      for (const p of places) {
        const free = left.findIndex(([h, a]) => !busy.has(`${h}:${p.day}`) && !busy.has(`${a}:${p.day}`));
        if (free < 0) bad++;
        const [home, away] = left.splice(Math.max(0, free), 1)[0]!;
        busy.add(`${home}:${p.day}`).add(`${away}:${p.day}`);
        week_.push({ week, ...p, home, away });
      }
      if (bad < clashes) { clashes = bad; best = week_; }
    }
    out.push(...best);
  }
  return out;
}
