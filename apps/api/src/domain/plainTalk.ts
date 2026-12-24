// Finds lines that sound written instead of said (docs/not-like-ai.md). It catches the faults that have a shape; passing it doesn't make a line good.

const clean = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
const PATTERNS: Array<[string, RegExp]> = [
  ['no x, no y', /\bno [^.!?,;]{1,40}[.,;!] *(and |just |only )?no [a-z]/i],
  ['not x, but y', /\bnot (just|only|merely|simply)\b|\b(isn't|wasn't|aren't|weren't|(is|was|are|were|am|'s|'re|'m) not|did not|didn't|not) [^.!?;]{1,60}[.,;:–—-]+ *(but |rather|instead|(it|that|this|they|he|she)('s|'re| is| was| are| were)\b)/i],
  ['x rather than y', /\brather than\b/i],
  ['ends on "just a …"', /[.!?,;–—-] *(just|only) (a|an|the|my|your) [^.!?]{2,60}[.!?]*$/i],
  ['balanced halves', /\b(you|i|they|we) (\w+) [^.!?;]{1,40}[.,;] *(and |but )?(i|you|we|they) \2\b/i],
  ['dash for a punch', /[–—]|\s-\s|;/],
  ['footnote', /\*/],
  ['favourite AI word', /\b(testament|tapestry|vibrant|delv(e|es|ing)|showcas\w+|underscor\w+|pivotal|crucial|landscape|intricate|meticulous\w*|seamless\w*|serves? as|stands? as|boasts?)\b/i],
  ['a thing acts like a person', /\bthe (clock|coin|cards|dice|numbers|table|board|silence|chair|stage) (ran|said|says|knows?|knew|lied|lies|agrees?|disagrees?|speaks?|spoke|whispers?|remembers?|smiles?|laughs?)\b/i],
  ['assistant talk', /\b(great (question|choice|pick)|excellent (question|choice)|happy to|feel free|let me know|you're absolutely right|as an ai|i hope this)\b/i],
];
const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean), words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/** Which known fault a line has, or null. */
export function soundsWritten(text: string): string | null {
  const t = clean(text), hit = PATTERNS.find(([, p]) => p.test(t));
  if (hit) return hit[0];
  const all = sentences(t), short = all.map(s => words(s).length <= 3);
  if (all.length >= 3 && short.some((x, i) => x && short[i + 1] && short[i + 2])) return 'fragments for drama';
  if (all.length >= 4) return 'too many sentences';
  const first = all.map(s => words(s).slice(0, 1).join());
  if (first.some((w, i) => w && w === first[i + 1] && w === first[i + 2])) return 'the same opening three times';
  const said = words(t);
  if (said.some((w, i) => said.slice(i + 1, i + 9).filter(x => x === w).length >= 2 && w.length > 3)) return 'one word three times';
  return null;
}

/** Whether a line has the shape of one the same character said lately: the same first two words, the same longer last word, or mostly the same words. */
export function likeBefore(text: string, before: string[]): boolean {
  const w = words(clean(text)), mine = new Set(w);
  return before.some(b => {
    const o = words(clean(b)), shared = new Set(o.filter(x => mine.has(x))).size;
    return w.length > 2 && o.length > 2 && (w.slice(0, 2).join() === o.slice(0, 2).join() || (w.at(-1) === o.at(-1) && w.at(-1)!.length > 3) || shared / Math.min(mine.size, new Set(o).size) > 0.7);
  });
}

/** Each character's own words. Welcome now and then (Ryan, December 23, 2026), a tic when they come every time. */
const OWN: Record<string, RegExp> = {
  shark: /\bfriend\b/i, hoarder: /\b(mine|nobody (look|touch)\w*)\b/i, professor: /\b(for the record|incorrect|noted)\b/i, gambler: /\btrust me\b/i,
  loyalist: /\b(aye|crew)\b/i, grandmother: /\b(dear|sweetheart)\b/i, detective: /\b(interesting|i have questions|convenient)\b/i, star: /\bdarlings?\b/i,
};
/** Whether a line brings a catchphrase back too soon: the same one was in the character's line just before. */
export function againSoSoon(character: string, text: string, before: string[]): boolean {
  const own = (t = '') => OWN[character]?.exec(t)?.[0].toLowerCase().replace(/s$/, '');
  return own(text) !== undefined && own(text) === own(before.at(-1));
}
