#!/usr/bin/env node
// The lava room editor's server (npm run editor, GAME=lava; or node games/lava/web/server.mjs).
//
// Serves the page (web/public), three.js (/vendor/three/), and the rooms (games/lava/rooms: baked from the game's code by
// tools/bake-rooms.mjs, or made and saved here):
//   GET  /api/rooms             every room layout: { id, name, source, difficulty, edited, length, data } (index order)
//   GET  /api/room?id=          one layout
//   PUT  /api/room?id=          saves one (marked `edited`: a rebake keeps it)
//   POST /api/room/new          { id, from? }: a new layout (a copy of `from`, or an empty room)
//   GET  /api/house             the house plan: the 50 rooms in order, each a layout, the turn and stairs after it,
//                               teleporters, the summit
//   PUT  /api/house             saves it
//   POST /api/bake?force=<id>   bakes again from the game's code (edited rooms kept; `force`: that one, or 'all')

import { execFile } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = process.env.EDITOR_PORT ? Number(process.env.EDITOR_PORT) : 4760;
const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = resolve(HERE, '..');
const REPO = resolve(GAME, '../..');
const ROOMS = join(GAME, 'rooms');
const PUBLIC = join(HERE, 'public');
const THREE = join(REPO, 'node_modules', 'three');
const INDEX = join(ROOMS, 'index.json');
const HOUSE = join(ROOMS, 'house.json');

/** The house: this many rooms, a teleporter after every `teleporterEvery`th (but the last), the last the tower's top. */
const HOUSE_SIZE = 50, TELEPORTER_EVERY = 5;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.svg': 'image/svg+xml' };
const ID = /^[a-z0-9][\w-]*$/i;

function json(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
}

function serve(res, root, path) {
    const file = normalize(join(root, path));
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
        res.writeHead(404);
        res.end('not found');
        return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
}

const readJson = file => JSON.parse(readFileSync(file, 'utf-8'));
const writeJson = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const ids = () => (existsSync(INDEX) ? readJson(INDEX) : []);
const roomFile = id => join(ROOMS, `${id}.json`);

function listRooms() {
    return ids().filter(id => existsSync(roomFile(id))).map(id => {
        const data = readJson(roomFile(id));
        return { id, name: data.name, source: data.source, difficulty: data.difficulty ?? null, edited: Boolean(data.edited), length: data.length, data };
    });
}

/** The house plan; made the first time from the layouts there are, in their order (the rest of the rooms empty). */
function readHouse() {
    if (existsSync(HOUSE)) return readJson(HOUSE);
    const layouts = ids();
    return {
        version: 1,
        rooms: Array.from({ length: HOUSE_SIZE }, (_r, i) => ({
            n: i + 1,
            layout: layouts[i] ?? null,
            // (The safe room after it turns right, left, right...: a zigzag on and up, never back over itself.)
            turn: i % 2 === 0 ? 'right' : 'left',
            rise: 2,
            teleporter: (i + 1) % TELEPORTER_EVERY === 0 && i + 1 < HOUSE_SIZE,
            summit: i + 1 === HOUSE_SIZE,
        })),
    };
}

/** An empty room: a floor at the way in, one at the way out, lava between. */
function emptyRoom(id) {
    return {
        version: 1, id, name: id.toUpperCase().replace(/-/g, ' '), source: 'editor', edited: true, length: 30, exit: 'end', exitX: 0,
        spawn: [-3.65, 0.5, 1.5], heading: 0,
        route: [
            { kind: 'hop', x: -3.65, z: 1.5, w: 3, d: 3, top: 0.5, color: '#3a86ff' },
            { kind: 'hop', x: 0, z: 28.5, w: 3, d: 3, top: 0.5, color: '#2ec27e' },
        ],
        toys: [], blocks: [], hidden: [], floors: [], stairs: [], props: [], decor: [], movers: [], gems: [], coins: [], clusters: [], signs: [],
        visuals: [], hazards: [],
    };
}

async function body(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}');
}

function bake(force) {
    const args = [join(GAME, 'tools', 'bake-rooms.mjs'), ...(force ? ['--force', force] : [])];
    return new Promise((done, fail) => execFile(process.execPath, args, { cwd: REPO },
        (error, stdout, stderr) => (error ? fail(new Error(stderr || error.message)) : done(stdout))));
}

createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const method = req.method ?? 'GET';
    try {
        if (url.pathname === '/api/rooms') return json(res, 200, listRooms());
        if (url.pathname === '/api/room') {
            const id = url.searchParams.get('id') ?? '';
            if (!ID.test(id)) return json(res, 400, { error: `bad id ${id}` });
            if (method === 'PUT') {
                const data = await body(req);
                writeJson(roomFile(id), { ...data, id, edited: true });
                if (!ids().includes(id)) writeJson(INDEX, [...ids(), id]);
                return json(res, 200, { ok: true });
            }
            if (!existsSync(roomFile(id))) return json(res, 404, { error: `no room ${id}` });
            return json(res, 200, readJson(roomFile(id)));
        }
        if (url.pathname === '/api/room/new' && method === 'POST') {
            const { id, from } = await body(req);
            if (!ID.test(id ?? '')) return json(res, 400, { error: 'a name: letters, digits, - and _' });
            if (existsSync(roomFile(id))) return json(res, 409, { error: `${id} exists already` });
            const data = from && existsSync(roomFile(from))
                ? { ...readJson(roomFile(from)), id, name: id.toUpperCase().replace(/-/g, ' '), source: 'editor', edited: true, copiedFrom: from }
                : emptyRoom(id);
            writeJson(roomFile(id), data);
            writeJson(INDEX, [...ids(), id]);
            return json(res, 200, data);
        }
        if (url.pathname === '/api/house') {
            if (method === 'PUT') {
                writeJson(HOUSE, await body(req));
                return json(res, 200, { ok: true });
            }
            return json(res, 200, readHouse());
        }
        if (url.pathname === '/api/bake' && method === 'POST') {
            const force = url.searchParams.get('force') ?? undefined;
            if (force && force !== 'all' && !ID.test(force)) return json(res, 400, { error: `bad id ${force}` });
            const log = await bake(force);
            return json(res, 200, { log, rooms: listRooms() });
        }
        if (url.pathname.startsWith('/vendor/three/')) return serve(res, THREE, url.pathname.slice('/vendor/three/'.length));
        return serve(res, PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname);
    } catch (error) {
        json(res, 500, { error: String(error?.message ?? error) });
    }
}).listen(PORT, () => {
    if (!existsSync(INDEX)) console.log('[lava editor] no baked rooms yet: node games/lava/tools/bake-rooms.mjs (or Rebake in the page)');
    console.log(`[lava editor] http://localhost:${PORT}`);
});
