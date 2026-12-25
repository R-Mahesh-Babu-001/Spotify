import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { manifest } from './manifest.ts';

/** Puts code that only the admin area needs into its own folder. */
function chunkFileNames({ facadeModuleId, moduleIds }: { facadeModuleId: string | null; moduleIds: string[] }) {
  const ids = facadeModuleId ? [facadeModuleId] : moduleIds;
  const admin = ids.length > 0 && ids.every((id) => /\/features\/admin\/|\/music-metadata\//.test(id));
  return `assets/${admin ? 'admin/' : ''}[name]-[hash].js`;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'API_');
  const target = env.API_PROXY_TARGET ?? 'http://localhost:8000';
  const proxy = { '/api': target, '/ready': target };

  return {
    plugins: [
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
