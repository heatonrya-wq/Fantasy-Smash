// The faces of the AI owners' characters (docs/ai-owners.md, Portraits), drawn here as SVG: eight animals in one style, four moods each.
// Nothing in them is anybody else's character. The drawing area is 200 by 200, and the square itself cuts off what sticks out.

export const MOODS = ['calm', 'pleased', 'annoyed', 'gloating'] as const;
export type Mood = typeof MOODS[number];
const INK = '#221c2e';

const line = (d: string, w = 5, color = INK) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d: string, fill: string, w = 5) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, w = 5) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${w ? ` stroke="${INK}" stroke-width="${w}"` : ''}/>`;
/** The same on both sides of the face. */
const both = (one: string) => `${one}<g transform="matrix(-1 0 0 1 200 0)">${one}</g>`;

/** One eye. Its lid is a piece of the same circle, cut off by a straight edge: `inner` and `outer` say how far down each end is, from -1 (open) to 1 (shut). */
function eye(x: number, y: number, r: number, lid: string, white: string, mood: Mood, left: boolean, pupil = INK) {
  if (mood === 'pleased') return line(`M${x - r} ${y + 4}Q${x} ${y - r * 1.25} ${x + r} ${y + 4}`, 6);
  const [inner, outer] = mood === 'calm' ? [-0.45, -0.45] : mood === 'annoyed' ? [0.25, -0.65] : [-0.05, -0.05], big = r + 1;
  const at = (h: number, side: number) => `${(x + side * big * Math.sqrt(1 - h * h)).toFixed(1)} ${(y + big * h).toFixed(1)}`, a = left ? outer : inner, b = left ? inner : outer;
  const look = mood === 'gloating' ? 3 : 0;
  return `${oval(x, y, r, r, white, 4)}<circle cx="${x + look}" cy="${y + r * 0.22}" r="${r * 0.46}" fill="${pupil}"/><circle cx="${x + look - r * 0.16}" cy="${y + r * 0.04}" r="${r * 0.15}" fill="#fff"/>
<path d="M${at(a, -1)}A${big} ${big} 0 ${a + b > 0 ? 1 : 0} 1 ${at(b, 1)}Z" fill="${lid}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
}
const eyes = (gap: number, y: number, r: number, lid: string, mood: Mood, white = '#fff', pupil = INK) => eye(100 - gap, y, r, lid, white, mood, true, pupil) + eye(100 + gap, y, r, lid, white, mood, false, pupil);
/** Brows: level, raised, drawn together, or one up. */
function brows(gap: number, y: number, half: number, mood: Mood, w = 7, color = INK) {
  const [inner, outer, up] = mood === 'annoyed' ? [8, -6, 0] : mood === 'pleased' ? [-5, 0, 0] : mood === 'gloating' ? [4, -2, 13] : [0, 2, 0];
  return line(`M${100 - gap - half} ${y + outer}L${100 - gap + half} ${y + inner}`, w, color) + line(`M${100 + gap - half} ${y + inner - up}L${100 + gap + half} ${y + outer - up}`, w, color);
}
/** A plain mouth around (100, y). */
function mouth(y: number, half: number, mood: Mood, inside = '#7d2436') {
  if (mood === 'annoyed') return line(`M${100 - half * 0.8} ${y + 7}Q100 ${y - 7} ${100 + half * 0.8} ${y + 7}`);
  if (mood === 'pleased') return shape(`M${100 - half} ${y - 2}Q100 ${y + half * 1.5} ${100 + half} ${y - 2}Z`, inside);
  if (mood === 'gloating') return shape(`M${100 - half * 0.7} ${y + 5}Q${100 + half * 0.5} ${y + 9} ${100 + half * 1.2} ${y - 9}Q${100 + half * 0.9} ${y + half} ${100 - half * 0.7} ${y + 5}Z`, '#fff', 4);
  return line(`M${100 - half * 0.7} ${y}Q100 ${y + 7} ${100 + half * 0.7} ${y}`);
}

type Draw = (mood: Mood) => string;
const DRAW: Record<string, { back: string; draw: Draw }> = {
  // Mr. Finley, a shark in a good suit.
  shark: { back: '#f2b84b', draw: m => {
    const skin = '#6f8fae', pale = '#e6eef4', y = m === 'annoyed' ? 6 : 0;
    const teeth = (x0: number, x1: number, top: number, n: number, deep: number) => shape(`M${x0} ${top}${Array.from({ length: n }, (_, i) => `L${x0 + (x1 - x0) * (i + 0.5) / n} ${top + deep}L${x0 + (x1 - x0) * (i + 1) / n} ${top}`).join('')}Z`, '#fff', 3);
    const grin = m === 'annoyed' ? line('M66 142Q100 126 134 142', 5) : m === 'calm' ? line('M62 130Q100 146 138 130', 5) + shape('M80 137L86 147L91 139Z', '#fff', 3)
      : shape(m === 'pleased' ? 'M58 126Q100 138 142 126Q134 164 100 164Q66 164 58 126Z' : 'M54 128Q104 140 150 114Q146 162 102 164Q66 162 54 128Z', '#7d2436') + (m === 'pleased' ? teeth(68, 132, 131, 6, 12) : teeth(66, 140, 131, 7, 13));
    return shape('M22 206Q26 168 72 160L128 160Q174 168 178 206Z', '#26324f') + shape('M78 158L100 206L122 158Z', '#fff') + shape('M94 168L106 168L110 206L90 206Z', '#c23b4b', 4)
      + shape('M100 2Q128 18 126 52L74 52Q88 30 100 2Z', skin) + shape('M100 30Q156 36 158 104Q158 168 100 172Q42 168 42 104Q44 36 100 30Z', skin) + shape(`M52 116Q100 98 148 116Q148 164 100 168Q52 164 52 116Z`, pale, 0)
      + both(line('M46 112L54 116M45 124L54 127', 4)) + eyes(30, 82, 13, skin, m) + brows(30, 60 + y, 13, m) + both(oval(93, 105, 2.5, 2, INK, 0)) + grin;
  } },
  // Dottie Crumb, a hamster whose cheeks are never empty.
  hoarder: { back: '#8cc7a1', draw: m => {
    const fur = '#e0a35c', pale = '#fbe9cf', full = m === 'annoyed' ? 6 : m === 'gloating' ? 4 : 0;
    return shape('M34 206Q38 166 100 164Q162 166 166 206Z', '#7a5a9e') + line('M100 172L100 206', 4) + oval(100, 188, 4, 4, '#ffd66b', 3)
      + both(oval(52, 48, 21, 21, fur) + oval(52, 49, 10, 10, '#f3b9ae', 0)) + shape('M100 32Q150 34 156 92Q160 160 100 164Q40 160 44 92Q50 34 100 32Z', fur)
      + shape('M100 34Q88 56 92 84L108 84Q112 56 100 34Z', pale, 0) + both(oval(60, 128, 32 + full, 28 + full, pale)) + `<ellipse cx="100" cy="126" rx="30" ry="26" fill="${pale}"/>`
      + eyes(29, 86, 15, fur, m) + brows(28, 62, 9, m, 5) + shape('M92 110L108 110L100 119Z', '#c8615d', 4)
      + (m === 'pleased' ? shape('M84 126Q100 146 116 126Z', '#7d2436', 4) + shape('M94 128L106 128L105 137L95 137Z', '#fff', 3) : m === 'annoyed' ? line('M88 134Q94 126 100 134Q106 126 112 134', 5) : m === 'gloating' ? line('M88 128Q104 138 116 122', 5) + shape('M95 131L105 131L104 141L96 140Z', '#fff', 3) : line('M100 119L100 126M90 126Q95 133 100 126Q105 133 110 126', 4) + shape('M95 130L105 130L104 140L96 140Z', '#fff', 3))
      + both(line('M44 122L22 116M44 132L22 134', 3)) + shape('M150 176Q148 158 162 156Q176 158 174 176Q162 188 150 176Z', '#b9743a', 4) + shape('M146 166Q162 148 178 166Q162 172 146 166Z', '#74492a', 4) + line('M162 154L164 146', 4);
  } },
  // Professor Quill, a porcupine with half-moon glasses.
  professor: { back: '#a9b8e8', draw: m => {
    const face = '#b78d6b', spikes = (n: number, near: number, far: number, color: string, turn = 0) => shape(Array.from({ length: n }, (_, i) => {
      const a = Math.PI * (0.94 + 1.12 * (i + turn) / (n - 1)), b = Math.PI * (0.94 + 1.12 * (i + 0.5 + turn) / (n - 1));
      return `${i ? 'L' : 'M'}${(100 + far * Math.cos(a)).toFixed(1)} ${(104 + far * Math.sin(a)).toFixed(1)}L${(100 + near * Math.cos(b)).toFixed(1)} ${(104 + near * Math.sin(b)).toFixed(1)}`;
    }).join('') + 'L100 150Z', color, 4), up = m === 'annoyed' ? 8 : 0;
    return spikes(15, 72, 96 + up, '#f0e6d8') + spikes(13, 60, 80 + up, '#5b4335', 0) + shape('M30 206Q36 166 100 164Q164 166 170 206Z', '#3f6b57') + shape('M80 164L100 206L120 164Z', '#fff', 4)
      + shape('M100 54Q146 56 148 108Q148 164 100 168Q52 164 52 108Q54 56 100 54Z', face) + shape('M100 112Q128 112 128 136Q126 162 100 162Q74 162 72 136Q72 112 100 112Z', '#ecd6bd', 0)
      + shape('M100 178L78 168L78 192ZM100 178L122 168L122 192Z', '#c23b4b', 4) + eyes(25, 98, 13, face, m) + brows(26, 76, 13, m, 7, '#5b4335') + oval(100, 119, 10, 7, INK, 0)
      + mouth(142, 16, m) + both(`<path d="M55 100A20 20 0 0 0 95 100Z" fill="#fff" fill-opacity=".28" stroke="#d9a62e" stroke-width="5" stroke-linejoin="round"/>`) + line('M95 101Q100 97 105 101', 5, '#d9a62e');
  } },
  // Jinx, a black cat with a crooked ear and a coin for an earring.
  gambler: { back: '#e86a5c', draw: m => {
    const fur = '#3a3350', wild = m === 'pleased' || m === 'gloating';
    return shape('M34 206Q40 168 100 164Q160 168 166 206Z', '#2f9e8f') + line('M76 168Q100 190 124 168', 6, '#ffd66b') + oval(100, 184, 9, 9, '#ffd66b', 4)
      + shape('M50 82L40 16L88 48Z', fur) + shape('M56 66L52 36L76 52Z', '#e58c9c', 0) + shape('M150 82L172 40L150 26L112 48Z', fur) + shape('M150 26L172 40L142 52Z', '#574d76', 4) + oval(163, 58, 9, 9, '#ffd66b', 4)
      + shape('M100 40Q154 42 156 104Q156 160 100 166Q44 160 44 104Q46 42 100 40Z', fur) + shape('M90 42L100 24L104 40L116 30L114 46Z', fur, 4)
      + (m === 'calm' ? eye(72, 98, 18, fur, '#ffe45c', 'gloating', true) + eye(128, 98, 21, fur, '#ffe45c', 'calm', false) : eyes(28, 98, 19, fur, m, '#ffe45c').replaceAll(`stroke="${INK}" stroke-width="6"`, 'stroke="#ffe45c" stroke-width="6"'))
      + brows(28, 70, 12, m, 5, '#8d82b5') + shape('M93 122L107 122L100 130Z', '#e58c9c', 4)
      + (wild ? shape(m === 'pleased' ? 'M70 134Q100 142 130 134Q124 162 100 162Q76 162 70 134Z' : 'M68 138Q106 146 138 124Q134 158 104 160Q80 158 68 138Z', '#7d2436') + shape('M82 138L87 150L93 139Z', '#fff', 3) + shape('M112 138L117 149L122 136Z', '#fff', 3) : m === 'annoyed' ? line('M82 148Q91 136 100 146Q109 136 118 148', 5, '#cfc7ea') : line('M80 138Q90 148 100 138Q110 148 124 132', 5, '#cfc7ea') + shape('M112 141L116 151L120 138Z', '#fff', 3))
      + both(line('M54 124L26 116M54 134L26 138', 3, '#8d82b5'));
  } },
  // Captain Barnaby Reef, a walrus under an old cap.
  loyalist: { back: '#6fb6d6', draw: m => {
    const skin = '#a5785f';
    return shape('M14 206Q22 164 100 160Q178 164 186 206Z', '#22406b') + both(shape('M100 162L70 166L84 206L100 206Z', '#1a3155', 4) + oval(66, 192, 5, 5, '#ffd66b', 3))
      + shape('M100 44Q158 46 160 108Q160 164 100 168Q40 164 40 108Q42 46 100 44Z', skin) + eyes(30, 92, 11, skin, m) + brows(30, 75, 15, m, 11, '#f1ece2')
      + (m === 'annoyed' ? line('M84 158Q100 150 116 158') : m === 'calm' ? '' : shape('M76 146Q100 176 124 146Z', '#7d2436'))
      + both(shape('M78 134L70 182Q82 180 92 138Z', '#fffaf0', 4)) + both(shape(`M100 114Q70 108 58 ${m === 'annoyed' ? 140 : 132}Q${m === 'pleased' ? '50 128 44 116' : m === 'annoyed' ? '56 154 46 160' : '52 142 42 138'}Q52 158 76 154Q96 150 100 138Z`, '#f1ece2'))
      + oval(100, 114, 13, 9, '#5e3d30', 4) + shape('M44 58Q48 14 100 12Q152 14 156 58Q100 42 44 58Z', '#f7f7f2') + shape('M42 60Q100 40 158 60L154 74Q100 54 46 74Z', '#22406b') + shape('M100 22Q100 40 100 42M92 28L108 28M86 34Q90 44 100 44Q110 44 114 34', 'none', 4);
  } },
  // Nana Brisket, a sheep with her own wool in curlers.
  grandmother: { back: '#f3a7b8', draw: m => {
    const wool = '#fbf6ec', face = '#c9a58d', curl = (x: number, y: number, r: number) => oval(x, y, r, r, wool);
    return shape('M24 206Q30 166 100 162Q170 166 176 206Z', '#8b6bb1') + both(line('M84 168L94 206', 4)) + oval(100, 186, 4, 4, '#fff', 3) + both(curl(46, 116, 18) + curl(38, 88, 20) + curl(44, 58, 21) + curl(68, 36, 22)) + curl(100, 28, 23)
      + both(shape('M54 88Q22 78 16 100Q32 118 56 104Z', face)) + shape('M100 48Q142 50 144 100Q142 162 100 166Q58 162 56 100Q58 50 100 48Z', face) + `<path d="M58 72Q56 48 78 46Q100 34 122 46Q144 48 142 72Q128 82 116 70Q100 82 84 70Q72 82 58 72Z" fill="${wool}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`
      + shape('M54 26L86 18L90 32L58 40Z', '#f27c93', 4) + shape('M112 18L144 28L140 41L108 32Z', '#7fc6c0', 4) + eyes(22, 104, 11, face, m) + brows(23, 84, 9, m, 5) + both(oval(78, 105, 18, 17, 'none', 4)) + line('M96 102Q100 98 104 102', 4)
      + both(oval(66, 130, 9, 6, '#e98f8f', 0)) + shape('M92 128Q100 124 108 128L100 137Z', '#7a4b42', 4) + (m === 'calm' ? line('M84 146Q100 156 116 146') : mouth(147, 17, m));
  } },
  // Inspector Moth, a moth in a raincoat, up too late.
  detective: { back: '#5d6b86', draw: m => {
    const fuzz = '#cdbfae', wing = '#8f7f73', droop = m === 'annoyed' ? 10 : m === 'pleased' ? -8 : 0;
    return both(shape('M74 118Q10 74 4 120Q4 176 60 190Z', wing) + oval(30, 134, 14, 16, '#e8cf8e', 4) + oval(30, 134, 5, 6, INK, 0)) + shape('M34 206Q38 160 100 158Q162 160 166 206Z', '#c49a5e') + shape('M100 206L66 160L100 172Z', '#d9b376', 4) + shape('M100 206L134 160L100 172Z', '#d9b376', 4)
      + both(`<g transform="rotate(${droop} 82 44)">${shape('M84 48Q74 4 26 6Q28 40 84 48Z', '#e3d5bf', 4)}${line('M82 46Q60 24 36 13M66 32L58 18M66 32L50 36M52 21L47 11M52 21L38 27', 3)}</g>`)
      + shape('M100 55A9 9 0 0 1 115 57A9 9 0 0 1 129 63A9 9 0 0 1 140 73A9 9 0 0 1 148 85A9 9 0 0 1 152 99A9 9 0 0 1 152 113A9 9 0 0 1 148 127A9 9 0 0 1 140 139A9 9 0 0 1 129 149A9 9 0 0 1 115 155A9 9 0 0 1 100 157A9 9 0 0 1 85 155A9 9 0 0 1 71 149A9 9 0 0 1 60 139A9 9 0 0 1 52 127A9 9 0 0 1 48 113A9 9 0 0 1 48 99A9 9 0 0 1 52 85A9 9 0 0 1 60 73A9 9 0 0 1 71 63A9 9 0 0 1 85 57A9 9 0 0 1 100 55Z', fuzz)
      + eyes(26, 104, 20, fuzz, m === 'calm' ? 'gloating' : m, '#f7f1e2', '#3f2b56') + (m === 'calm' ? '' : brows(27, 78, 12, m, 6)) + (m !== 'pleased' ? both(line('M58 128Q72 134 84 128', 3, '#8f7f73')) : '')
      + (m === 'gloating' ? line('M88 138Q104 144 116 132') : m === 'pleased' ? line('M84 134Q100 148 116 134') : m === 'annoyed' ? line('M86 142Q100 132 114 142') : line('M88 138L112 138'))
      + shape('M58 60Q60 22 100 20Q140 22 142 60Q100 48 58 60Z', '#7a5c3a') + shape('M36 66Q100 38 164 66Q100 60 36 66Z', '#7a5c3a') + line('M61 55Q100 42 139 55', 7, '#3b2c1f');
  } },
  // Vivienne Applause, a peacock who brings her own curtain.
  star: { back: '#7c3f8c', draw: m => {
    const blue = '#2f7fc1', fan = m === 'annoyed' ? 0.72 : m === 'calm' ? 0.94 : 1.06;
    const feathers = Array.from({ length: 9 }, (_, i) => { const a = -90 + (i - 4) * 23 * fan; return `<g transform="rotate(${a.toFixed(1)} 100 124)">${shape('M116 124Q160 98 208 124Q160 150 116 124Z', i % 2 ? '#2aa57d' : '#37b98d', 4)}${oval(183, 124, 13, 11, '#ffd66b', 3)}${oval(185, 124, 6, 6, '#24439a', 0)}</g>`; }).join('');
    return feathers + shape('M66 206Q74 170 80 140L120 140Q126 170 134 206Z', blue) + shape('M52 196Q48 176 66 174Q74 160 88 170Q100 162 112 170Q126 160 134 174Q152 176 148 196Q138 208 124 198Q112 210 100 200Q88 210 76 198Q62 208 52 196Z', '#f27cae')
      + both(line('M100 58L88 34', 4) + oval(87, 30, 6, 6, '#ffd66b', 4)) + line('M100 58L100 28', 4) + oval(100, 23, 7, 7, '#ffd66b', 4) + oval(100, 104, 46, 48, blue)
      + both(oval(78, 98, 20, 19, '#e8f4fb', 0)) + eyes(21, 98, 13, '#c58ae0', m) + both(line(m === 'pleased' ? 'M64 104L55 101M66 97L58 91' : 'M66 92L56 86M65 98L54 96', 4)) + brows(22, 74, 10, m, 5)
      + (m === 'pleased' || m === 'gloating' ? shape('M84 118Q100 106 116 118L100 128Z', '#ffc23d', 4) + shape('M87 122L100 129L113 122Q110 144 100 146Q90 144 87 122Z', m === 'pleased' ? '#7d2436' : '#c23b4b', 4) : m === 'annoyed' ? shape('M84 126Q100 108 116 126Q108 122 100 134Q92 122 84 126Z', '#ffc23d', 4) : shape('M85 118Q100 108 115 118L100 138Z', '#ffc23d', 4) + line('M88 121Q100 127 112 121', 3)) + oval(66, 124, 2.5, 2.5, INK, 0);
  } },
};

/** The inside of a character's picture, and the colour behind it. Null for one without a picture, as an admin may add. */
export function portrait(character: string, mood: Mood): { back: string; svg: string } | null {
  const p = Object.hasOwn(DRAW, character) ? DRAW[character]! : null;
  return p && { back: p.back, svg: p.draw(mood) };
}
export const DRAWN = Object.keys(DRAW);
