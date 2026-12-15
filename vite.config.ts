import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Rutas relativas: la app funciona igual en GitHub Pages, Netlify o una subcarpeta.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      // ".mjs" incluye el lector de PDF, para que funcione también sin internet.
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,png,svg}'],
        // El lector OCR (unos 5 MB) no se descarga al instalar la app: se baja de la misma
        // página la primera vez que se usa y queda guardado para usarlo sin internet.
        globIgnores: ['ocr/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'lector-ocr' },
          },
        ],
      },
      manifest: {
        name: 'Mi Moto Maxim',
        short_name: 'Mi Moto',
        description: 'Ingresos y gastos del conductor de moto. Todo queda en tu celular.',
        lang: 'es-CO',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#0f766e',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
