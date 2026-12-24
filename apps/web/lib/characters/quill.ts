// Professor Quill, a porcupine among his books. He looks at you over his glasses.
import { down, eye, g, inside, l, moods, o, p, turn } from './kit';

const INK = '#2b1b17';
export function quill(mood: string) {
  const { an, pl, gl } = moods(mood), tilt = an ? -5 : gl ? 9 : pl ? 4 : 0, dy = an ? 6 : gl ? 0 : pl ? 2 : 3;
  const defs = g('qlB', ['#8fa3da', '#5f73b4', '#3e4c86'], down) + g('qlF', ['#d8b48c', '#b0835d', '#7a5239']) + g('qlM', ['#fbeeda', '#e3c9a6', '#b59070']) + g('qlT', ['#5f9270', '#3c6a50', '#23432f']) + g('qlQ', ['#6b4a3a', '#3f2a22', '#281913'], [1, 0, 0, 1]);
  const book = (x: number, y: number, w: number, h: number, c: string) => p(`M${x} ${y - h}H${x + w}V${y}H${x}Z`, c) + p(`M${x} ${y - h + 6}H${x + w}V${y - h + 9}H${x}Z`, '#e8d9a0');
  const shelf = (y: number, books: Array<[number, number, number, string]>) => books.map(([x, w, h, c]) => book(x, y, w, h, c)).join('') + p(`M0 ${y}H200V${y + 6}H0Z`, '#33406f');
  const bg = p('M0 0H200V200H0Z', 'url(#qlB)') + `<g opacity=".42">${shelf(58, [[2, 10, 44, '#b4514a'], [14, 8, 38, '#d0a24a'], [24, 12, 47, '#4d8a78'], [40, 8, 40, '#b4514a'], [150, 10, 40, '#4d8a78'], [162, 9, 47, '#d0a24a'], [173, 12, 38, '#b4514a'], [187, 9, 44, '#4d8a78']])}${shelf(122, [[0, 10, 42, '#4d8a78'], [12, 11, 48, '#d0a24a'], [178, 9, 46, '#b4514a'], [189, 10, 40, '#d0a24a']])}</g>` + o(190, 14, 52, 46, '#ffe9b0', 0, '', 'opacity=".22"');
  // Each quill on its own: dark, with a light band and a light tip. They rise when he is cross and lie back when he is pleased with himself.
  const up = an ? 15 : pl ? 3 : gl ? -4 : 0;
  const one = `<g id="qlS"><path d="M-9 0Q-8 -27 2 -50Q10 -25 9 0Z" fill="url(#qlQ)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M-5.6 -30L2 -48L6.5 -30Q0 -33.5 -5.6 -30Z" fill="#f5e6c6"/><path d="M-8 -15Q0 -18.5 8.3 -15V-20Q0 -23.5 -7.2 -20Z" fill="#c9a77c"/></g>`;
  const spine = (deg: number, root: number, len: number) => `<use href="#qlS" transform="translate(112 104) rotate(${deg.toFixed(1)}) translate(0 ${-root}) scale(1 ${(len / 50).toFixed(2)})"/>`;
  const fan = (from: number, to: number, count: number, root: number, len: number, wave: number) => Array.from({ length: count }, (_, i) => spine(from + (to - from) * i / (count - 1), root, len + up + wave * Math.sin(i * 2.3))).join('');
  const back = gl ? 14 : an ? -2 : 6, quills = fan(-74 + back, 128 + back, 15, 36, 50, 5) + fan(-64 + back, 116 + back, 13, 32, 38, 4) + fan(-52 + back, 100 + back, 11, 30, 25, 3);
  const body = p('M10 208C14 180 34 164 66 158H138C168 164 186 180 190 208Z', 'url(#qlT)', 5, '#14291d') + `<g opacity=".28">${l('M24 200L60 164M44 206L88 164M150 206L176 180M120 206L160 166M160 168L186 200M136 170L168 206', 1.6, '#cfe6c8')}</g>`
    + p('M72 156L100 206L132 156Z', '#fbf4e4', 3.6, '#14291d') + p('M72 156L100 206L92 170Z', '#cfc4b0') + p('M66 156L60 176L74 182L70 190L92 208H100Z', '#2f5641', 4, '#14291d') + p('M138 156L146 174L132 182L136 190L112 208H100Z', '#4f8263', 4, '#14291d')
    + p('M101 172L78 160C74 168 74 178 78 186ZM101 172L125 160C129 168 129 178 125 186Z', '#c43c3f', 3.6, '#4d1218') + p('M101 170L122 162C125 166 126 170 126 173Z', '#ef7d6c') + p('M95 166H108L109 179H94Z', '#a62d35', 3.4, '#4d1218');
  const head = 'M110 54C134 54 150 72 150 98C151 126 140 150 118 158C104 163 84 164 72 156C60 148 58 134 66 124C72 114 72 104 72 92C72 70 88 54 110 54Z';
  const face = inside('qlI', head, p('M58 84C76 96 74 118 66 132C80 162 112 164 138 146V180H50Z', '#5a3626', 0, '', 'opacity=".38"') + p('M122 56C146 62 152 84 150 112C142 88 134 72 116 62Z', '#f7ddb2', 0, '', 'opacity=".75"')
    + p('M76 114C90 104 112 110 118 126C122 144 108 162 86 164C60 162 56 142 62 130C66 122 70 118 76 114Z', 'url(#qlM)') + p('M60 140C70 154 96 156 116 138C116 156 100 166 80 164C66 162 58 152 60 140Z', '#a77f5f', 0, '', 'opacity=".5"')) + p(head, 'none', 5, INK);
  const ear = p('M140 74C142 58 158 54 165 64C171 76 162 90 149 90Z', 'url(#qlF)', 4.4, INK) + p('M148 76C150 68 157 66 160 71C162 78 157 83 151 83Z', '#8d5648');
  const nose = p('M56 124C54 114 64 108 74 111C83 114 84 124 77 130C69 135 58 133 56 124Z', '#33201d', 3.4, INK) + p('M66 113C73 112 78 116 78 121C74 117 70 116 65 117Z', '#a98a84') + l('M60 126Q62 129 65 128', 2, '#6d4a45');
  const lids = '#c4966c', cut = (side: number): [number, number] => an ? (side < 0 ? [-0.5, 0.2] : [0.25, -0.45]) : gl ? [0.12, 0.02] : [-0.12, -0.16];
  const eyes = eye({ x: 84, y: 92, rx: 9.5, ry: 10.5, iris: '#7b9b3f', lid: lids, ink: INK, cut: cut(-1), look: [-1.5, an ? 0 : 1], smile: pl, under: '#7a5239' }) + eye({ x: 119, y: 92, rx: 12.5, ry: 12, iris: '#7b9b3f', lid: lids, ink: INK, cut: cut(1), look: [-2, an ? 0 : 1], smile: pl, under: '#7a5239' });
  const b = an ? [6, 9] : gl ? [-6, -2] : pl ? [-5, -5] : [0, 0], tuft = (x: number, y: number, m: number, r: number) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${m} 1)">${p('M-13 5C-14 -3 -2 -8 9 -6L17 -9L14 -3L20 -1L13 2C6 0 -4 1 -13 5Z', '#f3e6cd', 2.8, INK)}</g>`;
  const brows = tuft(83, 77 + b[0]!, -0.75, an ? 24 : gl ? -8 : -4) + tuft(121, 75 + b[1]!, 1, an ? -22 : gl ? -14 : 4);
  const lens = (x: number, y: number, r: number) => p(`M${x - r} ${y}H${x + r}A${r} ${r * 0.95} 0 0 1 ${x - r} ${y}Z`, '#eaf6ff', 0, '', 'opacity=".5"') + p(`M${x + r * 0.2} ${y + 1}L${x - r * 0.35} ${y + r * 0.8}L${x - r * 0.65} ${y + r * 0.62}L${x - r * 0.25} ${y + 1}Z`, '#fff', 0, '', 'opacity=".85"') + p(`M${x - r} ${y}H${x + r}A${r} ${r * 0.95} 0 0 1 ${x - r} ${y}Z`, 'none', 3.4, '#8a5f14') + l(`M${x - r} ${y}H${x + r}`, 1.4, '#ffdf83');
  const glasses = l('M131 108L148 100', 3, '#8a5f14') + lens(80, 108, 11) + lens(117, 108, 14) + l('M91 109Q97 104 103 109', 3.4, '#8a5f14');
  const mouth = pl ? p('M70 140Q86 146 108 136Q106 156 86 156Q72 154 70 140Z', '#6d2a2a', 3.4, INK) + p('M76 142L82 143.5L81 149H77Z', '#fffdf4', 1.6, INK) : an ? l('M68 134V139M72 148Q88 138 106 146', 4, INK) : gl ? l('M68 134Q70 142 80 144Q100 146 114 130M110 128Q115 128 117 133', 4, INK) : l('M68 134Q69 141 78 143Q92 145 104 139', 4, INK);
  // The red pencil he marks everybody's drafts with
  const hand = gl || pl ? turn(gl ? -6 : 8, 30, 190, p('M22 128L30 112L38 128L38 206H22Z', '#d9443f', 3.6, INK) + p('M33 128V206H37V128Z', '#8e2226') + p('M22 128L30 112L38 128Q30 132 22 128Z', '#f3d6a8', 3, INK) + p('M27 118L30 112L33 118Z', '#7a1d22') + p('M8 212C6 190 10 172 22 166C30 162 44 162 50 168C56 172 56 180 52 184C54 194 50 206 46 214Z', 'url(#qlF)', 4.2, INK) + l('M50 169Q40 172 32 171M52 184Q42 184 34 182M50 195Q42 195 35 193', 2.6, INK) + p('M2 202H52L54 216H0Z', '#fbf4e4', 3.4, '#14291d')) : '';
  return `${defs}<defs>${one}</defs>` + bg + turn(tilt, 100, 165, quills, 0, dy) + body + turn(tilt, 100, 165, ear + p(head, 'url(#qlF)') + face + eyes + brows + glasses + nose + mouth, 0, dy) + hand;
}
