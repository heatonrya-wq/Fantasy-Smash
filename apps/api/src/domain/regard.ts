// How each AI owner takes the way a person talks to it (docs/ai-owners.md, "How they take you"). It changes how they talk, never a pick or a trade.

export type Tone = 'rude' | 'nice' | 'sorry' | 'plain';
/** How a character feels about one person. `grudge` has to be earned by keeping at it. */
export type Regard = 'grudge' | 'annoyed' | 'even' | 'warm';
export interface Remark { tone: Tone; /** How long ago: a pick in the same draft counts one, a day twelve. */ ago: number }

/** `half`: after how long half of an insult is forgotten. `forgives`: how much of what is left an apology takes away. */
export const TEMPER: Record<string, { half: number; forgives: number }> = {
  shark: { half: 60, forgives: 0.4 }, hoarder: { half: 25, forgives: 0.8 }, professor: { half: 90, forgives: 0.4 }, gambler: { half: 1, forgives: 1 },
  loyalist: { half: 40, forgives: 0.8 }, grandmother: { half: 40, forgives: 0.7 }, detective: { half: 500, forgives: 0.1 }, star: { half: 50, forgives: 0.3 },
};
const RUDE = -3, NICE = 1;

/** `remarks` are what this person said to this character, oldest first. */
export function regardFor(character: string, remarks: Remark[]): Regard {
  const t = TEMPER[character] ?? { half: 40, forgives: 0.5 };
  let score = 0, last = remarks[0]?.ago ?? 0, sorry = 0;
  const fade = (by: number) => { score *= 0.5 ** (Math.max(0, by) / t.half); };
  for (const r of remarks) {
    fade(last - r.ago);
    last = r.ago;
    if (r.tone === 'rude') score = Math.max(-12, score + RUDE);
    // Being nice counts less while there is something to be angry about.
    else if (r.tone === 'nice') score = Math.min(5, score + (score < -1 ? NICE / 2 : NICE));
    // Every further apology is worth half of the one before.
    else if (r.tone === 'sorry' && score < 0) score *= 1 - t.forgives / 2 ** sorry++;
  }
  fade(last);
  return score <= -5 ? 'grudge' : score <= -1.2 ? 'annoyed' : score >= 1.5 ? 'warm' : 'even';
}

/** Words of somebody who may be in real trouble. Then no written line answers: a joke would be the wrong one. */
export const inTrouble = (text: string) => /\b(kill myself|killing myself|suicid\w*|want to die|wanna die|end my life|hurt(ing)? myself|self.?harm|no reason to live|don'?t want to (live|be alive))\b/i.test(text.replace(/’/g, "'"));

const INSULT = /\b(f+[u*@]+c*k+ (yo)?u|fuck off|screw you|stfu|shut (the fuck )?up|idiots?|morons?|stupid|dumb(ass)?|loser|trash|garbage|pathetic|worthless|useless|clown|asshole|bitch|dick(head)?|prick|hate (you|u)|you suck|u suck|piece of shit)\b/i;
const KIND = /\b(thanks|thank you|ty|thx|nice (one|pick)|good (one|pick|game)|gg|well played|love (you|u|it|that)|great (pick|team)|you're (great|the best|funny)|respect)\b/i;
const APOLOGY = /\b(sorry|my bad|apologi[sz]e|forgive me|didn'?t mean (it|that))\b/i;
/** Running down their pick, their team or what they know, without a swear word. Not about the writer's own. */
const RUN_DOWN = /\b(terrible|awful|horrible|horrendous|bad|worst|dumb(est)?|lousy|weak|lame|shit(ty)?|crap(py)?) (pick|choice|team|draft|taste|move)\b|\b(you|u) (have|got|had) no (idea|clue|business|taste)\b|\bno (idea|clue) what (you|ur|u)\b|\b(you|u) (don'?t|do not) know (what you|anything|how to)\b|\b(you're|you are|ur|u r|your (pick|team|draft)s? (is|are|was)|that pick (is|was)) (so |really |just |such |all |a |an |the )*(bad|terrible|awful|horrible|worst|clueless|hopeless|joke|embarrass\w*|disgrace|washed|crap|shit)\b/i;
const OWN = /\b(my|i made an?|i had an?|i have an?|i got an?) (\w+ )?(terrible|awful|horrible|bad|worst|dumb|lousy|weak|lame|shit(ty)?)\b/i;
/** The tone of a message, found by rule. It misses sarcasm; when Claude answers a message, its reading counts instead. */
export function toneOf(text: string): Tone {
  const t = text.replace(/’/g, "'");
  return /\b(not|never) sorry\b|sorry not sorry/i.test(t) || INSULT.test(t) || (RUN_DOWN.test(t) && !OWN.test(t)) ? 'rude' : APOLOGY.test(t) ? 'sorry' : KIND.test(t) ? 'nice' : 'plain';
}
