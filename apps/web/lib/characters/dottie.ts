// Dottie Crumb, a hamster in her pantry. The cheeks are full and the acorn is hers.
import { down, eye, fur, g, inside, l, moods, o, p, turn } from './kit';

const INK = '#4a2413';
export function dottie(mood: string) {
  const { an, pl, gl } = moods(mood), tilt = an ? 6 : gl ? -9 : pl ? -3 : 2, dy = an ? 9 : pl ? -4 : 0, full = an ? 6 : gl ? 3 : 0;
  const defs = g('dtB', ['#cfe3b6', '#8dbb8f', '#5f9079'], down) + g('dtF', ['#f6c67c', '#e09a4c', '#b26a2f']) + g('dtC', ['#9a78c4', '#6f4f9b', '#46316d']) + g('dtA', ['#d9964a', '#9a5a26']) + g('dtE', ['#e8a765', '#a9632d']);
  const jar = (x: number, y: number, w: number, h: number, c: string) => p(`M${x} ${y + 6}Q${x} ${y} ${x + 5} ${y}H${x + w - 5}Q${x + w} ${y} ${x + w} ${y + 6}V${y + h}H${x}Z`, '#e7f2dc') + p(`M${x + 2} ${y + h * 0.4}H${x + w - 2}V${y + h}H${x + 2}Z`, c) + p(`M${x + 3} ${y - 6}H${x + w - 3}V${y + 1}H${x + 3}Z`, '#8a6a4a');
  const bg = p('M0 0H200V200H0Z', 'url(#dtB)') + `<g opacity=".5">${jar(6, 14, 24, 32, '#c9793d')}${jar(172, 12, 22, 34, '#d9b24a')}${jar(150, 24, 17, 22, '#a5503c')}${jar(3, 80, 18, 34, '#d9b24a')}${jar(182, 82, 18, 32, '#a5503c')}${p('M0 46H200V52H0ZM0 114H200V120H0Z', '#5b7a5e')}</g>`;
  const body = p('M6 208C8 176 28 158 62 150H138C172 158 192 176 194 208Z', 'url(#dtC)', 5, '#2a1b45') + p('M70 150C80 172 120 172 130 150L112 208H88Z', '#f7ead2') + p('M70 150C78 168 90 172 98 172L92 208H88Z', '#d8c0a2')
    + l('M70 150C74 172 82 192 88 208M130 150C126 172 118 192 112 208', 4, '#2a1b45') + l('M28 206C30 192 36 182 44 176M172 206C170 194 166 184 158 176', 2.4, '#3a2860') + l('M160 160C172 166 180 176 184 190', 3, '#b89ade', 'opacity=".8"') + o(122, 190, 3.6, 3.6, '#ffd66b', 1.8, '#2a1b45');
  const ears = o(46, 48, 21, 22, 'url(#dtE)', 4.8, INK) + o(48, 51, 11, 12, '#e79a94') + p('M37 52C38 42 46 38 56 42C48 44 42 48 41 58Z', '#b8615f', 0, '', 'opacity=".6"') + o(150, 44, 19, 21, 'url(#dtF)', 4.8, INK) + o(149, 47, 10, 12, '#f5b8ad');
  const head = fur(100, 98, [58, 61, 62, 66, 82 + full, 76 + full, 62, 62, 76 + full, 82 + full, 66, 62, 61], 32, t => (t > 0.2 && t < 0.45) || (t > 0.55 && t < 0.8) ? 5 : t < 0.05 || t > 0.95 ? 7 : 1.2);
  const face = inside('dtH', head, p('M88 30C96 48 96 64 90 84C76 100 40 96 14 116V176H186V112C160 94 124 100 110 84C104 66 104 48 112 30Z', '#fff1d8')
    + p('M14 60C16 110 22 146 60 164C36 168 8 160 8 120Z', '#7a4320', 0, '', 'opacity=".42"') + p('M30 138C52 160 78 156 100 158C128 158 152 156 176 132V176H20Z', '#c98d5c', 0, '', 'opacity=".5"') + p('M118 40C146 46 158 62 162 84C150 66 136 56 116 52Z', '#ffe3ab', 0, '', 'opacity=".85"') + o(158, 116, 15, 11, '#ffffff', 0, '', 'opacity=".6"')
    + o(46, 124, 14, 8, '#ef8f78', 0, '', 'opacity=".4"') + o(153, 126, 14, 8, '#ef8f78', 0, '', 'opacity=".45"')) + p(head, 'none', 5, INK);
  const cheeks = l('M70 108C58 118 56 138 70 152M130 107C143 116 145 138 131 151', 3, '#b87a48') + l('M32 112L38 116M28 124L35 126M168 110L162 115M172 122L165 125', 2.4, '#b87a48') + l('M60 122L16 112M60 129L14 132M141 121L186 110M141 128L188 130', 1.6, '#fff8ea', 'opacity=".9"');
  const round = (x: number, r: number, left: boolean) => pl ? eye({ x, y: 90, rx: r, ry: r, iris: '', lid: '', ink: INK, cut: [0, 0], smile: true, under: '#b87a48' })
    : o(x, 90, r, r * 1.08, '#2a1510', 2.4, INK) + p(`M${x - r * 0.7} ${90 + r * 0.45}Q${x} ${90 + r * 1.25} ${x + r * 0.7} ${90 + r * 0.45}Q${x} ${90 + r * 0.8} ${x - r * 0.7} ${90 + r * 0.45}Z`, '#8a4f2c') + o(x + (gl ? 5 : 3.5), 85.5, r * 0.34, r * 0.38, '#fff') + o(x - 3.5, 94, r * 0.14, r * 0.14, '#fff')
      + (an || gl ? p(`M${x - r - 3} ${90 + r * (an ? (left ? -0.75 : 0.1) : -0.25)}C${x - r - 2} ${90 - r * 1.5} ${x + r + 2} ${90 - r * 1.5} ${x + r + 3} ${90 + r * (an ? (left ? 0.1 : -0.75) : -0.25)}Z`, 'url(#dtF)', 3.2, INK) : '');
  const brow = an ? l('M60 74L84 80M140 73L117 80', 5, '#8a4a20') : gl ? l('M62 68Q74 60 86 68M114 74L136 71', 5, '#8a4a20') : l(pl ? 'M62 70Q73 61 84 68M116 67Q127 60 137 69' : 'M63 73Q73 68 84 73M116 72Q126 67 136 72', 4.4, '#8a4a20');
  const nose = p('M92 105Q100 101 108 105Q106 114 100 115Q94 114 92 105Z', '#d8615c', 3, INK) + o(103, 106.5, 2.6, 1.4, '#ffd0c8');
  const teeth = (y: number) => p(`M93.5 ${y}H106.5L105.5 ${y + 11}H94.5Z`, '#fffdf4', 2.6, INK) + l(`M100 ${y + 1}V${y + 10}`, 1.8, INK);
  const mouth = pl ? p('M80 121Q100 128 120 120Q116 143 100 143Q84 143 80 121Z', '#7a2432', 3.6, INK) + o(100, 138, 8, 4, '#e0797a') + teeth(123) : an ? l('M100 115V120M84 129Q91 120 100 125Q109 120 116 129', 4, INK) : gl ? teeth(125) + l('M100 115V122M82 122Q96 131 104 125Q116 126 122 114', 4, INK) : teeth(125) + l('M100 115V122M86 121Q93 129 100 123Q107 129 114 121', 4, INK);
  // Both paws hold the acorn. Annoyed she takes it away from you; gloating she holds it to her cheek.
  const [ax, ay, at] = an ? [66, 182, -24] : gl ? [128, 164, 22] : pl ? [100, 166, 6] : [100, 178, -6];
  const paw = (x: number, m: number) => `<g transform="translate(${x} 0) scale(${m} 1)">${p('M-60 62C-58 40 -48 26 -34 22C-24 26 -20 38 -26 52L-34 66Z', 'url(#dtC)', 4, '#2a1b45')}${p('M-34 30C-30 10 -18 -4 -2 -6C6 -7 11 -2 8 3C13 4 13 11 8 12C11 16 8 21 2 20C-6 30 -14 34 -34 42Z', 'url(#dtF)', 3.8, INK)}${p('M-38 20C-30 18 -22 30 -26 46L-34 50C-30 38 -34 28 -42 24Z', '#8d6cba', 3.4, '#2a1b45')}${l('M8 3Q3 4 0 3M8 12Q3 12 0 11', 2.4, INK)}</g>`;
  const acorn = turn(at, ax, ay, `<g transform="translate(${ax} ${ay})">${p('M-19 -4C-19 14 -8 24 0 29C8 24 19 14 19 -4Z', 'url(#dtA)', 4, INK)}${p('M6 -2C8 8 6 16 2 23C12 16 15 8 14 -3Z', '#f4c27c', 0, '', 'opacity=".8"')}${p('M-23 -3C-22 -17 -10 -22 0 -22C10 -22 22 -17 23 -3C12 1 -12 1 -23 -3Z', '#7a4a25', 4, INK)}${l('M-14 -5L-7 -18M-4 -3L3 -20M6 -3L13 -17M-18 -10H18', 1.8, '#4f2c13')}${l('M0 -22Q1 -29 6 -31', 4.4, INK)}${paw(-19, 1)}${paw(19, -1)}</g>`);
  return defs + bg + body + turn(tilt, 100, 160, ears + p(head, 'url(#dtF)') + face + cheeks + round(76, 12.5, true) + round(125, 11.5, false) + brow + nose + mouth, 0, dy) + acorn;
}
