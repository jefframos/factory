import { defineConfig } from 'vite';
import { resolve } from 'path';

// Bike builds on its own (on the character package it imports, as eggs and lava do), or through the root's .env GAME switch:
//   npm --prefix games/bike run dev        (or GAME=bike in .env, then npm run dev from the root)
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
    server: { host: '127.0.0.1', port: 8014, strictPort: true },
    build: { outDir: resolve(__dirname, 'dist'), emptyOutDir: true, assetsInlineLimit: 0 },
});
