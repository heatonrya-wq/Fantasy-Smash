// How many of a team's fighters are in a game together. The website uses this file too.

/** Games that can have more than two a side, and how many. Add a game only after a battle with that many has been played and checked. Ultimate: three real 3v3 battles by December 23, 2026. */
export const TOGETHER = new Map<string, number>([['ultimate', 3]]);

/** The most a new season can have a side at once. */
export const fightersAtOnce = (gameId: string): number => TOGETHER.get(gameId) ?? 2;
/** The same for one season; a bigger team takes turns. New seasons play together where the game can (`lineup.together`). Those made before the game could go on two a side, until an admin changes it. */
export const seasonAtOnce = (config: any, gameId: string): number => (config?.lineup?.together ? fightersAtOnce(gameId) : 2);
