// The traits a computer owner gives its fighters (docs/ai-owners.md, Traits). Written rules and no chance: with the same fighters and the
// same prices a character makes the same choice. It knows what every owner knows: its fighters, its main traits and what the season offers.

import { effectText } from './spiritCatalog.js';
import { balance, BUNDLES, CONTAGIOUS, isExtra, keeping, mostPay, NEGATIVES, paid, PAYMENTS, pickProblem, POINTS, priceOf, SPIRITS, traitName, type OwnedSpirits, type Pay, type Pick } from './spirits.js';

export interface TraitTaste {
  /** What a main trait does that it likes, by the words people read. */ main: RegExp;
  /** The same for extra traits, and how many a fighter gets at most. */ extra: RegExp; extras: number;
  /** How it pays, first what it minds least: negative traits by name, and payments. */ pays: string[];
  /** The most points a fighter gives up. */ most: number;
  /** The part of its fighters that get traits, and who comes first. */ share: number; first: 'best' | 'weakest';
}
const make = (main: RegExp, extra: RegExp, extras: number, pays: string, most: number, share: number, first: TraitTaste['first'] = 'best'): TraitTaste => ({ main, extra, extras, pays: pays.split(', '), most, share, first });
export const TRAIT_TASTES: Record<string, TraitTaste> = {
  // Lives off the others, and lets his partners pay.
  shark: make(/hitting enemies|wears down shields|running into/i, /knocks out|wears down shields|running into/i, 1, 'Friendly Fire, Hasn’t Showered, Bad Trainer, percent', 14, 0.75),
  // Wants things to begin with, for as little as possible.
  hoarder: make(/^begins (with|breathing)|items nearby/i, /^begins with/i, 2, 'Easily Distracted, Bad Knees, percent', 12, 0.5),
  // What helps every fighter, bought with numbers only.
  professor: make(/^(better at everything|stronger attacks|harder to|moves faster)/i, /^(better at everything|harder to|moves faster|stronger attacks)/i, 1, 'percent, launched', 17, 1),
  // Everything on a few fighters, a stock first.
  gambler: make(/some hits|badly hurt|smash attacks/i, /badly hurt|bob-omb|smash attacks/i, 2, 'stocks, Glass Jaw, Hiccups, percent', 22, 0.5),
  // A little for the whole crew, and nobody loses a stock.
  loyalist: make(/harder to (launch|make)/i, /team matches|less damage|harder to/i, 1, 'Codependent, Lost Without You, Mall Walker, levels, percent', 9, 1),
  // Feeds the weakest first.
  grandmother: make(/heals|after eating/i, /heals|fairy bottle|its shield lasts/i, 1, 'Narcoleptic, Out of Breath, Bad Knees, percent', 13, 0.75, 'weakest'),
  // Doesn't want to be caught.
  detective: make(/dodges|can’t be hurt|franklin badge|^moves faster/i, /dodges|gets out of|perfect shield|sends shots back/i, 2, 'Coward, Personal Space, Grudge, levels, percent', 13, 0.5),
  // Has to be seen.
  star: make(/giant|as metal|jumps higher|one more jump/i, /giant|bunny hood|jumps higher|one more jump/i, 1, 'Show-Off, Drama Queen, Public Enemy, launched, stocks', 16, 0.5),
};
/** A computer beyond the eighth has no character. */
const PLAIN = make(/^(moves faster|jumps higher|harder to launch)/i, /^(moves faster|jumps higher)/i, 0, 'percent', 9, 0.5);
/** However much it likes to pay with them, no fighter gives up more. */
const MOST: Pay = { levels: 3, stocks: 1 };

const saysOf = (id: number) => (NEGATIVES.get(id) ?? BUNDLES.get(id))?.effect ?? (SPIRITS.get(id)?.idle ? '' : effectText(SPIRITS.get(id)!)) ?? '';
/** What a fighter gives up for these traits, or null when that is too much or not allowed. */
function bought(fighter: string, main: string | number, id: number, wants: number[], o: OwnedSpirits, t: TraitTaste): Pick | null {
  const points = o.points ?? POINTS, level = o.levels[fighter] ?? 1, most = mostPay(level, o.stocks, points.pay), pay: Pay = {};
  let extras = keeping({ fighter, main, extras: wants }, o).extras!;
  const left = () => balance(id, extras, points, pay, level), given: number[] = [];
  for (const way of t.pays) {
    if (left() >= 0) break;
    const k = PAYMENTS.find(p => p === way);
    if (k) { const { step } = points.pay[k]; while (left() < 0 && (pay[k] ?? 0) + step <= Math.min(most[k], MOST[k] ?? Infinity)) pay[k] = (pay[k] ?? 0) + step; continue; }
    const bad = [...o.usable].find(x => traitName(x) === way && priceOf(x, points) < 0);
    if (bad !== undefined && !extras.includes(bad) && !pickProblem({ fighter, main, extras: [...extras, bad], pay }, { ...o, points: { ...points, prices: {} } })) { extras = [...extras, bad]; given.push(bad); }
  }
  // What turns out not to be needed isn't given up.
  for (const x of given) if (left() + priceOf(x, points) >= 0) extras = extras.filter(e => e !== x);
  for (const k of PAYMENTS) while (pay[k]) { pay[k]! -= points.pay[k].step; if (left() < 0) { pay[k]! += points.pay[k].step; break; } }
  const gives = paid(pay, points.pay, level) - given.filter(x => extras.includes(x)).reduce((n, x) => n + priceOf(x, points), 0);
  const pick: Pick = { fighter, main, extras, ...(Object.values(pay).some(Boolean) ? { pay: Object.fromEntries(Object.entries(pay).filter(([, n]) => n)) } : {}) };
  return left() < 0 || gives > t.most || pickProblem(pick, o) ? null : pick;
}

/** What each of its fighters holds. `now`: its choices so far, which stay as they are while they are allowed. `copies`: its own main traits, the highest level first. */
export function chooseTraits(slug: string | undefined, fighters: Array<{ id: string; level: number }>, now: Pick[], copies: Array<{ id: string }>, o: OwnedSpirits): Pick[] {
  const t = TRAIT_TASTES[slug ?? ''] ?? PLAIN, points = o.points ?? POINTS, price = (id: number) => priceOf(id, points), numberOf = (p: Pick) => (typeof p.main === 'string' ? o.copies[p.main]! : p.main as number);
  // Whether a contagious fighter can stay so depends on its teammates, who can change: it chooses again.
  const out = new Map(now.filter(p => p.main && fighters.some(f => f.id === p.fighter) && !p.extras?.includes(CONTAGIOUS) && !pickProblem(p, o)).map(p => [p.fighter, p]));
  const likes = (list: number[], what: RegExp) => list.filter(id => what.test(saysOf(id))).sort((a, b) => price(b) - price(a) || a - b);
  const mains = likes([...o.usable].filter(id => SPIRITS.get(id)?.role === 'primary'), t.main), extras = likes([...o.usable].filter(id => isExtra(id) && price(id) >= 0 && !NEGATIVES.has(id)), t.extra);
  const many = Math.round(t.share * fighters.length), ranked = [...fighters].sort((a, b) => (t.first === 'best' ? b.level - a.level : a.level - b.level) || a.id.localeCompare(b.id));
  for (const f of ranked) {
    if (out.size >= many) break;
    if (out.has(f.id)) continue;
    const held = [...out.values()], times = (id: number) => held.filter(p => numberOf(p) === id).length, own = (id: number) => copies.find(c => o.copies[c.id] === id && !held.some(p => p.main === c.id))?.id;
    // One of its own that nobody holds, then one no other fighter of its has.
    for (const id of [...mains].sort((a, b) => +!!own(b) - +!!own(a) || times(a) - times(b))) {
      const main = own(id) ?? id;
      let pick = bought(f.id, main, id, [], o, t), more: number[] = [];
      if (!pick) continue;
      for (const x of extras) if (more.length < t.extras) { const next = bought(f.id, main, id, [...more, x], o, t); if (next) { pick = next; more = [...more, x]; } }
      out.set(f.id, pick); break;
    }
  }
  return fighters.map(f => out.get(f.id) ?? { fighter: f.id, main: null });
}
