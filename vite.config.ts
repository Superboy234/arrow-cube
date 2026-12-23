import { defineConfig } from 'vite';
// offline：音色與字型全部塞進程式，再由 tools/offline.mjs 併成一個 HTML
export default defineConfig(({ mode }) => mode === 'offline'
  ? { base: './', publicDir: false, build: { outDir: 'dist-offline', target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 1e5 } }
  : { base: './', build: { target: 'es2022', chunkSizeWarningLimit: 800 } });
