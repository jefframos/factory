import { defineConfig } from 'vite';
import { resolve } from 'path';

// Eggs builds on its own (like lava, on the character package it imports), or through the root's .env GAME switch:
//   npx vite build --config games/eggs/vite.config.ts      (or: npm --prefix games/eggs run dev)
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
    server: { host: '127.0.0.1', port: 8012, strictPort: true },
    build: { outDir: resolve(__dirname, 'dist'), emptyOutDir: true, assetsInlineLimit: 0 },
});
