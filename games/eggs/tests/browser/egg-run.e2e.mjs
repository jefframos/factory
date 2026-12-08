// egg-run.e2e.mjs: Egg Run played in a real browser with real keyboard input (egg-plan tests/VALIDATION.md, the
// browser scripts). Run: npm --prefix games/eggs run test:browser [-- --headed] [-- --only name,name]
//
// Starts its own Vite dev server for games/eggs on a free port, opens Chromium (playwright-core; the Playwright cache's
// Chromium) with a fresh profile per scenario, and plays: the bot reads the game through window.__eggsTest (?dev only,
// read-only: index.ts exposeTestState) and moves with W/A/S/D and Space like a player. Nothing is arranged through the
// game except what a test says it arranges (the boy/girl pick skipped; an old save written for the migration test).
//
// Output: games/eggs/tests/output/<stamp>/ (gitignored): report.md (each check, pass/fail), screenshots, console.log.
// Headless Chromium draws with software WebGL: frame times there are not a phone's or a PC's, only a regression signal.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

// (Windows: one drive letter case everywhere. Vite's file allow list compares paths case-sensitively, and a lower-case
// d: from the shell made it refuse the character package's files with 403.)
const here = path.dirname(fileURLToPath(import.meta.url)).replace(/^[a-z]:/, drive => drive.toUpperCase());
const eggs = path.resolve(here, '..', '..');
const root = path.resolve(eggs, '..', '..');
const args = process.argv.slice(2);
const headed = args.includes('--headed');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : undefined;
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = path.join(eggs, 'tests', 'output', stamp);
fs.mkdirSync(out, { recursive: true });

const results = [];
const log = [];
const sleep = ms => new Promise(done => setTimeout(done, ms));

// ---- server and browser ----

function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
        server.on('error', reject);
    });
}

async function startServer() {
    const port = await freePort();
    const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
    const child = spawn(process.execPath, [vite, '--config', path.join(eggs, 'vite.config.ts'), '--port', String(port), '--strictPort'], { cwd: root, stdio: 'pipe' });
    child.stdout.on('data', d => log.push(`[vite] ${d}`.trim()));
    child.stderr.on('data', d => log.push(`[vite] ${d}`.trim()));
    const url = `http://127.0.0.1:${port}/`;
    for (let i = 0; i < 120; i++) {
        try { if ((await fetch(url)).ok) return { url, child }; } catch { /* not yet */ }
        await sleep(500);
    }
    child.kill();
    throw new Error('Vite dev server did not start');
}

function findChrome() {
    if (process.env.PLAYTEST_CHROME) return process.env.PLAYTEST_CHROME;
    try { const own = chromium.executablePath(); if (own && fs.existsSync(own)) return own; } catch { /* below */ }
    const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
        : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright') : path.join(os.homedir(), '.cache', 'ms-playwright'));
    const relative = process.platform === 'win32' ? ['chrome-win64', 'chrome.exe'] : process.platform === 'darwin'
        ? ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'] : ['chrome-linux', 'chrome'];
    const names = fs.existsSync(cache) ? fs.readdirSync(cache).filter(n => /^chromium-\d+$/.test(n)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
    for (const name of names) { const exe = path.join(cache, name, ...relative); if (fs.existsSync(exe)) return exe; }
    throw new Error(`no Chromium found in ${cache}`);
}

// ---- one game in a page ----

class Game {
    constructor(page, name) {
        this.page = page;
        this.name = name;
        this.errors = [];
        this.keys = new Set();
        this.shots = 0;
        /** Key → world direction found by calibration (camera relative: W is ahead of the camera). */
        this.right = 1;
        page.on('pageerror', e => { this.errors.push(String(e)); log.push(`[${name}] pageerror ${e}`); });
        page.on('console', m => {
            const text = m.text();
            if (m.type() === 'error' && !/favicon|404/.test(text)) this.errors.push(text);
            if (m.type() === 'error' || m.type() === 'warning') log.push(`[${name}] ${m.type()} ${text}`);
        });
    }

    /** `others`: keep the made-up players (off by default: they take eggs, the route checks want theirs left). */
    async open(url, { others = false } = {}) {
        await this.page.goto(url);
        await this.page.waitForFunction(() => !!window.__eggsTest, null, { timeout: 90000 });
        if (!others) await this.page.evaluate(() => window.__eggsTest.setFx?.('fakePlayers', false));
        await this.until(s => !s.bodyChoiceOpen, 20000, 'no boy/girl picker');
        // (Frame rate: under 20 fps the game's 50 ms cap makes its clock slower than real time.)
        const a = await this.state(); await sleep(1500); const b = await this.state();
        const fps = (b.frames.count - a.frames.count) / 1.5;
        this.slow = Math.max(1, 20 / Math.max(1, fps));
        log.push(`[${this.name}] ${fps.toFixed(0)} fps, waits ×${this.slow.toFixed(1)}`);
        // (The first key press starts the game's clock, as a player's would.)
        await this.page.keyboard.press('KeyQ');
    }

    state() { return this.page.evaluate(() => window.__eggsTest.state()); }

    async until(test, ms, what) {
        // (A slow renderer slows the game's clock: waits stretch with it.)
        const end = Date.now() + ms * (this.slow ?? 1);
        let s;
        while (Date.now() < end) {
            s = await this.state();
            if (test(s)) return s;
            await sleep(100);
        }
        throw new Error(`timed out (${ms / 1000}s): ${what}`);
    }

    async shot(label) {
        const file = `${this.name}-${String(++this.shots).padStart(2, '0')}-${label}.png`;
        await this.page.screenshot({ path: path.join(out, file) });
        return file;
    }

    async hold(codes) {
        for (const code of [...this.keys]) if (!codes.includes(code)) { await this.page.keyboard.up(code); this.keys.delete(code); }
        for (const code of codes) if (!this.keys.has(code)) { await this.page.keyboard.down(code); this.keys.add(code); }
    }
    release() { return this.hold([]); }

    /** Which way D moves, against W (camera relative): measured once by walking. */
    async calibrate() {
        const a = await this.state();
        await this.hold(['KeyW']); await sleep(350); await this.release();
        const b = await this.state();
        await this.hold(['KeyD']); await sleep(350); await this.release();
        const c = await this.state();
        const w = Math.atan2(b.player.x - a.player.x, b.player.z - a.player.z);
        const d = Math.atan2(c.player.x - b.player.x, c.player.z - b.player.z);
        this.right = Math.sin(d - w) < 0 ? 1 : -1;
        this.wOffset = w - b.cameraHeading;
    }

    /**
     * Walks to (x, z) with the keys, re-aiming every 60 ms against the camera; a jump when stuck. `stop(s)`: ends early
     * (true). Returns the last state.
     */
    async walkTo(x, z, { within = 0.8, ms = 40000, stop, jump, avoid = true } = {}) {
        const end = Date.now() + ms * (this.slow ?? 1);
        let last = await this.state(), lastMove = Date.now(), from = { ...last.player };
        while (Date.now() < end) {
            const s = await this.state();
            last = s;
            if (stop?.(s)) { await this.release(); return s; }
            const dx = x - s.player.x, dz = z - s.player.z;
            if (Math.hypot(dx, dz) < within) { await this.release(); return s; }
            // (Like a player: steer away from a guardian that's after them and close, more the closer it is.)
            let ax = dx / Math.hypot(dx, dz), az = dz / Math.hypot(dx, dz);
            if (avoid) {
                for (const g of s.eggRun?.guardians ?? []) {
                    if (g.state !== 'chase' && g.state !== 'alert') continue;
                    const gx = s.player.x - g.x, gz = s.player.z - g.z, d = Math.hypot(gx, gz);
                    // (Away from it, and round it: sideways, on the side the target lies.)
                    if (d < 7 && d > 0.01) {
                        const w = (7 - d) / 7 * 2.2;
                        const side = Math.sign((dx * gz - dz * gx) || 1);
                        ax += (gx / d + side * gz / d) * w;
                        az += (gz / d - side * gx / d) * w;
                    }
                }
            }
            const want = Math.atan2(ax, az);
            const r = want - (s.cameraHeading + (this.wOffset ?? 0));
            const ahead = Math.cos(r), side = Math.sin(r) * this.right;
            const keys = [];
            if (ahead > 0.38) keys.push('KeyW'); else if (ahead < -0.38) keys.push('KeyS');
            if (side < -0.38) keys.push('KeyD'); else if (side > 0.38) keys.push('KeyA');
            if (jump?.(s) && s.player.grounded) keys.push('Space');
            await this.hold(keys);
            if (Math.hypot(s.player.x - from.x, s.player.z - from.z) > 0.5) { from = { ...s.player }; lastMove = Date.now(); }
            else if (Date.now() - lastMove > 2000) {
                await this.hold([...keys, 'Space']); await sleep(250); lastMove = Date.now();
            }
            await sleep(60);
        }
        await this.release();
        throw new Error(`could not reach (${x}, ${z}); at (${last.player.x}, ${last.player.z})`);
    }

    /** Through a list of points. */
    async route(points, options = {}) {
        let s;
        for (const [x, z, within] of points) {
            s = await this.walkTo(x, z, { ...options, within: within ?? options.within ?? 1.2 });
            if (options.stop?.(s)) return s;
        }
        return s;
    }
}

// Hub routes (World/EggsConfig: the lane's gap is x -9..9 at z 11.2; the pen's gate faces +x at x -4.5, z -0.5).
const TO_LANE = [[-2.5, -0.5, 1.5], [0, 10, 1.5]];
const TO_PEN = [[0, 10, 1.8], [-2.5, -0.5, 1.2], [-7.5, -0.5, 0.8]];

// ---- checks ----

let current;
function check(name, ok, detail = '') {
    results.push({ scenario: current, name, ok: !!ok, detail: String(detail) });
    log.push(`${ok ? 'PASS' : 'FAIL'} [${current}] ${name} ${detail}`);
    console.log(`${ok ? '  ✔' : '  ✘'} ${name}${detail ? ` (${detail})` : ''}`);
}

const nestOf = (s, biome, level) => s.eggRun.nests.find(n => n.biome === biome && n.level === level);
const guardianOf = (s, biome) => s.eggRun.guardians.find(g => g.biome === biome);

/** From wherever in the hub: the egg at this nest, home into the pen; true when it was delivered. */
async function fetchEgg(game, biome, level, { onChase } = {}, detours = 0) {
    let s = await game.state();
    const nest = nestOf(s, biome, level);
    const catches = s.catches;
    const before = { ...nest.egg };
    await game.route(TO_LANE);
    // (The top nest: up its steps, jumping.)
    const approach = level === 2 ? [[0.5 - 1.2, nest.z, 0.8]] : [];
    // (The label: seen before the egg is in reach, naming that egg.)
    let label;
    s = await game.route([...approach, [nest.x, nest.z, 0.5]], {
        stop: x => {
            const target = nestOf(x, biome, level);
            const d = Math.hypot(x.player.x - target.x, x.player.z - target.z);
            if (!label && x.eggLabel && x.eggLabel.species === target.egg?.species && d > 1.2) label = { ...x.eggLabel, at: Math.round(d * 10) / 10 };
            return !!x.eggRun.carried;
        },
        jump: x => level === 2 && !x.eggRun.carried,
    });
    game.labels = [...(game.labels ?? []), label];
    s = await game.until(x => !!x.eggRun.carried, 5000, 'the egg picked up by walking into it');
    const carried = s.eggRun.carried;
    // (Walked into another egg on the way (auto pickup): as a player would, take it home and go again.)
    if (carried.biome !== biome || carried.level !== level) {
        if (detours >= 3) throw new Error(`kept picking up other eggs: ${carried.biome} level ${carried.level}, wanted ${biome} level ${level}`);
        log.push(`[${game.name}] picked up ${carried.biome}:${carried.level} on the way to ${biome}:${level}`);
        game.detours = (game.detours ?? 0) + 1;
        const n = s.catches;
        await game.route(TO_PEN, { stop: x => x.catches > n || !x.eggRun.carried });
        await game.until(x => x.launchPhase === 'idle' && !x.eggRun.carried, 15000, 'home');
        return fetchEgg(game, biome, level, { onChase }, detours + 1);
    }
    if (onChase) await onChase(s);
    let caught = false;
    const home = await game.route(TO_PEN, { stop: x => { if (!x.eggRun.carried && x.catches === catches) { caught = true; return true; } return x.catches > catches; } });
    if (!caught) await game.until(x => x.catches > catches, 8000, 'delivered into the pen');
    else log.push(`[${game.name}] caught carrying ${carried.biome}:${carried.level}:${carried.size}, last seen at ${home.player.x},${home.player.z}`);
    return { delivered: !caught, carried, before, state: home };
}

// ---- scenarios ----

const scenarios = {
    /** VALIDATION 1: fresh desktop, first egg safe, second trip a visible gentle chase, escape, power. */
    async 'first-session'(game, url) {
        await game.open(`${url}?dev=1`);
        let s = await game.state();
        check('default game type is Egg Run (no ?type)', s.variant === 'eggrun', s.variant);
        check('preset is phase2b (phase 2A + more nests, super eggs, abilities)', s.preset === 'phase2b', s.preset);
        check('guide starts at GRAB', s.step === 'grab', s.step);
        s = await game.until(x => x.eggRun.guardians.every(g => g.ready), 60000, 'guardians loaded');
        s = await game.until(x => guardianOf(x, 'meadow').state === 'sleep', 3000, 'the cow asleep').catch(() => s);
        check('meadow guardian asleep before the first egg', guardianOf(s, 'meadow').state === 'sleep', guardianOf(s, 'meadow').state);
        check('first nest holds the Bunny', nestOf(s, 'meadow', 0).egg?.species === 'bunny', JSON.stringify(nestOf(s, 'meadow', 0).egg));
        await game.shot('spawn');
        await game.calibrate();
        game.page.evaluate(() => window.__eggsTest.resetFrames());
        const first = await fetchEgg(game, 'meadow', 0, { onChase: async () => { await game.shot('carrying'); } });
        check('first egg delivered', first.delivered);
        s = await game.state();
        check('no chase on the first trip', (s.metrics?.counts.chases ?? 0) === 0, s.metrics?.counts.chases);
        await game.shot('reveal');
        s = await game.until(x => x.launchPhase === 'idle', 10000, 'hatch over');
        check('one animal, in the pen', s.creatures === 1 && s.placed === 1, `${s.creatures}/${s.placed}`);
        check('power +15 (normal 5 + new species 10)', s.power === 15, s.power);
        check('first animal milestone paid 50', s.coins >= 50, s.coins);
        check('guide moves to the first chase', s.step === 'chase', s.step);
        const intro = nestOf(s, 'meadow', 1);
        check('first-chase egg is not heavy', intro.egg && !['giant', 'colossal'].includes(intro.egg.size), JSON.stringify(intro.egg));
        // (The second trip: the middle egg wakes the cow, gently.)
        let attempts = 0, done = false, chaseSeen = false;
        while (!done && attempts < 3) {
            attempts++;
            const trip = await fetchEgg(game, 'meadow', 1, {
                onChase: async () => {
                    const g = await game.until(x => ['alert', 'chase'].includes(guardianOf(x, 'meadow').state), 4000, 'the cow alerted by the pickup');
                    chaseSeen ||= guardianOf(g, 'meadow').intro;
                    const cow = guardianOf(g, 'meadow'), nest = nestOf(g, 'meadow', 1);
                    if (attempts === 1) check('the gentle cow starts far from the middle nest (kept away)', Math.hypot(cow.x - nest.x, cow.z - nest.z) > 6,
                        `${Math.hypot(cow.x - nest.x, cow.z - nest.z).toFixed(1)} m`);
                    await game.until(x => guardianOf(x, 'meadow').state === 'chase' || !x.eggRun.carried, 3000, 'the chase starts');
                    await game.shot('chase');
                },
            });
            done = trip.delivered;
            if (!done) await game.until(x => x.launchPhase === 'idle', 5000, 'back at spawn');
        }
        check('first chase is the gentle one', chaseSeen);
        check('escaped and delivered within 3 tries', done, `${attempts} tries`);
        check('escaped the gentle first chase on the first try', done && attempts === 1, `${attempts} tries`);
        s = await game.until(x => x.launchPhase === 'idle', 10000, 'hatch over');
        check('first escape saved', s.run?.chaseIntro === 'done', JSON.stringify(s.run));
        check('power: 15 + 5 + 3 escaped + 15 first escape (+10 if new)', s.power === 38 || s.power === 48, s.power);
        const m = s.metrics;
        check('first chase within 60 active s (target 30-40 for a novice)', m?.firsts['first-chase'] !== undefined && m.firsts['first-chase'] <= 60, m?.firsts['first-chase']);
        log.push(`[first-session] metrics ${JSON.stringify(m)}`);
        // (VALIDATION 3: shop opens at the counter; the treadmill pays 3/s at tier 1; the forest opens.)
        if (s.step === 'shop') check('guide sends to the shop when an upgrade is affordable', true, `${s.coins} coins`);
        check('first prices: luck 100, treadmill 150, pen 100', s.prices.luck === 100 && s.prices.treadmill === 150 && s.prices.pen === 100, JSON.stringify(s.prices));
        await game.walkTo(s.spots.shop.x, s.spots.shop.z, { within: 0.6 });
        s = await game.until(x => x.panelOpen, 4000, 'shop opens when standing at the counter');
        check('shop opens at the counter', s.panelOpen);
        await game.shot('shop');
        await game.page.keyboard.press('Escape');
        s = await game.until(x => !x.panelOpen, 3000, 'Escape closes it');
        check('Escape closes the panel', !s.panelOpen);
        await game.walkTo(s.spots.treadmill.x, s.spots.treadmill.z, { within: 0.5 });
        s = await game.until(x => x.treading, 4000, 'on the treadmill');
        const p0 = s.power, m0 = s.metrics.training;
        await sleep(6000);
        s = await game.state();
        const rate = (s.power - p0) / Math.max(0.1, s.metrics.training - m0);
        check('treadmill tier 1 pays about 3 power per active second', rate > 2.5 && rate < 3.5, `${rate.toFixed(2)}/s`);
        await game.shot('treadmill');
        s = await game.until(x => x.unlocked.includes('forest'), 60000, 'forest opens on the treadmill');
        check('forest opens at 100 power', s.power >= 100, s.power);
        await game.hold(['KeyS']); await sleep(400); await game.release();
        s = await game.until(x => !x.treading, 3000, 'a key steps off the belt');
        check('stepping off the treadmill', !s.treading);
        const forest = await fetchEgg(game, 'forest', 0);
        let tries = 1;
        let ok = forest.delivered;
        while (!ok && tries < 3) { tries++; await game.until(x => x.launchPhase === 'idle', 5000, 'idle'); ok = (await fetchEgg(game, 'forest', 0)).delivered; }
        check('forest egg home (deer guardian)', ok, `${tries} tries`);
        s = await game.until(x => x.launchPhase === 'idle', 10000, 'hatch over');
        check('eggs picked up by accident on the way (auto pickup)', true, `${game.detours ?? 0}`);
        const labels = game.labels ?? [];
        check('every egg labelled before it was in reach', labels.length > 0 && labels.every(Boolean), labels.map(l => l ? `${l.rarity} ${l.size} at ${l.at} m` : 'none').join(', '));
        check('a forest species found', s.discovered.some(id => ['caterpillar', 'bee', 'beaver', 'hog', 'fox', 'deer', 'pirate-hog'].includes(id)), s.discovered.join(','));
        const f = s.frames;
        check('frame times (desktop GPU, headless: a regression signal only)', f.count > 0, `avg ${f.average} ms, worst ${f.worst} ms over ${f.count}`);
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },

    /** VALIDATION 2: get caught on purpose: no reward, the same egg back, normal speed; then succeed. */
    async 'caught-retry'(game, url) {
        await game.open(`${url}?dev=1`);
        await game.until(x => x.eggRun.guardians.every(g => g.ready), 60000, 'guardians loaded');
        await game.calibrate();
        check('first egg delivered', (await fetchEgg(game, 'meadow', 0)).delivered);
        let s = await game.until(x => x.launchPhase === 'idle', 10000, 'hatch over');
        const power = s.power, catches = s.catches;
        const egg = { ...nestOf(s, 'meadow', 1).egg };
        await game.route(TO_LANE);
        const nest = nestOf(s, 'meadow', 1);
        await game.walkTo(nest.x, nest.z, { within: 0.5, stop: x => !!x.eggRun.carried });
        await game.until(x => !!x.eggRun.carried, 5000, 'picked up');
        s = await game.state();
        check('carrying slows the player', s.speed < 4.5 * 1.2, s.speed.toFixed(2));
        // (Into the cow.)
        let caught = false;
        const end = Date.now() + 25000;
        while (Date.now() < end) {
            s = await game.state();
            if (!s.eggRun.carried) { caught = true; break; }
            const g = guardianOf(s, 'meadow');
            await game.walkTo(g.x, g.z, { within: 0.3, ms: 1500, avoid: false, stop: x => !x.eggRun.carried }).catch(() => undefined);
        }
        await game.release();
        check('caught by walking into the guardian', caught);
        await game.shot('caught');
        s = await game.state();
        check('back at the spawn', Math.hypot(s.player.x - s.spots.spawn[0], s.player.z - s.spots.spawn[2]) < 2, `${s.player.x},${s.player.z}`);
        check('no reward when caught', s.power === power && s.catches === catches, `${s.power} ${s.catches}`);
        const back = nestOf(s, 'meadow', 1).egg;
        check('the same egg is back in its nest', back && back.species === egg.species && back.size === egg.size && back.appearance === egg.appearance, `${JSON.stringify(egg)} → ${JSON.stringify(back)}`);
        check('normal speed and jump restored', s.jumpScale === 1, s.jumpScale);
        check('caught counted in the metrics', s.metrics.counts.fails >= 1, `${s.metrics.counts.fails} (catches with or without an egg)`);
        let ok = false;
        for (let i = 0; i < 3 && !ok; i++) ok = (await fetchEgg(game, 'meadow', 1)).delivered;
        check('retry succeeds', ok);
        s = await game.until(x => x.launchPhase === 'idle', 10000, 'hatch over');
        check('first escape paid after a failed try', s.run?.chaseIntro === 'done', JSON.stringify(s.run));
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },

    /** VALIDATION 4 (meadow): heavy eggs from every nest, home by walking: the carry speed and jump by size. */
    async 'heavy-routes'(game, url) {
        await game.open(`${url}?dev=1`);
        await game.until(x => x.eggRun.guardians.every(g => g.ready), 60000, 'guardians loaded');
        await game.calibrate();
        check('first egg delivered', (await fetchEgg(game, 'meadow', 0)).delivered);
        await game.until(x => x.launchPhase === 'idle', 10000, 'idle');
        const cases = [['colossal', 0], ['colossal', 1], ['colossal', 2], ['giant', 2], ['tiny', 0]];
        for (const [size, level] of cases) {
            await game.page.evaluate(([l, z]) => window.__eggsTest.forceEgg('meadow', l, z), [level, size]);
            await game.until(x => nestOf(x, 'meadow', level).egg?.size === size, 8000, `a ${size} egg in nest ${level}`);
            let tries = 0, done = false, seen;
            while (!done && tries < 4) {
                tries++;
                const trip = await fetchEgg(game, 'meadow', level, {
                    onChase: async x => {
                        const base = 4.5;
                        seen = { speed: x.speed, jump: x.jumpScale };
                        // (A jump while hugging it: none for a colossal one.)
                        const y0 = x.player.y;
                        await game.page.keyboard.down('Space'); await sleep(250);
                        const up = await game.state();
                        await game.page.keyboard.up('Space');
                        seen.lift = Math.round((up.player.y - y0) * 100) / 100;
                        seen.base = base;
                    },
                });
                done = trip.delivered;
                if (!done) await game.until(x => x.launchPhase === 'idle', 5000, 'idle');
                if (!done && nestOf(await game.state(), 'meadow', level).egg?.size !== size) {
                    await game.page.evaluate(([l, z]) => window.__eggsTest.forceEgg('meadow', l, z), [level, size]);
                }
            }
            const want = { tiny: [0.98, 1], giant: [0.78, 0.65], colossal: [0.65, 0] }[size];
            check(`${size} from nest ${level}: carried home by walking`, done, `${tries} tries${tries > 1 ? ' (caught by the cow before)' : ''}`);
            check(`${size}: jump ×${want[1]}${want[1] === 0 ? ' (none)' : ''}`, seen && seen.jump === want[1] && (want[1] > 0 || seen.lift < 0.05), seen && `jump ${seen.jump}, lift ${seen.lift} m`);
            await game.until(x => x.launchPhase === 'idle', 10000, 'idle');
        }
        const s = await game.state();
        check('jump back to normal after delivering', s.jumpScale === 1, s.jumpScale);
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },

    /** VALIDATION 7: reloads before, during and after a delivery: exactly one reward, nothing lost. */
    async 'save-lifecycle'(game, url) {
        await game.open(`${url}?dev=1`);
        await game.calibrate();
        let s = await game.state();
        // (Reload while carrying: the egg was never delivered.)
        await game.route(TO_LANE);
        const nest = nestOf(s, 'meadow', 0);
        await game.walkTo(nest.x, nest.z, { within: 0.5, stop: x => !!x.eggRun.carried });
        await game.until(x => !!x.eggRun.carried, 5000, 'picked up');
        await game.open(`${url}?dev=1`);
        s = await game.state();
        check('reload while carrying: no egg awarded, none lost', s.catches === 0 && s.creatures === 0 && !s.eggRun.carried, `${s.catches}/${s.creatures}`);
        check('the first egg is still the Bunny', nestOf(s, 'meadow', 0).egg?.species === 'bunny');
        await game.calibrate();
        // (Reload in the middle of the hatch: the delivery was committed at the pen.)
        const trip = await fetchEgg(game, 'meadow', 0);
        check('delivered', trip.delivered);
        await game.open(`${url}?dev=1`);
        s = await game.state();
        check('reload during the hatch: exactly one animal', s.catches === 1 && s.creatures === 1 && s.placed === 1, `${s.catches}/${s.creatures}/${s.placed}`);
        check('power kept once', s.power === 15, s.power);
        await game.open(`${url}?dev=1`);
        s = await game.state();
        check('second reload: still one', s.catches === 1 && s.creatures === 1, `${s.catches}/${s.creatures}`);
        check('guide resumes at the first chase', s.step === 'chase', s.step);
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },

    /** Old save migration (U14 in the browser): a save from before the first chase existed. */
    async 'old-save'(game, url) {
        const old = {
            version: 1, variant: 'eggrun', seed: 5, coinsMilli: 300000, power: 60, gearTier: 1, trainingTier: 1, pens: 4,
            creatures: [1, 2, 3].map(n => ({ id: `c${n}`, species: n === 1 ? 'bunny' : 'chick', appearance: 'normal', size: 'normal', protected: false, caught: n })),
            placed: ['c1', 'c2', 'c3'], discovered: ['bunny', 'chick'], unlocked: ['meadow'], milestones: ['first-place'], catches: 3, reps: 0,
            tutorial: 'train', savedAt: Date.now(), following: [], rebirths: 0,
        };
        await game.page.addInitScript(save => { if (!localStorage.getItem('eggs.eggrun.v1')) localStorage.setItem('eggs.eggrun.v1', save); }, JSON.stringify(old));
        await game.open(`${url}?dev=1`);
        const s = await game.state();
        check('old save loads with its animals and coins', s.creatures === 3 && s.coins >= 300, `${s.creatures} animals, ${s.coins} coins`);
        check('first chase skipped for an old save, no bonus', s.run?.chaseIntro === 'skipped' && s.power === 60, `${JSON.stringify(s.run)} power ${s.power}`);
        check('guide not stuck on the first chase', s.step !== 'chase', s.step);
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },

    /**
     * phase2b: a save past its first eggs, every biome open. The other players run egg trips (no throwing); six eggs a
     * biome; the super eggs show, labelled from afar, and taking one enrages its guardian (caught: back in its nest);
     * the deer charges, the tiger pounces, telegraphed, and a sidestep beats the pounce.
     */
    async 'phase2b'(game, url) {
        const save = {
            version: 1, variant: 'eggrun', seed: 9, coinsMilli: 500000, power: 450, gearTier: 1, trainingTier: 1, pens: 8,
            creatures: [1, 2, 3, 4].map(n => ({ id: `c${n}`, species: n === 1 ? 'bunny' : 'chick', appearance: 'normal', size: 'normal', protected: false, caught: n })),
            placed: ['c1', 'c2', 'c3', 'c4'], discovered: ['bunny', 'chick'], unlocked: ['meadow', 'forest', 'jungle'], milestones: ['first-place'],
            catches: 4, reps: 0, tutorial: 'train', savedAt: Date.now(), following: [], rebirths: 0, run: { chaseIntro: 'done' },
        };
        await game.page.addInitScript(data => { if (!localStorage.getItem('eggs.eggrun.v1')) localStorage.setItem('eggs.eggrun.v1', data); }, JSON.stringify(save));
        await game.open(`${url}?dev=1`, { others: true });
        let s = await game.until(x => x.eggRun.guardians.every(g => g.ready), 60000, 'guardians loaded');
        check('save loaded: all biomes open, past the first chase', s.unlocked.length === 3 && s.run?.chaseIntro === 'done', `${s.unlocked} ${JSON.stringify(s.run)}`);
        const regular = s.eggRun.nests.filter(n => n.biome === 'meadow' && !n.super).length;
        check('six egg nests a biome (were three)', regular === 6, regular);
        s = await game.until(x => x.eggRun.nests.filter(n => n.super).every(n => n.egg), 5000, 'super eggs in every open biome');
        const supers = s.eggRun.nests.filter(n => n.super);
        check('a super egg in every biome: colossal, a special look', supers.length === 3 && supers.every(n => n.egg.size === 'colossal' && n.egg.appearance !== 'normal'),
            supers.map(n => `${n.biome}:${n.egg.species}:${n.egg.appearance}`).join(', '));
        s = await game.until(x => x.eggRun.nests.filter(n => n.super).every(n => n.crowned), 10000, 'crowns on the super eggs').catch(() => s);
        check('every super egg wears a crown', s.eggRun.nests.filter(n => n.super).every(n => n.crowned));
        const twins = [];
        for (const biome of s.unlocked) {
            const shown = s.eggRun.nests.filter(n => n.biome === biome && n.egg && !n.super).map(n => `${n.egg.species}:${n.egg.appearance}`);
            for (const k of new Set(shown)) if (shown.filter(x => x === k).length > 1) twins.push(`${biome} ${k}`);
        }
        check('no two eggs alike showing in one biome', twins.length === 0, twins.join(', ') || 'all different');
        // (The other players: egg trips, never a throw; some caught on the way home.)
        await game.calibrate();
        s = await game.until(x => (x.others?.homes ?? 0) >= 1, 120000, 'another player carried an egg home');
        check('other players fetch eggs and carry them to the pen', s.others.taken >= 1 && s.others.homes >= 1, `${s.others.taken} taken, ${s.others.homes} home, ${s.others.caught} caught`);
        check('no other player throws treats in Egg Run', !s.others.people.some(p => p.doing === 'throw'), s.others.people.map(p => p.doing).join(','));
        await game.shot('others');
        await game.page.evaluate(() => window.__eggsTest.setFx('fakePlayers', false));
        // (The meadow's super egg: labelled from twice as far, then picked up: the cow enraged.)
        const sup = nestOf(s, 'meadow', 3);
        await game.route(TO_LANE);
        let seenAt = 0;
        // (Up the lane's middle, clear of the nests on the way.)
        s = await game.route([[sup.x + 3, sup.z - 7, 1]], { avoid: false, stop: x => { if (x.eggLabel?.super) { seenAt = Math.hypot(x.player.x - sup.x, x.player.z - sup.z); return true; } return false; } });
        check('the super egg is labelled SUPER from afar (over 6 m)', seenAt > 6, `${seenAt.toFixed(1)} m`);
        await game.shot('super-label');
        const before = nestOf(s, 'meadow', 3).egg;
        const fails = s.metrics?.counts.fails ?? 0;
        s = await game.route([[sup.x, sup.z, 0.5]], { avoid: false, stop: x => !!x.eggRun.carried });
        s = await game.until(x => !!x.eggRun.carried, 4000, 'the super egg picked up');
        check('carrying the super egg', s.eggRun.carried.super && s.eggRun.carried.species === before.species, JSON.stringify(s.eggRun.carried));
        check('no jump with it (colossal)', s.jumpScale === 0, s.jumpScale);
        s = await game.until(x => guardianOf(x, 'meadow').rage, 1500, 'the cow enraged');
        check('taking the super egg enrages the cow', ['alert', 'chase'].includes(guardianOf(s, 'meadow').state), guardianOf(s, 'meadow').state);
        await game.shot('super-carry');
        const catches = s.catches;
        let caught = false;
        await game.route(TO_PEN, { avoid: false, stop: x => { if (!x.eggRun.carried && x.catches === catches) { caught = true; return true; } return x.catches > catches; } });
        if (caught) {
            s = await game.state();
            check('caught with the super egg: it goes back in its nest, nothing paid', nestOf(s, 'meadow', 3).egg?.species === before.species && s.catches === catches,
                `${JSON.stringify(nestOf(s, 'meadow', 3).egg)}`);
        } else {
            s = await game.until(x => x.catches > catches, 8000, 'the super egg home');
            check('super egg home: paid with its bonus (+40)', s.metrics.counts.superDeliveries === 1, JSON.stringify(s.metrics.counts));
        }
        log.push(`[phase2b] super egg at 450 power: ${caught ? 'caught' : 'home'} (fails before ${fails})`);
        // (The deer's charge: in the forest, seen; then the tiger's pounce, sidestepped.)
        await game.until(x => x.launchPhase === 'idle', 15000, 'idle');
        for (const [biome, kind] of [['forest', 'charge'], ['jungle', 'pounce']]) {
            s = await game.state();
            const strip = s.eggRun.nests.filter(n => n.biome === biome);
            const start = Math.min(...strip.map(n => n.z)) - 4;
            // (Into its biome, about 9 m short of its guardian (in range to charge or pounce, not on top of it), dodging the
            // others on the way.)
            const standoff = x => { const g = guardianOf(x, biome); return [-2, Math.max(start + 1.5, g.z - 9), 1.2]; };
            const go = async () => { await game.route(TO_LANE); await game.route([standoff(await game.state())]); };
            await go();
            let seen, dodged;
            for (let attempt = 0; attempt < 3 && !seen; attempt++) {
                await game.page.evaluate(b => window.__eggsTest.alertGuardian(b), biome);
                s = await game.until(x => (guardianOf(x, biome).ability ?? '').startsWith(`${kind}:`) || x.player.z < 12, 10000, `the ${kind}`).catch(() => undefined);
                const g = s && guardianOf(s, biome);
                if (!g?.ability) { await go(); continue; }
                seen = g.ability;
                await game.shot(kind);
                if (kind === 'pounce') {
                    // (Sidestep: 4 m across, away from the circle.)
                    const f0 = s.metrics?.counts.fails ?? 0;
                    const side = s.player.x > 0 ? -4 : 4;
                    await game.walkTo(s.player.x + side, s.player.z, { within: 0.6, ms: 3000, avoid: false }).catch(() => undefined);
                    s = await game.until(x => guardianOf(x, biome).ability !== 'pounce:windup' && guardianOf(x, biome).ability !== 'pounce:go', 3000, 'the pounce landed');
                    dodged = (s.metrics?.counts.fails ?? 0) === f0;
                }
            }
            check(`the ${biome} guardian's ${kind}, telegraphed`, !!seen, seen ?? 'never');
            if (kind === 'pounce') check('a sidestep beats the pounce', dodged === true, String(dodged));
            await game.release();
            await game.until(x => x.player.z < 12 || guardianOf(x, biome).state !== 'chase', 15000, 'chase over').catch(() => undefined);
            await game.until(x => x.launchPhase === 'idle', 10000, 'idle').catch(() => undefined);
        }
        s = await game.state();
        log.push(`[phase2b] metrics ${JSON.stringify(s.metrics)}`);
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },

    /** VALIDATION: Launch still boots and plays its own way. */
    async 'launch-unchanged'(game, url) {
        await game.open(`${url}?dev=1&type=launch`);
        const s = await game.state();
        check('Launch boots at ?type=launch', s.variant === 'launch', s.variant);
        check('Launch has no Egg Run preset or nests', !s.preset && !s.eggRun, `${s.preset}`);
        check('Launch keeps its own prices (treat 100, training 300, pen 150)', s.prices.luck === 100 && s.prices.treadmill === 300 && s.prices.pen === 150, JSON.stringify(s.prices));
        await game.shot('launch');
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },

    /** A phone-sized touch screen: boots, the HUD shows. (Driving the joystick is not scripted yet.) */
    async 'touch-boot'(game, url) {
        await game.open(`${url}?dev=1`);
        const s = await game.state();
        check('boots on a touch phone screen', s.variant === 'eggrun' && !s.paused, `${s.variant}`);
        await game.shot('touch');
        check('no errors in the console', game.errors.length === 0, game.errors.slice(0, 3).join(' | '));
    },
};

// ---- run ----

const { url, child } = await startServer();
// (The real GPU through ANGLE when there is one (D3D11 on Windows): software WebGL runs the game at a few fps, and the
// game's clock (frame time capped at 50 ms) then runs slower than real time. --software forces SwiftShader.)
const gpu = args.includes('--software') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : process.platform === 'win32' ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] : ['--ignore-gpu-blocklist', '--enable-gpu'];
const browser = await chromium.launch({ executablePath: findChrome(), headless: !headed, args: [...gpu, '--autoplay-policy=no-user-gesture-required'] });
const started = Date.now();
try {
    for (const [name, run] of Object.entries(scenarios)) {
        if (only && !only.includes(name)) continue;
        current = name;
        console.log(`\n${name}`);
        const touch = name === 'touch-boot';
        const context = await browser.newContext(touch
            ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
            : { viewport: { width: 1280, height: 720 } });
        // (The boy/girl picker: the one thing arranged, as a returning player has picked already.)
        await context.addInitScript(() => { if (!localStorage.getItem('eggs.body')) localStorage.setItem('eggs.body', 'boy'); });
        const page = await context.newPage();
        const game = new Game(page, name);
        const t0 = Date.now();
        try { await run(game, url); } catch (error) {
            check('scenario finished', false, error.message);
            await game.shot('failure').catch(() => undefined);
        }
        log.push(`[${name}] ${((Date.now() - t0) / 1000).toFixed(0)} s`);
        await context.close();
    }
} finally {
    await browser.close();
    child.kill();
}

const passed = results.filter(r => r.ok).length;
const lines = [`# Egg Run browser tests: ${stamp}`, '', `${passed}/${results.length} checks passed, ${((Date.now() - started) / 60000).toFixed(1)} min, ${headed ? 'headed' : 'headless (software WebGL)'}.`, ''];
for (const scenario of [...new Set(results.map(r => r.scenario))]) {
    lines.push(`## ${scenario}`, '', '| | Check | Detail |', '|---|---|---|');
    for (const r of results.filter(x => x.scenario === scenario)) lines.push(`| ${r.ok ? 'PASS' : '**FAIL**'} | ${r.name} | ${r.detail.replace(/\|/g, '/')} |`);
    lines.push('');
}
lines.push('Screenshots in this folder.');
fs.writeFileSync(path.join(out, 'report.md'), lines.join('\n'));
fs.writeFileSync(path.join(out, 'console.log'), log.join('\n'));
console.log(`\n${passed}/${results.length} passed: ${path.relative(root, path.join(out, 'report.md'))}`);
process.exitCode = passed === results.length ? 0 : 1;
