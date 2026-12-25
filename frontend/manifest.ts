import type { ManifestOptions } from 'vite-plugin-pwa';
import { APP_NAME } from './src/lib/app-name.ts';

/** What phones and computers show when the app is installed. The server puts in the name an owner saved. */
export const manifest: Partial<ManifestOptions> = {
  id: '/',
  name: APP_NAME,
  short_name: APP_NAME,
  description: 'A place to listen to music, also without internet.',
  lang: 'en',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#0a0a0a',
  theme_color: '#0a0a0a',
  categories: ['music', 'entertainment'],
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  shortcuts: ['Search', 'Library', 'Downloads'].map((name) => ({
    name,
    url: `/${name.toLowerCase()}`,
    icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  })),
};

/**
 * iPhones show a picture while an installed app starts, and only one of exactly their size: width and
 * height in points, and pixels per point. After adding one: npm run icons:app
 */
export const startupImages = [
  [320, 568, 2],
  [375, 667, 2],
  [414, 736, 3],
  [375, 812, 3],
  [414, 896, 2],
  [414, 896, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
].map(([width = 0, height = 0, ratio = 0]) => ({
  width,
  height,
  ratio,
  file: `/icons/startup-${String(width)}x${String(height)}@${String(ratio)}.png`,
}));
