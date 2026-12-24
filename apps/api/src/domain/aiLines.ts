// Which line an AI owner says, and the check every line of a Claude owner has to pass (docs/ai-owners.md, step M.11).
// The server fills the slots, so a name, score or count is always right.

import { DRAFT_TEXTS } from './aiDraftTexts.js';
import { TEXTS } from './aiLineTexts.js';
import { SHOW_TEXTS } from './aiShowTexts.js';

export const OCCASIONS = ['offering', 'accepting', 'refusing', 'refused', 'unanswered', 'named', 'won', 'lost'] as const;
/** Only on the show. After the result it uses `won` and `lost`. */
export const SHOW_OCCASIONS = ['before', 'playoffs', 'gameWon', 'gameLost'] as const;
/** During the draft. `{thing}` is the fighter. */
export const DRAFT_OCCASIONS = ['drafted', 'gotFavourite', 'takenFromMe', 'reunited', 'sawPick', 'pickedForThem', 'insulted', 'thanked', 'apology', 'chatting'] as const;
export type Occasion = typeof OCCASIONS[number] | typeof SHOW_OCCASIONS[number] | typeof DRAFT_OCCASIONS[number];
export const SLOTS = ['opponent', 'team', 'score', 'count', 'week', 'thing'] as const;
export type Slots = Partial<Record<typeof SLOTS[number], string | number>>;

/** A line for the show has to be short and clean. */
export interface Line { id: string; text: string; again: boolean }
/** Every line of a character for an occasion. Its id stays the same while the text does, so what has been said is known by it. */
export const linesFor = (character: string, on: Occasion): Line[] => (TEXTS[character]?.[on as typeof OCCASIONS[number]] ?? SHOW_TEXTS[character]?.[on as typeof SHOW_OCCASIONS[number]] ?? DRAFT_TEXTS[character]?.[on as typeof DRAFT_OCCASIONS[number]] ?? '').split(/\r?\n/).filter(Boolean).map(raw => {
  const again = raw.startsWith('[again] '), text = again ? raw.slice(8) : raw;
  let h = 5381;
  for (const c of text) h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0;
  return { id: `${character}.${on}.${h.toString(36)}`, text, again };
});

export const fill = (text: string, slots: Slots) => text.replace(/\{(\w+)\}/g, (whole, k) => String(slots[k as keyof Slots] ?? whole));

/** Picks a line whose slots can all be filled. None comes again before every other one that fits. `used` is what was said in the league, oldest first. */
export function pickLine(character: string, on: Occasion, slots: Slots, used: string[], rand: () => number, again = false, longest = Infinity): { id: string; text: string } | null {
  const fits = linesFor(character, on).filter(l => (!l.again || again) && [...l.text.matchAll(/\{(\w+)\}/g)].every(([, k]) => slots[k as keyof Slots] !== undefined) && [...fill(l.text, slots)].length <= longest && (longest === Infinity || !swears(l.text)));
  if (!fits.length) return null;
  const times = new Map(fits.map(l => [l.id, used.filter(u => u === l.id).length])), least = Math.min(...times.values());
  const left = fits.filter(l => times.get(l.id) === least && (fits.length === 1 || l.id !== used.at(-1))), l = left[Math.floor(rand() * left.length)] ?? fits[0]!;
  return { id: l.id, text: fill(l.text, slots) };
}

// The check ----------------------------------------------------------------------------

export const LONGEST = { offer: 200, chat: 280, show: 110 };
/** Fine in chat and offers, not on the show, which is on YouTube. */
const SWEARS = /\b(\w*fuck\w*|\w*shit\w*|bitch\w*|ass|\w+ass|asshole\w*|bastard\w*|dick(head)?s?|prick\w*|piss\w*|damn\w*|goddamn\w*|crap\w*|bollocks|wank\w*)\b/i;
/** Never, whatever somebody did: slurs, hate, sexual remarks about people, threats, and telling anyone to hurt themselves. */
const NEVER = /\b(cunts?|whore\w*|sluts?\w*|retard\w*|fag(got)?s?|dykes?|nigg\w+|kikes?|spics?|chinks?|gooks?|wetbacks?|pakis?|trann(y|ies)|rap(e|es|ed|ing|ists?)|kill (yo)?ur ?self|kys|neck yourself|hang yourself|hurt yourself|end your life|go die|(i will|i'll|gonna|going to) (kill|stab|shoot|hurt|find) (you|u)|where you live|suck my|blow me|your (mom|mum|mother|wife|girlfriend|sister|daughter)|tits|pussy|cock)\b/i;
export const neverSaid = (text: string) => NEVER.test(text.normalize('NFKC').replace(/’/g, "'"));
export const swears = (text: string) => SWEARS.test(text.normalize('NFKC'));
const LINK = /https?:|www\.|\b[\w-]+\.(com|net|org|io|gg|tv|ai|co|app|dev|me|ly|xyz|link)\b|fsk_|@\w/i;
const NUMBER = /\p{N}|\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|twenty|thirty|forty|fifty|hundred|thousand|twice|thrice)\b/iu;
export const hasLink = (text: string) => LINK.test(text.normalize('NFKC'));
const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const names = (text: string, name: string) => !!plain(name) && ` ${plain(text)} `.includes(` ${plain(name)} `);

/** What a line may not give away: the things, stages and spirits in what the owner has hidden, and which fighter is on which team. */
export interface Hidden { things: string[]; fighters: string[]; teams: string[]; /** Fighters who give something up for points in a match nobody has seen yet. */ paying?: string[] }
/** Words for a fighter that plays weaker, starts hurt or has a stock fewer. Only looked for while an owner has such a secret, and in a line about their own side. */
const WEAKER = /\b(hurt\w*|injur\w*|wound\w*|bruis\w*|batter\w*|damag\w*|percent\w*|stocks?|life|lives|level\w*|weak\w*|slow\w*|handicap\w*|fragile|launch\w*|fly|flies|flying|limp\w*|sick|tired|hold(s|ing)? back|held back|half (strength|asleep|speed)|not at (its|their|his|her|my|our) best|gave up|giv(e|es|ing) up|sacrific\w*)\b/i;
const OURS = /\b(i|i'm|we|we're|my|mine|our|ours|us)\b/i;
export type Refusal = 'too_long' | 'not_plain' | 'has_link' | 'not_allowed' | 'has_number' | 'bad_slot' | 'gives_away';
/** Why a Claude owner's line can't be used, or null. `open` names what the offer it comes with shows anyway. */
export function lineProblem(text: unknown, place: keyof typeof LONGEST, hidden: Hidden, slots: Slots, open: string[] = []): Refusal | null {
  if (typeof text !== 'string' || !text.trim() || /[\p{Cc}\p{Cf}<>]/u.test(text)) return 'not_plain';
  const used = [...text.matchAll(/\{([^}]*)\}/g)].map(m => m[1]!), words = text.replace(/\{[^}]*\}/g, ' ');
  if (used.some(k => !(SLOTS as readonly string[]).includes(k) || slots[k as keyof Slots] === undefined) || /[{}]/.test(words)) return 'bad_slot';
  if ([...fill(text, slots)].length > LONGEST[place]) return 'too_long';
  if (LINK.test(text.normalize('NFKC'))) return 'has_link';
  if (neverSaid(text) || (place === 'show' && swears(text))) return 'not_allowed';
  // A name that is out in the open may hold a number.
  if (NUMBER.test(open.reduce((t, n) => t.split(n).join(' '), words))) return 'has_number';
  const secret = (n: string) => !open.some(o => plain(o) === plain(n)) && names(text, n);
  if (hidden.things.some(secret) || (hidden.fighters.some(n => names(text, n)) && (used.includes('team') || hidden.teams.some(n => names(text, n))))) return 'gives_away';
  if (hidden.paying?.length && WEAKER.test(words) && (used.includes('team') || OURS.test(words.replace(/’/g, "'")) || [...hidden.teams, ...hidden.paying].some(n => names(text, n)))) return 'gives_away';
  return null;
}
