// What the portraits share (docs/ai-owners.md, Portraits). Light always comes from the upper right.

export type Pt = [number, number];
/** A filled shape, with an outline when it has a width. */
export const p = (d: string, f: string, w = 0, s = '#000', x = '') => `<path d="${d}" fill="${f}"${w ? ` stroke="${s}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"` : ''}${x && ` ${x}`}/>`;
export const l = (d: string, w: number, s: string, x = '') => p(d, 'none', w, s, x);
export const o = (x: number, y: number, rx: number, ry: number, f: string, w = 0, s = '#000', more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${w ? ` stroke="${s}" stroke-width="${w}"` : ''}${more && ` ${more}`}/>`;
/** A gradient. From the light, upper right, unless it says otherwise. */
export const g = (id: string, colors: string[], [x1, y1, x2, y2] = [0.85, 0.05, 0.2, 0.95]) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${colors.map((c, i) => `<stop offset="${(i / (colors.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
export const down: [number, number, number, number] = [0, 0, 0, 1];
/** Things cut off at the edge of a shape: shadow and light on a head. */
export const inside = (id: string, d: string, what: string) => `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${what}</g>`;
export const turn = (deg: number, x: number, y: number, what: string, dx = 0, dy = 0) => `<g transform="translate(${dx} ${dy}) rotate(${deg} ${x} ${y})">${what}</g>`;
const n = (v: number) => +v.toFixed(1);

/** A round shape by its radii, clockwise from the top, with tufts of fur where `deep` says so (by the turn, 0 to 1). */
export function fur(cx: number, cy: number, radii: number[], tufts: number, deep: (t: number) => number, lean = 0.75) {
  const r = (t: number) => { const f = (((t % 1) + 1) % 1) * radii.length, i = Math.floor(f), u = f - i, at = (k: number) => radii[(i + k + radii.length) % radii.length]!, [a, b, c, d] = [at(-1), at(0), at(1), at(2)]; return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); };
  const at = (t: number, more = 0) => { const a = t * 2 * Math.PI, q = r(t) + more; return `${n(cx + q * Math.sin(a))} ${n(cy - q * Math.cos(a))}`; };
  let d = `M${at(0)}`;
  for (let i = 0; i < tufts; i++) {
    const t = i / tufts, s = 1 / tufts, h = deep(t + s / 2) * (0.75 + 0.25 * Math.sin(i * 2.4)), side = t < 0.5 ? lean : 1 - lean;
    d += h < 0.4 ? `Q${at(t + s / 2)} ${at(t + s)}` : `Q${at(t + s * side * 0.5, h * 0.45)} ${at(t + s * side, h)}Q${at(t + s * (side + 1) / 2, h * 0.1)} ${at(t + s)}`;
  }
  return d + 'Z';
}
/** Wool: round curls along an oval. */
export function curls(cx: number, cy: number, rx: number, ry: number, count: number, from = 0, to = 1) {
  const at = (i: number) => { const a = (from + (to - from) * i / count) * 2 * Math.PI, k = 1 + 0.045 * Math.sin(i * 1.9); return [cx + rx * k * Math.sin(a), cy - ry * k * Math.cos(a)] as Pt; };
  let d = `M${at(0).map(n).join(' ')}`;
  for (let i = 1; i <= count; i++) { const [a, b] = [at(i - 1), at(i)], c = Math.hypot(b[0] - a[0], b[1] - a[1]) * (0.54 + 0.05 * Math.sin(i * 2.7)); d += `A${n(c)} ${n(c)} 0 0 1 ${b.map(n).join(' ')}`; }
  return d + (to - from === 1 ? 'Z' : '');
}

export interface Eye { x: number; y: number; rx: number; ry: number; white?: string; iris: string; size?: number; pupil?: 'round' | 'slit' | 'bar'; lid: string; ink: string; /** How far down the lid is at its left and right end: -1 open, 1 shut. */ cut: Pt; look?: Pt; /** Shut in a smile. */ smile?: boolean; under?: string }
export function eye({ x, y, rx, ry, white = '#fffaf0', iris, size = 0.55, pupil = 'round', lid, ink, cut: [a, b], look: [lx, ly] = [0, 0], smile, under }: Eye) {
  if (smile) return l(`M${n(x - rx)} ${n(y + ry * 0.35)}Q${x} ${n(y - ry * 1.05)} ${n(x + rx)} ${n(y + ry * 0.35)}`, 4.6, ink) + (under ? l(`M${n(x - rx * 0.6)} ${n(y + ry * 0.85)}Q${x} ${n(y + ry * 0.55)} ${n(x + rx * 0.6)} ${n(y + ry * 0.85)}`, 2, under) : '');
  const q = ry * size, X = x + lx, Y = y + ly + ry * 0.12, ya = y + ry * a, yb = y + ry * b, e = 1.8;
  return o(x, y, rx, ry, white, 3.2, ink) + o(X, Y, q, q, iris) + p(`M${n(X - q)} ${n(Y)}A${n(q)} ${n(q)} 0 0 1 ${n(X + q)} ${n(Y)}Q${n(X)} ${n(Y - q * 0.35)} ${n(X - q)} ${n(Y)}Z`, '#00000055')
    + (pupil === 'round' ? o(X, Y, q * 0.55, q * 0.55, '#15111c') : pupil === 'slit' ? o(X, Y, q * 0.24, q * 0.92, '#15111c') : o(X, Y, q * 0.72, q * 0.32, '#15111c')) + o(X + q * 0.4, Y - q * 0.38, q * 0.27, q * 0.27, '#fff')
    + p(`M${n(x - rx - e)} ${n(ya)}C${n(x - rx - e)} ${n(y - ry * 1.42)} ${n(x + rx + e)} ${n(y - ry * 1.42)} ${n(x + rx + e)} ${n(yb)}Q${n(x)} ${n((ya + yb) / 2 - ry * 0.18)} ${n(x - rx - e)} ${n(ya)}Z`, lid, 3.2, ink)
    + (under ? l(`M${n(x - rx * 0.7)} ${n(y + ry * 1.25)}Q${x} ${n(y + ry * 1.6)} ${n(x + rx * 0.75)} ${n(y + ry * 1.15)}`, 2, under) : '');
}
/** What a mood changes. */
export const moods = (mood: string) => ({ an: mood === 'annoyed', pl: mood === 'pleased', gl: mood === 'gloating', calm: !['annoyed', 'pleased', 'gloating'].includes(mood) });
