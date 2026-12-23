import { renderPath, type Pictured } from '../lib/art';

/** A fighter's large picture, or nothing where there is only a head icon. */
export function Render({ f, size = 'm' }: { f: Pictured & { name: string }; size?: 'l' | 'm' }) {
  const src = renderPath(f, size === 'm');
  return src ? <img className={`render ${size}`} src={src} alt={f.name} loading="lazy" decoding="async" /> : null;
}
