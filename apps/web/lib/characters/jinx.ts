// Jinx, a black cat at the tables. One ear has lost a piece, and the coin hangs from it.
import { down, fur, g, inside, l, moods, o, p, turn } from './kit';

const INK = '#150f22';
export function jinx(mood: string) {
  const { an, pl, gl } = moods(mood), tilt = an ? 7 : gl ? -13 : pl ? -6 : -4, dx = an ? -3 : gl ? 6 : 0, dy = an ? 8 : gl ? 5 : pl ? 3 : 2, wild = pl || gl;
  const defs = g('jxB', ['#7d2352', '#c93f56', '#f0795a'], down) + g('jxF', ['#6d5f96', '#3f3560', '#211a37']) + g('jxE', ['#f5e06a', '#c8a01f'], down) + g('jxH', ['#45c7b1', '#1f8f86', '#11595d']) + g('jxG', ['#fff0a8', '#f1b93a', '#b9761b']);
  const light = (x: number, y: number, r: number, c: string) => o(x, y, r * 1.9, r * 1.9, c, 0, '', 'opacity=".22"') + o(x, y, r, r, c, 0, '', 'opacity=".75"');
  const bg = p('M0 0H200V200H0Z', 'url(#jxB)') + [[14, 30, 5, '#ffd97a'], [38, 14, 4, '#ff9ec0'], [104, 10, 4, '#ffd97a'], [184, 22, 6, '#ffd97a'], [190, 78, 4, '#ff9ec0'], [12, 92, 6, '#ff9ec0'], [24, 128, 4, '#ffd97a'], [180, 118, 7, '#ffd97a']].map(a => light(...a as [number, number, number, string])).join('') + l('M0 8Q50 34 100 12T200 8', 1.6, '#5a173d', 'opacity=".6"');
  const body = p('M34 170C44 140 62 134 100 134C140 134 160 142 168 170Z', '#11595d', 4.6, '#08363b') + p('M10 208C14 180 34 164 66 156H136C168 164 186 180 190 208Z', 'url(#jxH)', 5, '#08363b') + p('M64 156C76 182 126 182 138 156L146 168C130 194 74 194 54 168Z', '#2aa596', 4, '#08363b')
    + l('M82 182C80 192 81 200 82 206M118 182C121 192 120 200 119 206', 3.6, '#eafff6') + l('M156 168C170 174 180 186 184 200', 3, '#9ff0dc', 'opacity=".75"') + l('M34 206C34 194 40 184 46 180M150 206C152 196 150 188 147 182', 2.4, '#0c4a4e');
  const flat = an ? 1 : 0; // annoyed ears turn back
  const earL = flat ? 'M56 92C38 80 24 64 16 44C40 44 70 52 90 64Z' : 'M54 92C44 64 40 36 45 10C64 24 82 42 94 62Z', inL = flat ? 'M54 82C42 74 32 64 26 52C44 54 62 60 76 68Z' : 'M58 78C52 58 50 42 52 26C64 36 74 48 82 62Z';
  const earR = flat ? 'M112 62C132 48 156 40 182 40L176 53L164 54L171 64C164 76 156 86 148 92Z' : 'M108 60C120 40 136 24 156 12L160 33L149 38L163 50C163 66 158 80 150 92Z', inR = flat ? 'M124 68C138 58 152 53 166 50L157 58L163 66C158 74 152 80 146 84Z' : 'M120 62C129 48 139 38 149 30L150 38L143 43L154 53C153 64 150 72 146 80Z';
  const [cx, cy] = flat ? [168, 84] : [164, 72];
  const ears = p(earL, 'url(#jxF)', 5, INK) + p(inL, '#b2597c') + p(inL, '#5a2a50', 0, '', 'opacity=".35"') + p(earR, 'url(#jxF)', 5, INK) + p(inR, '#e58ca2') + l(flat ? 'M176 53L164 54L171 64' : 'M160 33L149 38L163 50', 2, '#a99bd4') + l(`M${cx - 5} ${cy - 15}Q${cx + 3} ${cy - 13} ${cx} ${cy - 8}`, 3, '#c98a22') + o(cx, cy, 10, 10, 'url(#jxG)', 3, '#6d420c') + l(`M${cx} ${cy - 5}V${cy + 5}M${cx - 4} ${cy - 1}H${cx + 4}`, 2, '#8a5a14');
  const head = fur(100, 104, [47, 51, 56, 63, 60, 52, 53, 53, 52, 60, 63, 56, 51], 39, t => (t > 0.2 && t < 0.42) || (t > 0.58 && t < 0.8) ? 9 : t < 0.07 || t > 0.93 ? 8 : 0);
  const face = inside('jxI', head, p('M24 70C34 128 58 158 104 166L60 180L20 150Z', '#0f0a1c', 0, '', 'opacity=".5"') + p('M112 54C142 58 158 78 162 104C152 84 136 70 110 66Z', '#9d8fd0', 0, '', 'opacity=".7"') + l('M124 62C140 68 150 80 156 94', 3, '#d8cdfb', 'opacity=".7"')
    + p('M100 112C122 108 140 122 136 140C130 158 112 162 100 162C86 162 70 156 66 140C62 122 80 108 100 112Z', '#5b4f80') + p('M66 140C70 156 86 162 100 162C112 162 130 158 136 140C126 150 114 150 100 150C86 150 74 150 66 140Z', '#2b2245', 0, '', 'opacity=".55"')) + p(head, 'none', 5, INK);
  const stripes = l('M100 60V72M88 63L90 73M112 63L110 73', 4, '#1b1530');
  // Long eyes that rise to the outside, with a slit
  const almond = (m: number, x: number, k: number) => { const h = an ? 0.62 : gl ? 0.8 : 1, d = `M-19 5C-12 ${-13 * h} 6 ${-16 * h} 20 -9C16 7 2 13 -8 11C-14 10 -17 8 -19 5Z`;
    return `<g transform="translate(${x} 98) scale(${m * k} ${k})">${pl ? l('M-17 4C-8 -10 8 -13 19 -5', 5, '#f1d95a') + l('M-17 4C-8 -10 8 -13 19 -5', 1.6, INK) : p(d, 'url(#jxE)', 3.6, INK) + o(gl ? 4 : 1, -1, gl ? 2 : 3, 9 * h, '#120c1c') + o(5, -5 * h, 2.4, 2.4, '#fff') + p(`M-21 5C-12 ${-20} 8 ${-24} 22 -11C10 ${an ? -6 : gl ? -11 : -13} -8 ${an ? -2 : gl ? -7 : -8} -21 5Z`, '#2a2144', 2.6, INK)}</g>`; };
  const nose = p('M92 119Q100 115 108 119Q106 127 100 128Q94 127 92 119Z', '#e07a94', 2.8, INK) + o(103, 120, 2.4, 1.2, '#ffd3dc');
  const fang = (x: number, y: number, h = 9) => p(`M${x - 4} ${y}L${x} ${y + h}L${x + 4} ${y}Z`, '#fffdf4', 2, INK);
  const mouth = wild ? p(gl ? 'M62 128Q84 138 100 133Q122 136 144 118Q138 158 102 160Q72 158 62 128Z' : 'M66 130Q84 137 100 133Q116 137 134 130Q130 160 100 160Q70 160 66 130Z', '#6d1634', 4, INK) + p('M80 152Q100 138 122 150Q114 159 100 159Q88 159 80 152Z', '#ea7285') + fang(80, 134, 11) + fang(gl ? 122 : 120, gl ? 131 : 134, 11) + [89, 97, 105, 113].map(x => fang(x, 134.5, 5)).join('') + l('M100 128V133', 3.6, INK)
    : an ? l('M100 128V134M76 146Q88 132 100 137Q112 132 126 146', 4.4, INK) + fang(84, 139) + fang(117, 139) : l('M100 128V134M74 133Q88 143 100 135Q114 144 134 128', 4.4, INK) + fang(118, 137, 10);
  const whisk = l('M66 130L22 118M66 137L20 138M136 129L182 116M136 136L184 136', 1.7, '#d9d0f2', 'opacity=".85"') + [[74, 134], [80, 140], [126, 133], [120, 139]].map(([x, y]) => o(x!, y!, 1.4, 1.4, '#2b2245')).join('');
  // The other coin is for you to bet on. It is in the air when things go well.
  const coin = (x: number, y: number, sq = 1) => o(x, y, 13, 13 * sq, 'url(#jxG)', 3.4, '#6d420c') + o(x, y, 8.5, 8.5 * sq, 'none', 1.8, '#a8701a') + l(`M${x} ${y - 4 * sq}V${y + 4 * sq}`, 2.4, '#8a5a14');
  const paw = turn(gl ? -10 : 0, 40, 190, p('M16 210C12 190 16 170 26 164C28 156 38 156 41 162C47 157 55 160 55 167C62 167 64 175 60 181C58 194 54 202 52 210Z', 'url(#jxF)', 4.4, INK) + l('M41 163Q43 169 41 174M55 168Q56 174 53 179', 2.6, INK) + l('M30 162C24 168 22 178 23 188', 2, '#a99bd4', 'opacity=".6"'));
  return defs + bg + body + turn(tilt, 100, 160, ears + p(head, 'url(#jxF)') + face + stripes + almond(-1, 74, 1) + almond(1, 127, 0.94) + nose + mouth + whisk, dx, dy) + (an ? '' : paw + (wild ? coin(gl ? 26 : 34, gl ? 126 : 138, 0.7) + l(gl ? 'M16 146V140M36 148V142' : 'M26 156V151M43 156V151', 2.2, '#ffe9a8') : coin(41, 158)));
}
