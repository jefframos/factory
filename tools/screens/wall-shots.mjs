// wall-shots.mjs
//
// Screenshots of WALLBREAK at the screen sizes platforms review it at, for each stage of the game and each window, so its
// readability can be checked at a glance (CrazyGames: a Chromebook not in fullscreen, ~800x420; an iPhone 15 in Safari,
// landscape, with its app banner on top).
//
//   node tools/screens/wall-shots.mjs                 all sizes, stages and windows -> games/wall/screenshots/latest/
//   node tools/screens/wall-shots.mjs --out before    into games/wall/screenshots/before/
//   node tools/screens/wall-shots.mjs --only chromebook --stage mid
//   node tools/screens/wall-shots.mjs --url http://localhost:8000/   a dev server already running (GAME=wall)
//
// Starts its own dev server (GAME from .env must be wall), writes a save for each stage into the page's localStorage before
// the game loads (the local build's MockPlatform saves there), and opens the windows through window.__wallShots (WallScene,
// dev builds only). Browser: playwright-core with the Chromium of the Playwright cache, as tools/playtest does.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : fallback;
};
const OUT = path.join(ROOT, 'games', 'wall', 'screenshots', arg('out', 'latest'));

/** The sizes: CSS pixels, device pixel ratio, touch. */
const VIEWPORTS = {
    // CrazyGames' Chromebook, not fullscreen (their note: ~800x420).
    chromebook: { width: 800, height: 420, scale: 1, touch: false },
    // The desktop page's game frame on a laptop (their second screenshot).
    laptop: { width: 870, height: 550, scale: 1, touch: false },
    // iPhone 15, Safari landscape, with CrazyGames' app banner over the page (their screenshots: ~886x283 CSS).
    iphone15: { width: 880, height: 285, scale: 3, touch: true },
    // iPhone 15 upright (Safari's bars and the banner taken off).
    'iphone15-upright': { width: 393, height: 600, scale: 3, touch: true },
    // A big desktop window, to see nothing got worse there.
    desktop: { width: 1366, height: 700, scale: 1, touch: false },
};

const now = Date.now();
const base = { version: 1, steps: [], played: true, worn: {}, seen: {}, held: '', looks: [], fight: false, farming: false, offers: 3, fights: 0, at: now, relics: {}, bought: [], ranks: {}, gemsBackPaid: true, buyMode: 1, rankLevels: true, boosts: [], medals: 0, runMedals: 0, rewinds: 0 };
/** The game's stages, as saves. */
const STAGES = {
    early: { ...base, wall: 6, best: 6, cash: 180, punch: 4, bricks: 6, crew: { chick: 3 }, playSec: 120 },
    mid: { ...base, wall: 18, best: 18, cash: 371000, punch: 11, bricks: 130, crew: { chick: 14, beaver: 8, hog: 2 }, boosts: ['high-five', 'lucky', 'sharp-eye'], gems: 4, ranks: { chick: 1, beaver: 1 }, runMedals: 39, playSec: 1500, fights: 3 },
    late: { ...base, wall: 48, best: 60, cash: 67.1e9, punch: 15, bricks: 564, crew: { chick: 35, beaver: 29, hog: 38, monkey: 25, cow: 12, panda: 4 }, boosts: ['high-five', 'lucky', 'sharp-eye', 'team-spirit', 'long-combo', 'high-five-2', 'lucky-2', 'team-spirit-2', 'iron-fists'], gems: 29, ranks: { chick: 41, beaver: 12, hog: 3 }, medals: 300, runMedals: 305, rewinds: 2, relics: {}, playSec: 9000, fights: 14 },
};

/** What's shown, one shot each: a name and what to do first (in the page; `shots` is window.__wallShots). */
const SCENES = [
    ['hud', null],
    ['tray-menu', (shots) => shots.hud.tray.setOpen?.(true)],
    ['crew', (shots) => shots.hud.crewPanel.setOpen(true)],
    ['relics', (shots) => shots.hud.relicPanel.setOpen(true)],
    ['rewind', (shots) => shots.hud.rewindPopup.setOpen(true)],
    ['wardrobe', (shots) => shots.hud.wardrobe.setOpen(true)],
    ['shop', (shots) => shots.hud.shopPanel.setOpen(true)],
    ['settings', (shots) => shots.hud.settingsPanel.setOpen(true)],
    ['wheel', (shots) => shots.hud.wheel.popup.show()],
    ['boss-defeated', (shots) => shots.boss()],
    ['free-upgrade', (shots) => { shots.progress.spend(shots.progress.cash - 10); shots.free(); }],
    ['chest-bubble', (shots) => shots.float('chest')],
    ['chest-offer', (shots) => {
        shots.float('chest');
        // (A frame for it to be placed, then its tap.)
        return new Promise((resolve) => setTimeout(() => {
            const floater = shots.hud.floater;
            floater.emit('pointerdown', { stopPropagation() {} });
            resolve();
        }, 600));
    }],
    ['away', (shots) => shots.away()],
];

let vite;
async function main() {
    const only = arg('only');
    const stageOnly = arg('stage');
    const sceneOnly = arg('scene');
    const url = arg('url') ?? await startServer();
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch({
        executablePath: findChrome(),
        headless: true,
        args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    try {
        for (const [viewName, view] of Object.entries(VIEWPORTS)) {
            if (only && only !== viewName) continue;
            for (const [stageName, save] of Object.entries(STAGES)) {
                if (stageOnly && stageOnly !== stageName) continue;
                for (const [sceneName, act] of SCENES) {
                    if (sceneOnly && sceneOnly !== sceneName) continue;
                    const file = path.join(OUT, `${viewName}__${stageName}__${sceneName}.png`);
                    try {
                        await shoot(browser, url, view, save, act, file);
                        console.log('shot', path.relative(ROOT, file));
                    } catch (error) {
                        console.warn('FAILED', viewName, stageName, sceneName, error.message);
                    }
                }
            }
        }
    } finally {
        await browser.close();
        vite?.kill();
    }
}

async function shoot(browser, url, view, save, act, file) {
    const context = await browser.newContext({
        viewport: { width: view.width, height: view.height },
        deviceScaleFactor: view.scale,
        hasTouch: view.touch,
        isMobile: view.touch,
    });
    const page = await context.newPage();
    await page.addInitScript((data) => {
        localStorage.setItem('wall.save', data);
    }, JSON.stringify({ ...save, at: Date.now() }));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__wallShots, null, { timeout: 90000 });
    // (The models and the loading screen.)
    await page.waitForTimeout(4000);
    // The first tap starts play (a punch, in the middle of the wall).
    await page.mouse.click(view.width / 2, view.height / 2);
    await page.waitForTimeout(1500);
    if (act) {
        await page.evaluate(`(${act.toString()})(window.__wallShots)`);
        await page.waitForTimeout(1300);
    }
    await page.screenshot({ path: file });
    await context.close();
}

async function startServer() {
    const port = await freePort();
    const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    vite = spawn(process.execPath, [viteBin, '--port', String(port), '--strictPort'], { cwd: ROOT, env: { ...process.env, PLAYTEST_SERVER: '1' } });
    await new Promise((resolve, reject) => {
        let output = '';
        const timer = setTimeout(() => reject(new Error(`vite didn't start:\n${output.slice(-2000)}`)), 60000);
        const onData = (data) => {
            output += data;
            if (/Local:\s+http/.test(output.replace(/\x1b\[[0-9;]*m/g, ''))) {
                clearTimeout(timer);
                resolve();
            }
        };
        vite.stdout.on('data', onData);
        vite.stderr.on('data', onData);
    });
    return `http://localhost:${port}/`;
}

function freePort() {
    return new Promise((resolve) => {
        const server = net.createServer();
        server.listen(0, () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

function findChrome() {
    if (process.env.PLAYTEST_CHROME) return process.env.PLAYTEST_CHROME;
    try {
        const own = chromium.executablePath();
        if (own && fs.existsSync(own)) return own;
    } catch {
        // (None of its own.)
    }
    const cache = process.env.PLAYWRIGHT_BROWSERS_PATH
        ?? (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
            : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
                : path.join(os.homedir(), '.cache', 'ms-playwright'));
    const relative = process.platform === 'win32' ? ['chrome-win64', 'chrome.exe']
        : process.platform === 'darwin' ? ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium']
            : ['chrome-linux', 'chrome'];
    const found = fs.existsSync(cache) ? fs.readdirSync(cache).filter((name) => name.startsWith('chromium-')).sort().reverse()
        .map((name) => path.join(cache, name, ...relative)).find((file) => fs.existsSync(file)) : undefined;
    if (!found) throw new Error('No Chromium: npx playwright install chromium');
    return found;
}

main().catch((error) => {
    console.error(error);
    vite?.kill();
    process.exit(1);
});
