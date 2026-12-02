// The race game's editor (`npm run editor` with GAME=race). The shared editor server (tools/world-editor: the models,
// their thumbnails, three.js, the shared browser helpers and styles) plus this game's own, all in data/cars.json:
//
//  - Cars tab: every vehicle in public/race/models/cars, and which are in the game (`cars`: the rivals drawn from them);
//    how cool each is (`grades`: 1 to 5, the game balances on it); the starter car (`starter`: a new player's).
//  - Variations tab: each car's looks (`variations`: made in the game's garage, its variation maker, which saves here:
//    PUT /api/variations from the game's page, so it answers any origin), and whether its own look is one (`noOwn`).
//    Each variation's picture: web/.thumbs/variation__<car>__<id>.png.
// Saved here; Vite reloads the game.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBody, readJson, send, startWorldEditor, writeJson } from '../../../tools/world-editor/server.mjs';

const PORT = process.env.EDITOR_PORT ? Number(process.env.EDITOR_PORT) : 4740;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CARS_FILE = path.join(HERE, '..', 'data', 'cars.json');
const CAR_MODELS = path.join(HERE, '..', '..', '..', 'public', 'race', 'models', 'cars');
const THUMBS_DIR = path.join(HERE, '.thumbs');
const SAFE = /^[\w-]+$/;
/** The test variation's id (every vehicle has the same). */
const TEST_ID = 'magenta-test';

const fileVersion = (file) => fs.stat(file).then((stat) => Math.round(stat.mtimeMs), () => 0);
const thumbOf = (car, id) => `variation__${car}__${id}.png`;

/** The vehicles there are (their models' names). */
async function vehicles() {
    const files = await fs.readdir(CAR_MODELS).catch(() => []);
    return files.filter((file) => file.endsWith('.glb')).map((file) => file.replace(/\.glb$/, '')).sort();
}

async function readCars() {
    const data = await readJson(CARS_FILE, { cars: [] });
    data.variations ??= {};
    data.noOwn ??= [];
    return data;
}

/** A car's variations deleted (in `data`), their pictures too; how many. */
async function dropVariations(data, car) {
    const list = data.variations[car] ?? [];
    for (const variation of list) if (SAFE.test(car) && SAFE.test(variation.id)) await fs.rm(path.join(THUMBS_DIR, thumbOf(car, variation.id)), { force: true });
    delete data.variations[car];
    return list.length;
}

/** A look as the game makes it (DirtyCar's CarStyle). */
function styleProblem(style) {
    if (!style || typeof style !== 'object') return 'No look';
    if (typeof style.paint !== 'string' || !Array.isArray(style.decals)) return 'The look needs its paint and details';
    return null;
}

async function api(req, res, url) {
    // (The game's page (another origin) reads and writes here: the variation maker, the picture maker.)
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (url.pathname === '/api/cars' && req.method === 'GET') {
        const data = await readCars();
        const thumbs = new Set(await fs.readdir(THUMBS_DIR).catch(() => []));
        // (Each variation's picture, if it has one; the time on it so a new one shows.)
        for (const [car, list] of Object.entries(data.variations)) {
            for (const variation of list) {
                const name = thumbOf(car, variation.id);
                variation.thumb = thumbs.has(name) ? `/thumbs/${name}?t=${await fileVersion(path.join(THUMBS_DIR, name))}` : null;
            }
        }
        send(res, 200, { ...data, vehicles: await vehicles(), version: await fileVersion(CARS_FILE) });
        return true;
    }
    if (url.pathname === '/api/cars' && req.method === 'PUT') {
        const { cars, grades, starter, version } = await readBody(req);
        const known = new Set(await vehicles());
        if (!Array.isArray(cars) || !cars.length) return send(res, 400, { error: 'Pick at least one car' }), true;
        const unknown = cars.filter((name) => !known.has(name));
        if (unknown.length) return send(res, 400, { error: `No such vehicle: ${unknown.join(', ')}` }), true;
        // (Only the list of cars written, into the file as it is now: the variations saved meanwhile kept.)
        void version;
        if (starter && !cars.includes(starter)) return send(res, 400, { error: `The starter car (${starter}) must be in the game` }), true;
        // (Grades: whole stars, 1 to 5.)
        const graded = {};
        for (const [car, grade] of Object.entries(grades ?? {})) if (known.has(car) && Number.isInteger(grade) && grade >= 1 && grade <= 5) graded[car] = grade;
        const data = await readCars();
        await writeJson(CARS_FILE, { ...data, cars: [...new Set(cars)], grades: graded, starter: starter ?? null });
        send(res, 200, { ok: true, version: await fileVersion(CARS_FILE) });
        return true;
    }
    // A variation saved from the game's variation maker: a new one (no id) or one changed; its picture with it.
    if (url.pathname === '/api/variations' && req.method === 'PUT') {
        const { car, id, name, style, thumb } = await readBody(req);
        if (!SAFE.test(car ?? '') || !(await vehicles()).includes(car)) return send(res, 400, { error: `No such vehicle: ${car}` }), true;
        const problem = styleProblem(style);
        if (problem) return send(res, 400, { error: problem }), true;
        const data = await readCars();
        const list = (data.variations[car] ??= []);
        let variation = id ? list.find((entry) => entry.id === id) : null;
        if (!variation) {
            variation = { id: `v${Date.now().toString(36)}`, name: '', style };
            list.push(variation);
        }
        variation.name = String(name || '').trim() || variation.name || `${car} ${list.length}`;
        variation.style = style;
        if (typeof thumb === 'string' && thumb.startsWith('data:image/png;base64,')) {
            await fs.mkdir(THUMBS_DIR, { recursive: true });
            await fs.writeFile(path.join(THUMBS_DIR, thumbOf(car, variation.id)), Buffer.from(thumb.slice('data:image/png;base64,'.length), 'base64'));
        }
        await writeJson(CARS_FILE, data);
        send(res, 200, { ok: true, id: variation.id, name: variation.name, version: await fileVersion(CARS_FILE) });
        return true;
    }
    // A variation's picture only (the picture maker: the file's not touched, so the game doesn't reload part way).
    if (url.pathname === '/api/variations/thumb' && req.method === 'POST') {
        const { car, id, thumb } = await readBody(req);
        if (!SAFE.test(car ?? '') || !SAFE.test(id ?? '') || typeof thumb !== 'string' || !thumb.startsWith('data:image/png;base64,')) return send(res, 400, { error: 'Bad picture' }), true;
        await fs.mkdir(THUMBS_DIR, { recursive: true });
        await fs.writeFile(path.join(THUMBS_DIR, thumbOf(car, id)), Buffer.from(thumb.slice('data:image/png;base64,'.length), 'base64'));
        send(res, 200, { ok: true });
        return true;
    }
    // The test variations (the whole body magenta, marked `test`: never in a race; the debug's car test shows them): made
    // again on every vehicle (`on`), or all taken off.
    if (url.pathname === '/api/variations/test' && req.method === 'POST') {
        const { on } = await readBody(req);
        const data = await readCars();
        for (const car of await vehicles()) {
            const list = (data.variations[car] ?? []).filter((variation) => !variation.test);
            if (on) list.push({ id: TEST_ID, name: 'MAGENTA TEST', test: true, style: { paint: '', decals: [], racing: null, side: null, body: 0xff00ff } });
            if (list.length) data.variations[car] = list;
            else delete data.variations[car];
            if (!on) await fs.rm(path.join(THUMBS_DIR, thumbOf(car, TEST_ID)), { force: true });
        }
        await writeJson(CARS_FILE, data);
        send(res, 200, { ok: true });
        return true;
    }
    // A car taken out of the game (from the Variations tab): off the list; its variations too (`variations`), pictures and all.
    if (url.pathname === '/api/cars/remove' && req.method === 'POST') {
        const { car, variations } = await readBody(req);
        const data = await readCars();
        if (!data.cars.includes(car)) return send(res, 404, { error: `${car} isn't in the game` }), true;
        if (data.cars.length <= 1) return send(res, 400, { error: 'The game needs at least one car' }), true;
        data.cars = data.cars.filter((name) => name !== car);
        if (variations) await dropVariations(data, car);
        await writeJson(CARS_FILE, data);
        send(res, 200, { ok: true });
        return true;
    }
    // Clean up: the variations (test ones too) of every car not in the game deleted, pictures and all; and the own looks
    // left out of cars no longer in it forgotten.
    if (url.pathname === '/api/variations/cleanup' && req.method === 'POST') {
        const data = await readCars();
        const gone = Object.keys(data.variations).filter((car) => !data.cars.includes(car));
        let count = 0;
        for (const car of gone) count += await dropVariations(data, car);
        data.noOwn = data.noOwn.filter((car) => data.cars.includes(car));
        await writeJson(CARS_FILE, data);
        send(res, 200, { ok: true, cars: gone.length, variations: count });
        return true;
    }
    if (url.pathname === '/api/variations/delete' && req.method === 'POST') {
        const { car, id } = await readBody(req);
        const data = await readCars();
        const list = data.variations[car] ?? [];
        const index = list.findIndex((entry) => entry.id === id);
        if (index < 0) return send(res, 404, { error: 'No such variation' }), true;
        list.splice(index, 1);
        if (!list.length) delete data.variations[car];
        await writeJson(CARS_FILE, data);
        if (SAFE.test(car) && SAFE.test(id)) await fs.rm(path.join(THUMBS_DIR, thumbOf(car, id)), { force: true });
        send(res, 200, { ok: true });
        return true;
    }
    if (url.pathname === '/api/variations/rename' && req.method === 'POST') {
        const { car, id, name } = await readBody(req);
        const data = await readCars();
        const variation = (data.variations[car] ?? []).find((entry) => entry.id === id);
        if (!variation || !String(name ?? '').trim()) return send(res, 400, { error: 'No such variation, or no name' }), true;
        variation.name = String(name).trim();
        await writeJson(CARS_FILE, data);
        send(res, 200, { ok: true });
        return true;
    }
    // A car's own look (as the model comes) one of its looks in the game, or not.
    if (url.pathname === '/api/variations/own' && req.method === 'POST') {
        const { car, on } = await readBody(req);
        const data = await readCars();
        const off = new Set(data.noOwn);
        if (on) off.delete(car);
        else off.add(car);
        data.noOwn = [...off].sort();
        await writeJson(CARS_FILE, data);
        send(res, 200, { ok: true });
        return true;
    }
    return false;
}

startWorldEditor({ game: 'race', port: PORT, title: 'race-editor', settingsFile: CARS_FILE, api });
