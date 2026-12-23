import type { CSSProperties } from 'react';
import { ALWAYS_SHOWN, MENU, SITE_NAME, STANDARD_COLORS, type Look } from '../../api/src/domain/look';

export const siteName = (look: Look) => look.name ?? SITE_NAME;

/** The menu's words, and which links it has. */
export const menuOf = (look: Look) => ({
  label: (href: string) => look.labels?.[href] ?? MENU[href] ?? href,
  shows: (href: string) => ALWAYS_SHOWN.includes(href) || !look.hidden?.includes(href),
});

/** The chosen colors for globals.css. A standard color sets nothing, so it stays exactly as it is there. */
export function colorsOf(look: Look): CSSProperties | undefined {
  const mix = (color: string, share: number, other: string) => `color-mix(in srgb, ${color} ${share}%, ${other})`, vars: Record<string, string> = {};
  const [accent, background, panel] = (['accent', 'background', 'panel'] as const).map(k => (look[k] === STANDARD_COLORS[k] ? undefined : look[k]));
  if (accent) Object.assign(vars, { '--gold': accent, '--gold-hi': mix(accent, 70, 'white'), '--gold-lo': accent, '--gold-edge': mix(accent, 45, 'white'), '--gold-hover': mix(accent, 75, 'white'), '--gold-text': accent, '--brand': accent, '--accent-shade': mix(accent, 35, 'black'), '--feature-edge': mix(accent, 40, 'black') });
  if (background) Object.assign(vars, { '--back': background, '--glow': mix(background, 85, 'white'), '--page': background, '--page-glow': mix(background, 85, 'white'), '--brand-shade': mix(background, 75, 'white') });
  if (panel) Object.assign(vars, { '--panel': panel, '--panel-a': panel, '--panel-b': mix(panel, 60, 'black'), '--table': mix(panel, 75, 'black'), '--tab': panel, '--mine': panel,
    '--lift': mix(panel, 88, 'white'), '--stripe': panel, '--pop': panel, '--field': mix(panel, 45, 'black'), '--feature': `linear-gradient(110deg, ${mix(panel, 88, 'white')}, ${panel})` });
  return Object.keys(vars).length ? vars as CSSProperties : undefined;
}
