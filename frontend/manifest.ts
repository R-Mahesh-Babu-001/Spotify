import type { ManifestOptions } from 'vite-plugin-pwa';

/** What phones and computers show when the app is installed. */
export const manifest: Partial<ManifestOptions> = {
  id: '/',
  name: 'Lowtide',
  short_name: 'Lowtide',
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
