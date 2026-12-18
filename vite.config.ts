import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // relative paths: works at https://dhruvppack.github.io/family-expense-app-bel/
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Family Expense App',
        short_name: 'Expenses',
        description: 'Private family expense tracker',
        theme_color: '#0F6E66',
        background_color: '#F4F6F8',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/xlsx-*.js'],
        // hash routing: no deep links to fall back for; Microsoft sign-in and Graph are never cached
        navigateFallback: null,
        runtimeCaching: [],
      },
    }),
  ],
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
