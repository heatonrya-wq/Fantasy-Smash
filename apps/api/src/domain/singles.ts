// Seasons without teams: every fighter competes alone, one against one. Each still has a row in cpu_teams, named after the
// fighter, so the schedule, standings, votes and home stages work as in any season. The website uses this file too.

/** Games whose one-against-one battle has been played and checked. Add a game only after that: the form offers no other. */
export const SINGLES_GAMES = new Set<string>(['melee', 'ssb64', 'smash-remix', 'brawl']);

export const isSingles = (config: any): boolean => config?.singles === true;

/** How many entries a season can have: teams, or fighters who are on their own. Ultimate has 96. */
export const entryLimits = (size: number): [number, number] => (size === 1 ? [12, 96] : [4, 48]);

/** A short name of up to four letters for each fighter, all different: MARI, LUIG, and for a clash MAR2. */
export function shortNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map(name => {
    const words = name.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().split(' ').filter(Boolean), all = words.join('');
    const options = [words.length > 2 ? words.map(w => w[0]).join('').slice(0, 4) : '', words.length === 2 ? words[0]!.slice(0, 1) + words[1]!.slice(0, 3) : '', all.slice(0, 4), all.slice(0, 3)];
    for (let n = 2; n < 100; n++) options.push(all.slice(0, n < 10 ? 3 : 2) + n);
    const pick = options.find(o => o.length > 1 && !used.has(o))!;
    used.add(pick);
    return pick;
  });
}

/** Colors spread around the wheel, so neighbours in a list look different. */
export function entryColor(i: number): string {
  const h = (i * 137.5) % 360, l = [0.55, 0.65, 0.45][i % 3]!, a = 0.6 * Math.min(l, 1 - l);
  const part = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${part(0)}${part(8)}${part(4)}`;
}
