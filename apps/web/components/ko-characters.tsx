import type { ReactNode } from 'react';

/** One small character for each way to lose a stock. Flat colours and thick outlines only: they sit over the game with no soft edges. */
export type Character = 'star' | 'rocket' | 'blast' | 'pit' | 'glass' | 'anvil' | 'crate' | 'ghost' | 'heart';

const INK = '#12091f';
const Eye = ({ x, y, r = 7, look = [0, 0] }: { x: number; y: number; r?: number; look?: [number, number] }) => (
  <><circle cx={x} cy={y} r={r} fill="#fff" stroke={INK} strokeWidth="3" /><circle cx={x + look[0]} cy={y + look[1]} r={r * 0.45} fill={INK} /></>
);
const Dizzy = ({ x, y }: { x: number; y: number }) => <path d={`M${x - 6} ${y - 6}l12 12m0-12l-12 12`} stroke={INK} strokeWidth="5" strokeLinecap="round" />;
const Mouth = ({ d, fill = 'none' }: { d: string; fill?: string }) => <path d={d} fill={fill} stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />;

const DRAWINGS: Record<Character, ReactNode> = {
  // Knocked out cold, with stars of its own.
  star: <>
    <path d="M60 8l15 33 36 4-27 25 8 36-32-18-32 18 8-36L9 45l36-4z" fill="#ffdc3c" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M60 20l10 24 24 3-14 4-20-6z" fill="#fff3a6" />
    <Dizzy x={47} y={56} /><Dizzy x={73} y={56} /><Mouth d="M50 76q5-7 10 0t10 0" />
    <path className="twinkle" d="M16 12l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM104 84l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff" stroke={INK} strokeWidth="2.5" />
  </>,
  // Off through the ceiling.
  rocket: <>
    <path className="flicker" d="M46 88l-6 26 12-9 8 13 8-13 12 9-6-26z" fill="#ff8a2b" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
    <path d="M42 64L20 90l24-4zM78 64l22 26-24-4z" fill="#ff4f5e" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M60 4c22 20 26 52 18 84H42C34 56 38 24 60 4z" fill="#e9f1ff" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M60 4c9 8 15 18 19 28H41c4-10 10-20 19-28z" fill="#ff4f5e" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <Eye x={51} y={50} look={[0, -3]} /><Eye x={69} y={50} look={[0, -3]} /><Mouth d="M53 68q7 8 14 0z" fill="#ff8fa0" />
  </>,
  // Drawn coming from the left. The right side gets its mirror image.
  blast: <>
    <path d="M58 4l11 25 25-13-7 27 29 5-24 16 18 22-29-3 2 29-21-18-16 24-7-28-27 9 12-26L2 62l26-8L12 30l28 5z" fill="#ff5a2b" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M60 28l7 14 16-5-4 16 15 5-14 8 6 14-16-2-4 14-10-11-12 10-2-15-14-1 9-12-9-12 15-2z" fill="#ffd23c" />
    <Eye x={52} y={56} look={[3, 1]} /><Eye x={74} y={56} look={[3, 1]} /><path d="M42 44l14 5m28-5l-14 5" stroke={INK} strokeWidth="5" strokeLinecap="round" /><Mouth d="M50 72h26l-4 10H55z" fill="#fff" />
  </>,
  // Something lives down there, and it is full.
  pit: <>
    <path d="M14 118V66q0-46 46-46t46 46v52z" fill="#7b4dff" stroke={INK} strokeWidth="5" />
    <path d="M30 30L18 8l24 12zM90 30l12-22-24 12z" fill="#5a2fe0" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <Eye x={43} y={52} r={10} look={[0, -4]} /><Eye x={77} y={52} r={10} look={[0, -4]} />
    <path d="M28 76h64q-4 30-32 30T28 76z" fill="#2a0f45" stroke={INK} strokeWidth="4" /><path d="M34 77l7 11 7-11zM72 77l7 11 7-11z" fill="#fff" /><path d="M48 99q12-12 24 0-12 8-24 0z" fill="#ff6f91" />
  </>,
  // Face first into the screen.
  glass: <>
    <path d="M60 60L8 14M60 60L110 8M60 60L4 74M60 60L116 70M60 60L34 116M60 60L88 114M60 60L62 2" stroke="#d9f6ff" strokeWidth="4" strokeLinecap="round" />
    <path d="M30 34L60 24 88 34 100 62 80 90 46 92 24 68z" fill="none" stroke="#d9f6ff" strokeWidth="4" />
    <circle cx="60" cy="60" r="29" fill="#62d4ff" stroke={INK} strokeWidth="5" /><ellipse cx="60" cy="66" rx="15" ry="9" fill="#a9eaff" />
    <Dizzy x={48} y={52} /><path d="M66 52h13" stroke={INK} strokeWidth="5" strokeLinecap="round" /><Mouth d="M50 70q10-8 20 0" /><path d="M62 69h10v9q-5 5-10 0z" fill="#ff6f91" stroke={INK} strokeWidth="3" />
  </>,
  // Straight down.
  anvil: <>
    <path d="M14 34h92v14q-20 2-28 18l2 20H40l2-20Q34 50 14 48z" fill="#8c93b8" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><path d="M28 86h64v16H28z" fill="#626a94" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><path d="M20 39h60" stroke="#d5daf2" strokeWidth="4" strokeLinecap="round" />
    <path d="M44 4v18M60 0v22M76 4v18" stroke="#ff5fd2" strokeWidth="5" strokeLinecap="round" />
    <Eye x={50} y={58} look={[0, 3]} /><Eye x={70} y={58} look={[0, 3]} /><path d="M41 47l12 4m26-4l-12 4" stroke={INK} strokeWidth="5" strokeLinecap="round" /><Mouth d="M52 75h16" />
  </>,
  crate: <>
    <path d="M16 46l10-30 34 10 34-12 10 32z" fill="#e0a25a" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><path d="M18 46h84v62H18z" fill="#c67f36" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M18 60h84M18 96h84" stroke={INK} strokeWidth="3" /><Eye x={46} y={72} look={[2, -2]} /><Eye x={74} y={72} look={[2, -2]} /><Mouth d="M46 86q14 10 28 0" />
    <path className="twinkle" d="M60 0l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="#7dff9b" stroke={INK} strokeWidth="3" />
  </>,
  // Did it to itself.
  ghost: <>
    <path d="M18 112V58q0-42 42-42t42 42v54l-14-10-14 10-14-10-14 10-14-10z" fill="#f3f1ff" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><ellipse cx="60" cy="9" rx="20" ry="6" fill="none" stroke="#ffdc3c" strokeWidth="5" />
    <Eye x={46} y={54} look={[-3, 2]} /><Eye x={74} y={54} look={[-3, 2]} /><Mouth d="M50 76q10-8 20 0" /><path d="M86 36q8 10 0 15-8-5 0-15z" fill="#62d4ff" stroke={INK} strokeWidth="3" />
  </>,
  heart: <>
    <path d="M60 110L16 64Q0 40 18 22q20-16 42 8 22-24 42-8 18 18 2 42z" fill="#ff4f7b" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><path d="M60 30l-10 18 16 12-14 16 12 12-4 20" fill="none" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
    <Eye x={35} y={48} look={[3, 1]} /><Eye x={84} y={48} look={[-3, 1]} /><path d="M25 35l15 5m54-5l-15 5" stroke={INK} strokeWidth="5" strokeLinecap="round" /><Mouth d="M30 66q6-6 12 0" /><Mouth d="M78 66q6-6 12 0" />
  </>,
};

export const KoCharacter = ({ kind }: { kind: Character }) => <svg className="ko-art" viewBox="0 0 120 120" aria-hidden="true">{DRAWINGS[kind]}</svg>;
