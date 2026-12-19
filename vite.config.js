import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` produces a single, self-contained dist/index.html
// (including three.js and the Rapier WebAssembly) – ideal for sharing or playing offline.
// For a larger game with assets, simply remove the plugin.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
