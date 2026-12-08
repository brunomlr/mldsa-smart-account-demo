import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Static build: `npm run build -w app` writes app/dist, which any static host can serve.
// The app reads ../packages/core, ../contracts, ../scripts and ../deployments at build time;
// the repo root is a workspace root, so Vite allows those paths without extra config.
// Two pages: the interactive demo (index.html) and the draft docs page (docs.html).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        docs: fileURLToPath(new URL('./docs.html', import.meta.url)),
      },
    },
  },
});
