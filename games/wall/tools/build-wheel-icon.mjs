import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = `/@fs/${path.resolve(root, '../..', 'core').replace(/\\/g, '/')}`;
const browserPath = process.env.WHEEL_BROWSER || [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((candidate) => fs.existsSync(candidate));
if (!browserPath) throw new Error('Set WHEEL_BROWSER to a Chromium browser executable.');

const browser = await chromium.launch({ executablePath: browserPath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
    const page = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await page.goto(process.env.WALL_PREVIEW_URL || 'http://127.0.0.1:8015/?shop=1', { waitUntil: 'domcontentloaded' });
    const images = await page.evaluate(async (base) => {
        const { Game } = await import(`${base}/Game.ts`);
        const { LuckyWheel } = await import(`${base}/ui/wheel/LuckyWheel.ts`);
        const { bakedTexture } = await import(`${base}/ui/BakedIcon.ts`);
        await LuckyWheel.load();
        const find = (node) => node.constructor.name === 'WallHud' ? node : (node.children ?? []).map(find).find(Boolean);
        const deadline = Date.now() + 30000;
        let hud;
        while (!(hud = Game.APP?.stage && find(Game.APP.stage))) {
            if (Date.now() > deadline) throw new Error('Wall HUD did not load.');
            await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        const prizes = hud.wheel.prizes().map((prize) => ({ ...prize, label: '' }));
        await Promise.all(prizes.map((prize) => bakedTexture(prize.icon, 124)));
        const wheel = new LuckyWheel(prizes, undefined, 1);
        wheel.setButton(false, '');
        await Promise.resolve();
        const bounds = wheel.getLocalBounds().clone().pad(24);
        const layers = [[0], [1], [2, 3, 4]];
        const rendered = layers.map((visible) => {
            wheel.children.forEach((child, index) => { child.visible = visible.includes(index); });
            const texture = Game.APP.renderer.generateTexture(wheel, { region: bounds, resolution: 1 });
            const image = Game.APP.renderer.extract.canvas(texture).toDataURL('image/png');
            texture.destroy(true);
            return image;
        });
        wheel.destroy({ children: true });
        return rendered;
    }, core);
    for (const [index, name] of ['rim', 'disc', 'overlay'].entries()) {
        const source = Buffer.from(images[index].split(',')[1], 'base64');
        const resized = await sharp(source).resize(192, 192, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' }).png().toBuffer();
        if (name !== 'rim') {
            await sharp(resized).toFile(path.join(root, 'art', `wheel-mini-${name}.png`));
            continue;
        }
        const alpha = await sharp(resized).extractChannel('alpha').raw().toBuffer();
        const outline = Buffer.alloc(192 * 192 * 4);
        for (let y = 0; y < 192; y++) {
            for (let x = 0; x < 192; x++) {
                let opacity = 0;
                for (let dy = -3; dy <= 3; dy++) {
                    for (let dx = -3; dx <= 3; dx++) {
                        if (dx * dx + dy * dy > 9 || x + dx < 0 || x + dx >= 192 || y + dy < 0 || y + dy >= 192) continue;
                        opacity = Math.max(opacity, alpha[(y + dy) * 192 + x + dx]);
                    }
                }
                const pixel = (y * 192 + x) * 4;
                outline[pixel] = 18;
                outline[pixel + 1] = 18;
                outline[pixel + 2] = 24;
                outline[pixel + 3] = opacity;
            }
        }
        await sharp(outline, { raw: { width: 192, height: 192, channels: 4 } }).composite([{ input: resized }]).png().toFile(path.join(root, 'art', 'wheel-mini-rim.png'));
    }
} finally {
    await browser.close();
}