// The characters AI owners play (docs/ai-owners.md). The numbers run from 0 to 1 and say how one decides; the site shows only the name and description.

export interface Numbers {
  /** Things spread evenly … all on one team. */ pile: number;
  /** Teams of even strength … the best fighters together. */ stars: number;
  /** Safe … wild. */ risk: number;
  /** Goes by level … by points. */ form: number;
  /** How much more than it gives it wants from a trade. */ margin: number;
  /** Lets anything go … clings to what it has. */ keep: number;
  /** Never … up to 3 offers a week. */ offers: number;
  /** Remembers all season … forgets in a week. */ forgive: number;
  /** Silent … whenever it may. */ talk: number;
}
export interface Character extends Numbers { slug: string; title: string; name: string; about: string }

const make = (slug: string, title: string, name: string, about: string, [pile, stars, risk, form, margin, keep, offers, forgive, talk]: number[]): Character =>
  ({ slug, title, name, about, pile, stars, risk, form, margin, keep, offers, forgive, talk } as Character);

export const CHARACTERS: Character[] = [
  make('shark', 'The Shark', 'Mr. Finley', 'Has a deal for you. It is a better deal for him.', [0.4, 0.6, 0.4, 0.6, 0.25, 0.1, 1, 0.6, 0.7]),
  make('hoarder', 'The Hoarder', 'Dottie Crumb', 'Keeps everything, counts it twice.', [0.2, 0.3, 0.2, 0.3, 0.25, 0.85, 0.2, 0.2, 0.5]),
  make('professor', 'The Professor', 'Professor Quill', 'Trusts numbers. Does not trust you.', [0.5, 0.5, 0.3, 1, 0.05, 0.3, 0.5, 1, 0.5]),
  make('gambler', 'The Gambler', 'Jinx', 'One team, one plan, no brakes.', [1, 1, 1, 0.7, 0, 0.2, 0.7, 0.9, 0.9]),
  make('loyalist', 'The Loyalist', 'Captain Barnaby Reef', 'Never leaves a fighter behind.', [0.3, 0.2, 0.3, 0, 0.15, 0.8, 0.2, 0.3, 0.6]),
  make('grandmother', 'The Grandmother', 'Nana Brisket', 'Will feed you, then beat you.', [0.3, 0.4, 0.2, 0.2, 0.1, 0.5, 0.4, 0, 0.8]),
  make('detective', 'The Detective', 'Inspector Moth', 'Knows you’re up to something.', [0.6, 0.4, 0.5, 0.5, 0.2, 0.6, 0.3, 0.1, 0.6]),
  make('star', 'The Star', 'Vivienne Applause', 'Lost the match, won the evening.', [0.8, 0.9, 0.7, 0.8, 0.1, 0.4, 0.6, 0.5, 1]),
];

export const characterOf = (slug: string | null | undefined): Character | undefined => CHARACTERS.find(c => c.slug === slug);

// What a computer owner thinks of another owner. Only deeds change it, never words.
export interface Feeling { trust: number; grudge: number }
export const DEEDS = {
  fair_trade: { trust: 10, grudge: -5 }, refused: { trust: -2, grudge: 3 }, unanswered: { trust: -4, grudge: 4 }, lowball: { trust: -8, grudge: 8 },
  beat: { trust: 0, grudge: 3 }, knocked_out: { trust: 0, grudge: 25 }, took_claim: { trust: 0, grudge: 5 },
} as const;
export type Deed = keyof typeof DEEDS;
const within = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const NEUTRAL: Feeling = { trust: 0, grudge: 0 };
export const after = (f: Feeling, deed: Deed): Feeling => ({ trust: within(f.trust + DEEDS[deed].trust, -100, 100), grudge: within(f.grudge + DEEDS[deed].grudge, 0, 100) });
/** A week later. */
export const faded = (f: Feeling, forgive: number): Feeling => ({ trust: f.trust * (1 - forgive), grudge: f.grudge * (1 - forgive) });
/** How much more than it gives it wants from this owner. Never under 0, so friendship can't be milked. */
export const wants = (c: Pick<Numbers, 'margin'>, f: Feeling = NEUTRAL) => Math.max(0, c.margin - f.trust / 1000 + f.grudge / 300);

/** An AI owner can't give away more than this many times what it gets, in a trade or over a week. It holds for Claude owners too. */
export const MOST_UNEVEN = 1.15;
/** By the public table of values. `week` is what its trades of the week have given and brought so far. */
export const tooUneven = (gives: number, gets: number, week = { gives: 0, gets: 0 }) => gives > gets * MOST_UNEVEN + 1e-9 || week.gives + gives > (week.gets + gets) * MOST_UNEVEN + 1e-9;
