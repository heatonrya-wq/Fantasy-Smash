// How long people need to read a line in the draft. The next AI owner waits that long (services/fantasy.ts), and the page shows each line that long (apps/web/components/draft-voices.tsx).

/** Seconds to notice a line and read it. */
export const readSeconds = (text: string) => 3 + [...text].length / 15;

/** When everything has been read, if each line waits for the one before it. `lines` oldest first, `at` in milliseconds. */
export const readBy = (lines: Array<{ at: number; text: string }>) => lines.reduce((until, l) => Math.max(until, l.at) + readSeconds(l.text) * 1000, 0);
