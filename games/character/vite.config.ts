import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { itemEditor } from './tools/item-editor';

export default defineConfig({
    root: __dirname,
    base: './',
    publicDir: false,
    resolve: { alias: { core: resolve(__dirname, '../../core'), '@core': resolve(__dirname, '../../core') } },
    plugins: [itemEditor(__dirname)],
    server: {
        host: '127.0.0.1', port: 8010, strictPort: true,
        watch: { ignored: ['**/weapons/items.json', '**/weapons/items.json.tmp', '**/weapons/assets/*.glb'] },
    },
    build: { outDir: resolve(__dirname, 'dist'), emptyOutDir: true, assetsInlineLimit: 0 },
});
