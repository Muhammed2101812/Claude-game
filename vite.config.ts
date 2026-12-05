import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
  build: {
    target: 'es2022',
    sourcemap: 'hidden',
  },
  plugins: [
    VitePWA({
      // Kayıt `src/main.ts` içinde elle yapılır (yalnızca prod). Yeni sürüm bekler ve bir sonraki
      // açılışta etkinleşir: `skipWaiting` kapalı, oyun ortasında sayfa yenilenmez.
      registerType: 'prompt',
      injectRegister: false,
      // Geliştirme sunucusunda SW yok (`devOptions.enabled` varsayılan false).
      manifest: {
        name: 'Gelgit',
        short_name: 'Gelgit',
        description: 'Ay’ı sürükle, gelgiti yönet.',
        lang: 'tr',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0B1026',
        background_color: '#0B1026',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Uygulama kabuğu + tüm asset'ler precache. Kaynak haritaları (.map) dahil değildir.
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: true,
      },
    }),
  ],
});
