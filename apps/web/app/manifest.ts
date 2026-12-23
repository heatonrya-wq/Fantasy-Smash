import type { MetadataRoute } from 'next';
import { getLook } from '../lib/api';
import { siteName } from '../lib/look';

export const dynamic = 'force-dynamic';

/** What a phone needs to install the site as an app, at /manifest.webmanifest: its name, colors and icons. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const look = await getLook(), name = siteName(look), color = look.background ?? '#080e2b';
  return {
    id: '/', name, short_name: name, start_url: '/', scope: '/', display: 'standalone', theme_color: color, background_color: color,
    icons: [
      ...(look.logoUrl ? [{ src: look.logoUrl, sizes: 'any' }] : []),
      { src: '/fs-192.png', sizes: '192x192', type: 'image/png' }, { src: '/fs-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/fs-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
