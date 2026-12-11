// The character package's level editor (`npm run editor` with GAME=character): the scene levels (levels/*.json,
// level/LevelTypes.ts): blocks, stairs, signs, ladders, moving platforms, the scene's markers, the track (rooms and
// corridors in a chain) and roads. Built on the shared world editor's server (three, core's .ts, static files); the
// browser code is web/public/editor.js, which imports the game's own level/LevelGeometry.ts (types stripped here) so it
// shows exactly what the game builds.
//
// Another game on the package runs this same editor on its own levels (games/bike/web/server.mjs): EDITOR_LEVELS_DIR (its
// levels folder), EDITOR_META (its editor-meta.json), EDITOR_DEFAULT_LEVEL (the level opened first), EDITOR_TITLE,
// EDITOR_MODELS_DIR (its models: the level's props, picked and imported there), EDITOR_CITY_KIT (its road tiles).

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBody, readJson, send, startWorldEditor, writeJson } from '../../../tools/world-editor/server.mjs';

const PORT = process.env.EDITOR_PORT ? Number(process.env.EDITOR_PORT) : 4750;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..');
const LEVELS_DIR = process.env.EDITOR_LEVELS_DIR ? path.resolve(process.env.EDITOR_LEVELS_DIR) : path.join(GAME_DIR, 'levels');
const DEFAULT_LEVEL = process.env.EDITOR_DEFAULT_LEVEL ?? 'gym';
/** The game's own modules the editor may import (as JavaScript). */
const SHARED_TS = path.join(GAME_DIR, 'level');
const ROADS_DIR = path.join(GAME_DIR, 'assets', 'models', 'roads');
/** The economy pack (pickups the levels place): its models, and its list (economy/EconomyModelList.ts). */
const ECONOMY_DIR = path.join(GAME_DIR, 'assets', 'models', 'economy');
const ECONOMY_LIST = path.join(GAME_DIR, 'economy', 'EconomyModelList.ts');
/** The vehicles (vehicles/vehicles.json, set up in the Tool Studio) and their models. */
const VEHICLES_FILE = path.join(GAME_DIR, 'vehicles', 'vehicles.json');
const VEHICLES_DIR = path.join(GAME_DIR, 'assets', 'models', 'vehicles');

/** The Tool Studio (tools.html) runs on the package's own Vite dev server: it has the item plugin that saves the catalog. */
const TOOLS_PORT = 8010;
const TOOLS_URL = `http://127.0.0.1:${TOOLS_PORT}/tools.html`;
let toolStudio = null;

const portOpen = (port) => new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
});

/** Starts the package's dev server (unless it's already running) and waits until it answers. Stopped with the editor. */
async function startToolStudio() {
    if (await portOpen(TOOLS_PORT)) return true;
    if (!toolStudio || toolStudio.exitCode !== null) {
        const vite = path.join(path.dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');
        toolStudio = spawn(process.execPath, [vite, '--config', 'vite.config.ts'], { cwd: GAME_DIR, stdio: ['ignore', 'inherit', 'inherit'] });
        console.log(`Tool Studio: starting the character dev server on ${TOOLS_URL}`);
    }
    for (let tries = 0; tries < 60; tries++) {
        if (await portOpen(TOOLS_PORT)) return true;
        if (toolStudio.exitCode !== null) return false;
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return false;
}
const stopToolStudio = () => { if (toolStudio && toolStudio.exitCode === null) toolStudio.kill(); };
process.on('exit', stopToolStudio);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopToolStudio(); process.exit(0); });

/** What the editors remember (editor-meta.json): a section each, `level` (the level editor) and `tools` (the Tool Studio). */
const META_FILE = process.env.EDITOR_META ? path.resolve(process.env.EDITOR_META) : path.join(GAME_DIR, 'editor-meta.json');
const META_SECTIONS = ['level', 'tools'];

const levelFile = (name) => (/^[\w-]+$/.test(name ?? '') ? path.join(LEVELS_DIR, `${name}.json`) : null);

/** What's wrong with a level, or null. */
function levelProblem(level) {
    if (level?.version !== 1) return 'Not a version 1 level';
    if (typeof level.name !== 'string' || !level.name) return 'It has no name';
    if (!(level.ground?.size > 0)) return 'The ground needs a size';
    for (const key of ['blocks', 'stairs', 'signs', 'ladders', 'movers', 'markers']) {
        if (!Array.isArray(level[key])) return `${key} must be a list`;
    }
    const numbers = (object, keys, what) => keys.find((key) => !Number.isFinite(object[key])) && `${what}: ${keys.find((key) => !Number.isFinite(object[key]))} is not a number`;
    for (const block of level.blocks) {
        const bad = numbers(block, ['x', 'z', 'w', 'd', 'h'], 'A block');
        if (bad) return bad;
        if (!(block.w > 0 && block.d > 0 && block.h > 0)) return 'A block has no size';
    }
    for (const stairs of level.stairs) {
        const bad = numbers(stairs, ['x', 'z', 'turns', 'count', 'width', 'rise', 'run'], 'Stairs');
        if (bad) return bad;
    }
    if (level.pools !== undefined && !Array.isArray(level.pools)) return 'pools must be a list';
    if (level.course !== undefined) {
        if (!Array.isArray(level.course?.path) || level.course.path.length < 2) return 'The boulder course needs at least 2 points';
        for (const point of level.course.path) { const bad = numbers(point, ['x', 'y', 'z'], 'A course point'); if (bad) return bad; }
        if (!(level.course.width > 0)) return 'The boulder course needs a width';
    }
    if (level.traps !== undefined && !Array.isArray(level.traps)) return 'traps must be a list';
    if (level.props !== undefined && !Array.isArray(level.props)) return 'props must be a list';
    for (const prop of level.props ?? []) {
        if (typeof prop.model !== 'string' || !prop.model) return 'A prop has no model';
        const bad = numbers(prop, ['x', 'z'], `A prop (${prop.model})`);
        if (bad) return bad;
    }
    if (level.ramps !== undefined && !Array.isArray(level.ramps)) return 'ramps must be a list';
    for (const ramp of level.ramps ?? []) {
        const bad = numbers(ramp, ['x', 'z', 'w', 'length', 'height'], 'A ramp');
        if (bad) return bad;
        if (!(ramp.w > 0 && ramp.length > 0 && ramp.height > 0)) return 'A ramp has no size';
    }
    for (const patch of level.grass ?? []) {
        const bad = numbers(patch, ['x', 'z', 'w', 'd'], 'A grass patch');
        if (bad) return bad;
        if (!(patch.w > 0 && patch.d > 0)) return 'A grass patch has no size';
        if (patch.cell !== undefined && !(patch.cell >= 0.25)) return 'A grass patch\'s cell must be 0.25 or more';
        if (patch.w * patch.d / (patch.cell ?? 0.5) ** 2 > 40000) return 'A grass patch is too big (40000 clumps at most)';
    }
    for (const bump of level.bumps ?? []) {
        const bad = numbers(bump, ['x', 'z', 'w', 'length', 'height'], 'A speed bump');
        if (bad) return bad;
        if (!(bump.w > 0 && bump.length > 0 && bump.height > 0)) return 'A speed bump has no size';
    }
    for (const key of ['loops', 'boosts', 'grass', 'bumps']) {
        if (level[key] !== undefined && !Array.isArray(level[key])) return `${key} must be a list`;
    }
    for (const loop of level.loops ?? []) {
        const bad = numbers(loop, ['x', 'z', 'radius', 'w'], 'A loop');
        if (bad) return bad;
        if (!(loop.radius >= 2 && loop.w > 0)) return 'A loop needs a radius of 2 or more and a width';
    }
    for (const boost of level.boosts ?? []) {
        const bad = numbers(boost, ['x', 'z', 'w', 'length'], 'A boost pad');
        if (bad) return bad;
        if (!(boost.w > 0 && boost.length > 0)) return 'A boost pad has no size';
    }
    for (const trap of level.traps ?? []) {
        const bad = numbers(trap, ['x', 'z'], 'A trap');
        if (bad) return bad;
        if (!['axe', 'stomper', 'arrows', 'spinner', 'trampoline'].includes(trap.kind)) return `A trap's kind is ${trap.kind}`;
    }
    for (const pool of level.pools ?? []) {
        const bad = numbers(pool, ['x', 'z', 'w', 'd'], 'A pool');
        if (bad) return bad;
        if (!(pool.w > 0 && pool.d > 0)) return 'A pool has no size';
        if (!['water', 'lava', 'poison', 'shark'].includes(pool.kind)) return `A pool's kind is ${pool.kind}: water, lava, poison or shark`;
    }
    if (level.track) {
        const ids = new Set();
        for (const piece of level.track.pieces ?? []) {
            if (!piece.id || ids.has(piece.id)) return `Two track pieces share the id ${piece.id}`;
            ids.add(piece.id);
            const bad = numbers(piece, ['width', 'length', 'entry'], `Piece ${piece.id}`);
            if (bad) return bad;
            if (!['end', 'left', 'right', 'none'].includes(piece.exit?.side)) return `Piece ${piece.id}: no way out`;
        }
    }
    if (level.roads && !Array.isArray(level.roads.cells)) return 'Road cells must be a list';
    return null;
}

async function handle(req, res, url) {
    if (url.pathname === '/api/editor-meta') {
        const section = url.searchParams.get('section');
        if (!META_SECTIONS.includes(section)) { send(res, 400, { error: 'Bad meta section' }); return true; }
        const meta = await readJson(META_FILE, {});
        if (req.method === 'GET') { send(res, 200, meta[section] ?? {}); return true; }
        if (req.method === 'PUT') {
            const value = await readBody(req);
            if (!value || typeof value !== 'object' || Array.isArray(value)) { send(res, 400, { error: 'Meta must be an object' }); return true; }
            await writeJson(META_FILE, { ...meta, [section]: value });
            send(res, 200, { ok: true });
            return true;
        }
    }
    if (url.pathname === '/api/tool-studio' && req.method === 'POST') {
        if (await startToolStudio()) send(res, 200, { url: TOOLS_URL });
        else send(res, 500, { error: 'The character dev server did not start: see the editor\'s console' });
        return true;
    }
    if (url.pathname === '/api/scenes' && req.method === 'GET') {
        const files = (await fs.readdir(LEVELS_DIR).catch(() => [])).filter((file) => file.endsWith('.json')).sort();
        send(res, 200, files.map((file) => file.replace(/\.json$/, '')));
        return true;
    }
    if (url.pathname === '/api/scene') {
        const file = levelFile(url.searchParams.get('name'));
        if (!file) { send(res, 400, { error: 'Bad level name' }); return true; }
        if (req.method === 'GET') {
            const level = await readJson(file, null);
            if (level) send(res, 200, level);
            else send(res, 404, { error: 'No such level' });
            return true;
        }
        if (req.method === 'PUT') {
            const level = await readBody(req);
            const problem = levelProblem(level);
            if (problem) { send(res, 400, { error: problem }); return true; }
            await writeJson(file, level);
            send(res, 200, { ok: true });
            return true;
        }
    }
    // (The game's level code, types stripped: shared with the game.)
    const isList = url.pathname === '/economy/EconomyModelList.ts';
    if (isList || (url.pathname.startsWith('/level/') && url.pathname.endsWith('.ts'))) {
        const file = isList ? ECONOMY_LIST : path.join(SHARED_TS, path.normalize(decodeURIComponent(url.pathname.slice('/level/'.length))));
        if (!isList && !file.startsWith(SHARED_TS)) { res.writeHead(403).end('Forbidden'); return true; }
        const { transform } = await import('esbuild');
        const { code } = await transform(await fs.readFile(file, 'utf-8'), { loader: 'ts', format: 'esm' });
        res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
        res.end(code);
        return true;
    }
    // (A game's own city kit (EDITOR_CITY_KIT: the bike's game/city.json): its road tiles and props' scale; none: null.)
    if (url.pathname === '/city-kit.json') {
        send(res, 200, process.env.EDITOR_CITY_KIT ? await readJson(path.resolve(process.env.EDITOR_CITY_KIT), null) : null);
        return true;
    }
    if (url.pathname === '/vehicles/vehicles.json') {
        send(res, 200, await readJson(VEHICLES_FILE, { version: 1, vehicles: [] }));
        return true;
    }
    if ((url.pathname.startsWith('/roads/') || url.pathname.startsWith('/economy/') || url.pathname.startsWith('/vehicles/')) && url.pathname.endsWith('.glb')) {
        const dir = url.pathname.startsWith('/roads/') ? ROADS_DIR : url.pathname.startsWith('/vehicles/') ? VEHICLES_DIR : ECONOMY_DIR;
        const file = path.join(dir, path.basename(decodeURIComponent(url.pathname)));
        const content = await fs.readFile(file).catch(() => null);
        if (!content) { send(res, 404, { error: 'No such model' }); return true; }
        res.writeHead(200, { 'Content-Type': 'model/gltf-binary' });
        res.end(content);
        return true;
    }
    return false;
}

// (The shared server hands only /api/... to `api`: the /level/*.ts and /roads/*.glb routes go in front of it.)
// (EDITOR_MODELS_DIR: a game's own models (its scenery: the level's `props`), listed and imported into there.)
const server = startWorldEditor({ game: 'character', port: PORT, title: process.env.EDITOR_TITLE ?? 'character-editor', settingsFile: path.join(LEVELS_DIR, `${DEFAULT_LEVEL}.json`), api: handle,
    modelsDir: process.env.EDITOR_MODELS_DIR || undefined });
const shared = server.listeners('request')[0];
server.removeAllListeners('request');
server.on('request', async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    try {
        if (!url.pathname.startsWith('/api/') && await handle(req, res, url)) return;
    } catch (error) {
        send(res, 500, { error: String(error.message ?? error) });
        return;
    }
    shared(req, res);
});
