/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Incluye las fuentes y fotos para que la app se vea igual sin conexión. El HTML NO se
        // guarda aquí: si se guardaba mientras Cloudflare cambiaba de versión, quedaba apuntando a
        // un archivo que ya no existe y la página salía en blanco hasta la siguiente publicación.
        globPatterns: ['**/*.{js,css,png,jpg,svg,ttf,woff2}'],
        // Lectores de QR y de texto, y detector de caras (pesados): se bajan al usarse, no con la app.
        globIgnores: [
          '**/node_modules/**/*',
          '**/pdf-*.js',
          '**/jsQR-*.js',
          '**/face-api*.js',
          '**/tesseract*.js',
          '**/worker.min-*.js',
          '**/*.worker-*.js',
        ],
        navigateFallback: null,
        runtimeCaching: [
          {
            // Las páginas siempre se piden a la red primero; la copia guardada es solo para cuando
            // no hay conexión.
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: { cacheName: 'paginas', networkTimeoutSeconds: 4 },
          },
        ],
      },
      manifest: {
        name: 'ORGANICE',
        short_name: 'ORGANICE',
        description: 'Organiza tu fiesta completa en un solo lugar.',
        lang: 'es-MX',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
