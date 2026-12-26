import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { manifest, startupImages } from './manifest.ts';
import { APP_NAME, CREDIT } from './src/lib/app-name.ts';

/** Puts code that only the admin area needs into its own folder. */
function chunkFileNames({ facadeModuleId, moduleIds }: { facadeModuleId: string | null; moduleIds: string[] }) {
  const ids = facadeModuleId ? [facadeModuleId] : moduleIds;
  const admin = ids.length > 0 && ids.every((id) => /\/features\/admin\/|\/music-metadata\//.test(id));
  return `assets/${admin ? 'admin/' : ''}[name]-[hash].js`;
}

const startupLinks = startupImages
  .map(
    ({ width, height, ratio, file }) =>
      `<link rel="apple-touch-startup-image" href="${file}" media="(device-width: ${String(width)}px) and (device-height: ${String(height)}px) and (-webkit-device-pixel-ratio: ${String(ratio)}) and (orientation: portrait)" />`,
  )
  .join('\n    ');

/** Fills in index.html, and moves the stylesheets below the splash screen, which must not wait for them. */
const indexPage: Plugin[] = [
  {
    name: 'index-page',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replaceAll('%APP_NAME%', APP_NAME)
          .replaceAll('%CREDIT%', CREDIT)
          .replace(/<!-- startup images.*?-->/, startupLinks),
    },
  },
  {
    name: 'index-page-styles',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        const links = html.match(/<link rel="stylesheet"[^>]*>/g) ?? [];
        const rest = links.reduce((page, link) => page.replace(link, ''), html);
        return rest.replace(/<!-- stylesheets.*?-->/, links.join('\n    ')).replace(/\s*<!--[\s\S]*?-->/g, '');
      },
    },
  },
];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'API_');
  // The browser tests have an API of their own: backend/tests/serve.py
  const target = mode === 'browser-tests' ? 'http://localhost:8001' : (env.API_PROXY_TARGET ?? 'http://localhost:8000');
  const proxy = { '/api': target, '/ready': target, '/health': target };

  return {
    plugins: [
      indexPage,
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        injectRegister: false, // features/pwa/update.ts does it.
        manifest,
        includeManifestIcons: false,
        injectManifest: {
          // Everybody downloads these on the first visit. assets/admin is kept when somebody uses it.
          globPatterns: ['index.html', 'icon.svg', 'assets/*.{js,css}', 'assets/plus-jakarta-sans-latin-wght-normal*.woff2'],
        },
      }),
    ],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
    // No files inside the CSS: the security policy allows fonts only from our own address.
    build: { assetsInlineLimit: 0, rolldownOptions: { output: { chunkFileNames } } },
    test: { environment: 'jsdom', globals: true, setupFiles: './src/test-setup.ts' },
  };
});
