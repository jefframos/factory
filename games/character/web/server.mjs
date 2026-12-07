// The character package's level editor (`npm run editor` with GAME=character): the scene levels (levels/*.json,
// level/LevelTypes.ts): blocks, stairs, signs, ladders, moving platforms, the scene's markers, the track (rooms and
// corridors in a chain) and roads. Built on the shared world editor's server (three, core's .ts, static files); the
// browser code is web/public/editor.js, which imports the game's own level/LevelGeometry.ts (types stripped here) so it
// shows exactly what the game builds.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBody, readJson, send, startWorldEditor, writeJson } from '../../../tools/world-editor/server.mjs';

const PORT = process.env.EDITOR_PORT ? Number(process.env.EDITOR_PORT) : 4750;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..');
const LEVELS_DIR = path.join(GAME_DIR, 'levels');
/** The game's own modules the editor may import (as JavaScript). */
const SHARED_TS = path.join(GAME_DIR, 'level');
const ROADS_DIR = path.join(GAME_DIR, 'assets', 'models', 'roads');
/** The economy pack (pickups the levels place): its models, and its list (economy/EconomyModelList.ts). */
const ECONOMY_DIR = path.join(GAME_DIR, 'assets', 'models', 'economy');
const ECONOMY_LIST = path.join(GAME_DIR, 'economy', 'EconomyModelList.ts');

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
    if ((url.pathname.startsWith('/roads/') || url.pathname.startsWith('/economy/')) && url.pathname.endsWith('.glb')) {
        const dir = url.pathname.startsWith('/roads/') ? ROADS_DIR : ECONOMY_DIR;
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
const server = startWorldEditor({ game: 'character', port: PORT, title: 'character-editor', settingsFile: path.join(LEVELS_DIR, 'gym.json'), api: handle });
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
