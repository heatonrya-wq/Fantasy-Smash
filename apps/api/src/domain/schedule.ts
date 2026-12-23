// Makes a regular-season schedule for any number of weeks, match days and time slots.

export interface Game { week: number; day: number; slot: number; home: number; away: number }

/** Minutes after midnight of a slot time. Times from 24:00 to 27:59 are after midnight of the same night (24:30 is 12:30 am). */
export const slotMinutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h! * 60 + m!; };
export const SLOT_TIME = /^([01]\d|2[0-7]):[0-5]\d$/;

/**
 * Where a night's slot really is: the day (0 is Monday) and a clock time under 24:00. A slot after midnight is the next
 * morning. On a Sunday night that would be the next week, so inside a week it is this week's Monday morning instead:
 * the end of the Sunday night before. Playoffs pass inWeek false and run on into the next morning.
 */
export function slotPlace(day: number, time: string, inWeek = true) {
  const at = slotMinutes(time), late = at >= 24 * 60;
  const d = day + (late ? 1 : 0), t = at % (24 * 60);
  return { day: inWeek ? d % 7 : d, time: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` };
}

/** A game's date (YYYY-MM-DD) and New York time from any date in a season's first week. Slot times from 24:00 are after midnight. */
export function datedGame<T extends { week: number; day: number; slot: number }>(startsOn: string, g: T, times: string[]) {
  const at = slotPlace(g.day, times[g.slot]!), d = new Date(`${startsOn}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7 + (g.week - 1) * 7 + at.day);
  return { ...g, date: d.toISOString().slice(0, 10), time_et: at.time };
}

/**
 * Teams are numbered 0 to teams - 1. Each week every team plays `perWeek` matches, half of them at home, against different teams.
 * Opponents rotate, so everyone is met before anyone is met again, and the return match is at the other team's home.
 * Each slot holds one match, and a team plays twice in a night only when the nights run out. Null if the matches don't fit.
 * `slots` is how many slots a night has, or their times: then a slot after midnight on Sunday night counts as the night it
 * really belongs to, the Sunday of the week before (see slotPlace). `gaps` are the ring offsets to use, in any order.
 */
export function makeSchedule(teams: number, weeks: number, perWeek: number, days: number[], slots: number | string[], rand: () => number, gaps?: number[]): Game[] | null {
  const times = typeof slots === 'number' ? null : slots, count = times ? times.length : slots as number;
  const allGaps = gaps ?? Array.from({ length: Math.floor((teams - 1) / 2) }, (_, i) => i + 1);
  const matches = (teams * perWeek) / 2;
  if (perWeek % 2 || perWeek / 2 > allGaps.length || matches > days.length * count) return null;
  const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
  let name = shuffle(Array.from({ length: teams }, (_, i) => i)), order = shuffle(allGaps);
  const out: Game[] = [], played = new Set<string>(); // team:night for every week so far, so a Sunday night spanning two weeks counts once
  let next = 0;
  for (let week = 1; week <= weeks; week++) {
    const pairs: Array<[number, number]> = [];
    for (let k = 0; k < perWeek / 2; k++, next++) {
      // With an even number of teams, nobody meets the team across the ring, so the ring changes after every return match.
      if (next && teams % 2 === 0 && next % (2 * order.length) === 0 && k === 0) name = shuffle(name);
      const gap = order[next % order.length]!, turned = Math.floor(next / order.length) % 2 === 1;
      for (let i = 0; i < teams; i++) pairs.push(turned ? [name[(i + gap) % teams]!, name[i]!] : [name[i]!, name[(i + gap) % teams]!]);
    }
    out.push(...placeWeek(pairs, week, days, slots, played, rand)!);
  }
  return out;
}

/**
 * Gives one week's matches a night and a slot. Null if they don't fit. `played` remembers team:night across weeks. The matches come
 * back in the order of their slots, and `from` says which of `pairs` each one is.
 */
export function placeWeek(pairs: Array<[number, number]>, week: number, days: number[], slots: number | string[], played: Set<string>, rand: () => number): Array<Game & { from: number }> | null {
  const times = typeof slots === 'number' ? null : slots, count = times ? times.length : slots as number;
  if (pairs.length > days.length * count) return null;
  const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
  const late = (slot: number) => !!times && slotMinutes(times[slot]!) >= 24 * 60;
  // Fill the early slots of every night first, so matches spread across the week.
  const places = Array.from({ length: count }, (_, slot) => days.map(day => ({ day, slot }))).flat().slice(0, pairs.length);
  const night = (p: { day: number; slot: number }) => (p.day === 6 && late(p.slot) ? `${week - 1}:6` : `${week}:${p.day}`);
  let best: Array<Game & { from: number }> = [], clashes = Infinity;
  for (let attempt = 0; attempt < 60 && clashes > 0; attempt++) {
    const left = shuffle(pairs.map((p, from) => [...p, from] as const)), busy = new Set(played), week_: typeof best = [];
    let bad = 0;
    for (const p of places) {
      const n = night(p), free = left.findIndex(([h, a]) => !busy.has(`${h}:${n}`) && !busy.has(`${a}:${n}`));
      if (free < 0) bad++;
      const [home, away, from] = left.splice(Math.max(0, free), 1)[0]!;
      busy.add(`${home}:${n}`).add(`${away}:${n}`);
      week_.push({ week, ...p, home, away, from });
    }
    if (bad < clashes) { clashes = bad; best = week_; }
  }
  for (const g of best) played.add(`${g.home}:${night(g)}`).add(`${g.away}:${night(g)}`);
  return best;
}
