// How many of a team's fighters are in a game together. The website uses this file too.

/** Games that can have more than two a side, and how many. Add a game only after a battle with that many has been played and checked. */
export const TOGETHER = new Map<string, number>();

/** A team with more fighters than this takes turns. */
export const fightersAtOnce = (gameId: string): number => TOGETHER.get(gameId) ?? 2;
