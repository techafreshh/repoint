import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The SPA is served by Fastify through the existing @fastify/static mount
// (root public, prefix /static/), so the build lands in public/spa under the
// /static/spa/ base. In dev, Vite runs on its own port and proxies the
// server-owned paths so the session cookie and API stay on one origin.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), tailwindcss()],
  base: '/static/spa/',
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL('../public/spa', import.meta.url)),
    emptyOutDir: true,
    // CSP allows img-src 'self' only: never inline assets as data: URLs.
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/auth': 'http://127.0.0.1:3000',
      '/account': 'http://127.0.0.1:3000',
      '/dev-login': 'http://127.0.0.1:3000',
      '/logout': 'http://127.0.0.1:3000',
      '/static': 'http://127.0.0.1:3000',
    },
  },
});
