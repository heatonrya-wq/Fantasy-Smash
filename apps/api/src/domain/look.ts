// The site's name, logo, colors, menu and home page, as an admin sets them. Anything not set keeps the standard look.
// The website uses this file too.

export interface Look {
  name?: string; description?: string; logoUrl?: string;
  accent?: string; background?: string; panel?: string;
  /** Other names for menu links, by address. */
  labels?: Record<string, string>;
  /** Links left out of the menu. The pages still open. */
  hidden?: string[];
  /** The parts of the home page, in order. A part that isn't here isn't shown. */
  home?: string[];
}

export const SITE_NAME = 'Fantasy Smash';
export const SITE_DESCRIPTION = 'Standings, schedules, fighters and results for the CPU fighter league.';
export const STANDARD_COLORS = { accent: '#ffda69', background: '#080e1d', panel: '#101c30' };
export const MENU: Record<string, string> = {
  '/': 'Home', '/live': 'Live', '/standings': 'Standings', '/schedule': 'Schedule', '/playoffs': 'Playoffs', '/fighters': 'Fighters', '/stages': 'Stages', '/traits': 'Traits', '/leagues': 'Leagues', '/past-seasons': 'Past seasons',
  '/votes': 'My Votes', '/notifications': 'Inbox', '/about': 'How to Play',
};
/** People need these to get around, so they always show. */
export const ALWAYS_SHOWN = ['/', '/live', '/leagues'];
export const HOME_PARTS: Record<string, string> = { mine: 'My week', headliner: 'Match of the week', fixtures: 'Next matches and results', leaders: 'Standings leaders', past: 'From past seasons' };

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** Why these colors would be hard to read, or null. Text is white on the background and boxes, and dark on accent buttons. */
export function colorProblem(look: Look): string | null {
  const accent = look.accent || STANDARD_COLORS.accent, background = look.background || STANDARD_COLORS.background, panel = look.panel || STANDARD_COLORS.panel;
  if (contrast('#ffffff', background) < 7) return 'The background is too light for white text. Choose a darker one.';
  if (contrast('#ffffff', panel) < 7) return 'The boxes are too light for white text. Choose a darker color.';
  if (Math.min(contrast(accent, background), contrast(accent, panel)) < 4.5) return 'The accent is too hard to see on the background or the boxes. Choose a lighter one.';
  return null;
}
