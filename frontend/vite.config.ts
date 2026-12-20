/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  envDir: '..',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'robots.txt',
        'icons/icon-192.png',
        'icons/icon-512.png',
      ],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}', '**/*-latin-*.woff2'],
        globIgnores: [
          '**/vendor-charts-*.js',
          '**/*-cyrillic*',
          '**/*-greek*',
          '**/*-vietnamese*',
        ],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/vendor-charts-.*\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'charts-chunk-cache',
            },
          },
        ],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/robots\.txt$/],
      },
      manifest: {
        name: 'SplitIt — Shared Expenses in ₹',
        short_name: 'SplitIt',
        description:
          'Mobile-first group expense splitting in Indian Rupees with exact paise math and UPI settle-up.',
        theme_color: '#0B1020',
        background_color: '#0B1020',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-supabase',
              test: /node_modules[/\\]@supabase/,
              priority: 30,
            },
            {
              name: 'vendor-charts',
              test: /node_modules[/\\](?:recharts|d3-.*|victory-vendor)/,
              priority: 27,
            },
            {
              name: 'vendor-motion',
              test: /node_modules[/\\]framer-motion/,
              priority: 25,
            },
            {
              name: 'vendor-react',
              test: /node_modules[/\\](?:react|react-dom|react-router|react-router-dom|@tanstack)/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    globals: false,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
