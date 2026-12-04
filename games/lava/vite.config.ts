import { defineConfig } from 'vite';
import { resolve } from 'path';

// Lava builds on its own (like the character package it uses), without the root config's .env GAME switch:
//   npx vite build --config games/lava/vite.config.ts      (or: npm --prefix games/lava run dev)
export default defineConfig({
    root: __dirname,
    base: './',
    publicDir: false,
    resolve: {
        alias: {
            core: resolve(__dirname, '../../core'),
            '@core': resolve(__dirname, '../../core'),
        },
    },
    server: { host: '127.0.0.1', port: 8011, strictPort: true },
    build: { outDir: resolve(__dirname, 'dist'), emptyOutDir: true, assetsInlineLimit: 0 },
});
