// Short meanings for words the site uses, shown when someone points at them. Each links to the How to Play page that explains it.
// Written from components/guide.tsx: when a rule changes there, change it here too. The guide's "Words on the site" table is built from GLOSSARY.

export interface Term { word: string; meaning: string; page: string }

/** Words with their own place in the guide. */
export const TERMS = {
  level: { word: 'Level', meaning: 'A fighter’s CPU level runs from 1 to 9 and sets how well the computer plays. It doesn’t change during the season, except while a new pair is settling in.', page: 'chemistry' },
  chemistry: { word: 'Chemistry', meaning: 'Partners who stay together earn a small boost: half chemistry after 4 matches and full chemistry after 8. A new pair after a trade or swap plays one level lower for its first 4 matches.', page: 'chemistry' },
  homeStages: { word: 'Home stages', meaning: 'In the regular season every game is on one of the home team’s stages, drawn at random. The visitors vote to ban one and the home team votes to protect one.', page: 'stages-items' },
  teamItems: { word: 'Team items', meaning: 'Each team owns its own items. Only the team that owns an item can pick it up and use it, but it can still hit anyone.', page: 'stages-items' },
  rival: { word: 'Rival', meaning: 'A team from the same division that shareholders named as a rival. It adds to the story on match nights and doesn’t change the match.', page: 'voting' },
  starter: { word: 'Starter', meaning: 'Only starters score. A fighter locks when their first match of the week starts, and you can’t start or bench them again until next week.', page: 'your-week' },
  bench: { word: 'Bench', meaning: 'Points on your bench don’t count. Bench fighters still give you a share in their team’s votes.', page: 'your-week' },
  locked: { word: 'Locked', meaning: 'This fighter’s first match of the week has started, so they stay where they are until next week. Your other fighters stay open.', page: 'your-week' },
  average: { word: 'Average', meaning: 'A fighter’s match points are the average of their games, so a longer match isn’t worth more by itself.', page: 'scoring' },
  bonus: { word: 'Bonus', meaning: 'The fighters on the team that wins the match get a bonus on top of their average.', page: 'scoring' },
  waiverOrder: { word: 'Waiver priority', meaning: 'If two owners claim the same fighter, the one higher in the waiver order gets them. Winning a claim moves you to the back.', page: 'roster-moves' },
} satisfies Record<string, Term>;
export type TermKey = keyof typeof TERMS;

/** The guide's table of words. Each also opens as a hover card where the site uses it. */
export const GLOSSARY = {
  cpu: { word: 'CPU', meaning: 'A fighter controlled by the game', page: 'faq' },
  stock: { word: 'Stock', meaning: 'One life. A fighter is out of the game after losing them all', page: 'faq' },
  set: { word: 'Set', meaning: 'A whole match: best of three or best of five games', page: 'faq' },
  sd: { word: 'Self-destruct (SD)', meaning: 'Losing a stock with no opponent to blame', page: 'faq' },
  tk: { word: 'Team kill (TK)', meaning: 'Knocking out your own partner', page: 'faq' },
  spike: { word: 'Spike or meteor', meaning: 'A hit that sends someone downwards', page: 'faq' },
  handicap: { word: 'Handicap', meaning: 'The game’s setting for sending opponents farther and flying less far. Home field and chemistry use small steps of it', page: 'faq' },
  share: { word: 'Share', meaning: 'One vote in a doubles team, from owning one of its fighters', page: 'faq' },
  shareholder: { word: 'Shareholder', meaning: 'Anyone who owns a fighter from that team, in any league', page: 'faq' },
  waivers: { word: 'Waivers', meaning: 'Where fighters or items without an owner wait to be claimed', page: 'faq' },
  commissioner: { word: 'Commissioner', meaning: 'The owner who created the league', page: 'faq' },
  seed: { word: 'Seed', meaning: 'A team’s rank going into the playoffs', page: 'faq' },
  bye: { word: 'Bye', meaning: 'A round or week without an opponent', page: 'faq' },
} satisfies Record<string, Term>;
export type GlossaryKey = keyof typeof GLOSSARY;

export const term = (k: TermKey | GlossaryKey): Term => (TERMS as Record<string, Term>)[k] ?? (GLOSSARY as Record<string, Term>)[k]!;
/** A glossary meaning as a sentence, for the hover card. */
export const sentence = (t: Term) => (/[.!?]$/.test(t.meaning) ? t.meaning : `${t.meaning}.`);
