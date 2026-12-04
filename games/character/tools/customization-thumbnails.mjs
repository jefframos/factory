import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.CHROME_PATH ?? [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find(existsSync);
if (!chrome) throw new Error('Set CHROME_PATH to a Chromium browser executable');
const server = await createServer({
    configFile: resolve(root, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 8021, strictPort: true, open: false },
    plugins: [{
        name: 'customization-thumbnail-page',
        configureServer(vite) {
            vite.middlewares.use('/__thumbnails', async (_request, response, next) => {
                try {
                    response.setHeader('Content-Type', 'text/html');
                    response.end(await vite.transformIndexHtml('/__thumbnails', '<html><body><script type="module" src="/tools/thumbnail-page.ts"></script></body></html>'));
                } catch (error) { next(error); }
            });
        },
    }],
});
let browser;
try {
    await server.listen();
    browser = await chromium.launch({ executablePath: chrome, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(error));
    await page.goto('http://127.0.0.1:8021/__thumbnails');
    await page.waitForFunction(() => window.customizationThumbnails !== undefined);
    const jobs = await page.evaluate(() => window.customizationThumbnails.jobs());
    for (const job of jobs) {
        const data = await page.evaluate(({ pack, item, body }) => window.customizationThumbnails.render(pack, item, body), job);
        const path = resolve(root, 'raw-assets/non-preload', `${job.key}.png`);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, Buffer.from(data, 'base64'));
        console.log(`Captured ${job.key}`);
    }
} finally {
    await browser?.close();
    await server.close();
}
