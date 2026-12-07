#!/usr/bin/env node
// bake-rooms.mjs: writes every lava run room as data (games/lava/rooms/<id>.json), for the room editor.
//
//   node games/lava/tools/bake-rooms.mjs               (rooms saved from the editor, `edited: true`, are kept)
//   node games/lava/tools/bake-rooms.mjs --force <id>  (that one from code again; --force alone: all of them)
//   node games/lava/tools/bake-rooms.mjs --check       (every room file built the game's way, compared with the file)
//
// The hand-made rooms (game/wings/Living.ts ... Tower.ts) are code: each builder is run here against a recorder in place
// of the game's WingKit, and every call it makes is written down (in the room's own frame: x across, z along, y up; the
// way in at z 0, ENTRY_X across). The traps (ArrowTraps, Boulders, Traps' axes and stompers) are swapped for recorders of
// their definitions; moving blocks (a function of time in the code) are sampled into an axis, a reach and a speed. The
// generated runs (game/chunks.ts) go through their builder (wings/Chunk.ts) the same way. The game builds its house from these (game/House.ts, wings/RoomJson.ts).
//
// The format (`version: 1`), every number in metres (the room's frame):
//   id, name, source ('hand' | 'generated'), length, exit ('end' | 'right' | 'left' | 'none'), exitX (an end exit's
//   middle across), start (the way in's height; default the first step's top), spawn [x, y, z], heading
//   route:    the way, in order: { kind: 'hop' | 'path' | 'mover' | 'step', ... } (a hop: a toy block on the way; a path:
//             other colliders on the way ({ list, index } into toys/blocks/hidden/floors: an entry floor, a stair); a mover:
//             a moving block's index; a step: furniture on the way (`prop`: its index in props, its `top`))
//   stairs:   as written (their blocks are in blocks too, each a path step)
//   toys:     off the way: { x, z, w, d, top, color, base }
//   blocks:   plain blocks: { x, z, w, d, h, color, base, ledge }, hidden: invisible ones (a ramp's steps)
//   floors:   the entry floors; stairs; props (furniture with colliders); decor (to look at: { name, x, y, z, turns, solid })
//   movers:   { x, y, z, w, h, d, axis: 'x' | 'y' | 'z', amount, speed, model }
//   gems, coins: [x, y, z]; clusters: coin rows; signs; visuals: boxes seen only ({ x, y, z, w, h, d, rx, ry, rz, color })
//   hazards:  { kind: 'arrows', defs } | { kind: 'boulders', ramp, foot } | { kind: 'axes', defs } | { kind: 'stompers', defs }
//             | { kind: 'trampolines', defs: { x, z, top, radius?, side? } } | { kind: 'spinners', defs: { x, z, top, armLength?, speed?, side? } }
//             (`side`: on a detour off the way: optional, the score counts it less)

import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = resolve(HERE, '..');
const OUT = resolve(GAME, 'rooms');
const ROOMS = [
    { id: 'living', start: 0.5, file: 'Living', name: 'LIVING ROOM' },
    { id: 'kitchen', start: 1, file: 'Kitchen', name: 'KITCHEN' },
    { id: 'bedroom', start: 3, file: 'Bedroom', name: 'BEDROOM' },
    { id: 'playroom', start: 4.8, file: 'Playroom', name: 'PLAYROOM' },
    { id: 'attic', start: 0.5, file: 'Attic', name: 'ATTIC' },
    { id: 'tower', start: 4.4, file: 'Tower', name: 'TOWER' },
];

// (House.ts reads asset globs: only its EXITS are wanted by the rooms, taken from its source.)
const house = readFileSync(resolve(GAME, 'game/House.ts'), 'utf-8');
const exits = house.match(/export const EXITS = (\{[^}]*\});/)?.[1];
if (!exits) throw new Error('EXITS not found in House.ts');

const STUBS = {
    House: `export const EXITS = ${exits};`,
    ArrowTraps: `export class ArrowTraps { constructor(frame, defs) { globalThis.__room.hazard({ kind: 'arrows', defs: defs.map(d => ({ ...d, back: [d.back.x, d.back.y, d.back.z] })) }); } }`,
    Boulders: `export class Boulders { constructor(ramp, frame, foot) { globalThis.__room.hazard({ kind: 'boulders', ramp: { ...ramp }, foot: [foot.x, foot.y, foot.z] }); } }`,
    Traps: `export function axes(w, defs) { globalThis.__room.hazard({ kind: 'axes', defs }); return { kind: 'axes' }; }
            export function stompers(w, defs) { globalThis.__room.hazard({ kind: 'stompers', defs }); return { kind: 'stompers' }; }
            export function trampolines(w, defs) { globalThis.__room.hazard({ kind: 'trampolines', defs }); return { kind: 'trampolines' }; }
            export function spinners(w, defs) { globalThis.__room.hazard({ kind: 'spinners', defs }); return { kind: 'spinners' }; }`,
};

const entry = ROOMS.map(room => `export { build as ${room.id} } from './game/wings/${room.file}';`).join('\n')
    + `\nexport { CHUNKS } from './game/chunks';\nexport { build as chunk } from './game/wings/Chunk';\nexport { build as json } from './game/wings/RoomJson';`;
const bundle = await build({
    stdin: { contents: entry, resolveDir: GAME, loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error',
    plugins: [{
        name: 'room-stubs',
        setup(b) {
            b.onResolve({ filter: /^\.\.\/(House|ArrowTraps|Boulders|Traps)$/ }, args => ({ path: args.path.slice(3), namespace: 'stub' }));
            b.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: STUBS[args.path], loader: 'js' }));
        },
    }],
});
const temp = resolve(GAME, 'tools', '.rooms-bundle.mjs');
writeFileSync(temp, bundle.outputFiles[0].text);
const THREE = await import('three');
const mod = await import(pathToFileURL(temp).href + `?t=${Date.now()}`);

const r2 = v => Math.round(v * 1000) / 1000;
const v3 = v => [r2(v.x), r2(v.y), r2(v.z)];

/** A moving block's path (a function of time) as an axis, its reach each way about the middle and its speed. */
function sampleMover(path) {
    const out = new THREE.Vector3(), min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const seconds = 60, step = 1 / 60, samples = [];
    for (let t = 0; t <= seconds; t += step) {
        path(t, out);
        samples.push(out.clone());
        min.min(out);
        max.max(out);
    }
    const span = max.clone().sub(min);
    const axis = span.x >= span.y && span.x >= span.z ? 'x' : span.y >= span.z ? 'y' : 'z';
    const middle = min.clone().add(max).multiplyScalar(0.5);
    // (Its speed (radians a second) from how often it crosses its middle.)
    let crossings = 0;
    for (let i = 1; i < samples.length; i++) if ((samples[i - 1][axis] - middle[axis]) * (samples[i][axis] - middle[axis]) < 0) crossings++;
    const speed = crossings > 0 ? (Math.PI * crossings) / seconds : 0;
    return { middle, axis, amount: r2(span[axis] / 2), speed: r2(speed) };
}

function recorder(room) {
    const data = {
        version: 1, id: room.id, name: room.name, source: 'hand', length: 0, exitX: 0, spawn: [0, 0, 0], heading: 0,
        route: [], toys: [], blocks: [], hidden: [], floors: [], stairs: [], props: [], decor: [], movers: [],
        gems: [], coins: [], clusters: [], signs: [], visuals: [], hazards: [],
    };
    const colliders = new Map();
    const collider = (record, list) => {
        const object = { min: new THREE.Vector3(record.x - record.w / 2, record.base ?? 0, record.z - record.d / 2),
            max: new THREE.Vector3(record.x + record.w / 2, record.top ?? (record.base ?? 0) + (record.h ?? 0), record.z + record.d / 2) };
        colliders.set(object, { list, index: data[list].length - 1 });
        return object;
    };
    const frame = { x: 0, z: 0, turns: 0, y: 0 };
    const w = {
        frame,
        kit: { material: color => new THREE.MeshStandardMaterial({ color }) },
        world: (x, y, z) => new THREE.Vector3(x, y, z),
        local: (x, z) => new THREE.Vector2(x, z),
        heading: (local = 0) => local,
        model: name => Object.assign(new THREE.Object3D(), { name }),
        walls: (length, exit) => {
            data.length = r2(length);
            data.exit = typeof exit === 'object' ? 'end' : exit || 'none';
            data.exitX = typeof exit === 'object' ? r2(exit.end) : 0;
        },
        hop: (x, z, width, depth, top, color) => {
            const record = { x: r2(x), z: r2(z), w: r2(width), d: r2(depth), top: r2(top), color };
            data.route.push({ kind: 'hop', ...record });
            return { min: new THREE.Vector2(x - width / 2, z - depth / 2), max: new THREE.Vector2(x + width / 2, z + depth / 2), top };
        },
        toy: (x, z, width, depth, top, color, base = 0) => {
            data.toys.push({ x: r2(x), z: r2(z), w: r2(width), d: r2(depth), top: r2(top), color, base: r2(base) });
            return collider(data.toys.at(-1), 'toys');
        },
        block: (x, z, width, depth, height, color, base = 0, ledge = false) => {
            data.blocks.push({ x: r2(x), z: r2(z), w: r2(width), d: r2(depth), h: r2(height), color, base: r2(base), ledge });
            return collider(data.blocks.at(-1), 'blocks');
        },
        hidden: (x, z, width, depth, height, base = 0) => {
            data.hidden.push({ x: r2(x), z: r2(z), w: r2(width), d: r2(depth), h: r2(height), base: r2(base) });
            return collider(data.hidden.at(-1), 'hidden');
        },
        entryFloor: (x, width, depth, top, entryX, color) => {
            data.floors.push({ x: r2(x), w: r2(width), d: r2(depth), top: r2(top), entryX: r2(entryX), color: color ?? null });
            return [collider({ x, z: depth / 2, w: width, d: depth, top }, 'floors')];
        },
        path: (list, top) => {
            data.route.push({ kind: 'path', top: r2(top), colliders: list.map(c => colliders.get(c)).filter(Boolean) });
            return { min: new THREE.Vector2(), max: new THREE.Vector2(), top };
        },
        // (As the kit does: a block per step, each a step of the way.)
        stairs: (x, z, count, width, rise, run, color, base = 0) => {
            data.stairs.push({ x: r2(x), z: r2(z), count, width: r2(width), rise: r2(rise), run: r2(run), color, base: r2(base) });
            for (let i = 0; i < count; i++) {
                const top = base + rise * (i + 1);
                w.path([w.block(x, z + run * (i + 0.5), width, run, top, color)], top);
            }
        },
        // (Its collider as a 0.8 m box (a crate's: the rooms stack them 0.8 apart), so a path over props finds them.)
        prop: (name, x, y, z, turns = 0) => {
            data.props.push({ name, x: r2(x), y: r2(y), z: r2(z), turns });
            const box = { min: new THREE.Vector3(x - 0.4, y, z - 0.4), max: new THREE.Vector3(x + 0.4, y + 0.8, z + 0.4) };
            colliders.set(box, { list: 'props', index: data.props.length - 1 });
            return [box];
        },
        step: (name, x, z, top, turns = 0, y = 0) => {
            data.props.push({ name, x: r2(x), y: r2(y), z: r2(z), turns, top: r2(top) });
            data.route.push({ kind: 'step', prop: data.props.length - 1, top: r2(top) });
            return {};
        },
        decor: (name, x, y, z, turns = 0, solid = true) => { data.decor.push({ name, x: r2(x), y: r2(y), z: r2(z), turns, solid }); },
        moving: (size, path, model, turns = 0) => {
            const { middle, axis, amount, speed } = sampleMover(path);
            data.movers.push({ x: r2(middle.x), y: r2(middle.y), z: r2(middle.z), w: r2(size.x), h: r2(size.y), d: r2(size.z), axis, amount, speed,
                model: model?.name ?? null, turns });
            data.route.push({ kind: 'mover', index: data.movers.length - 1 });
            return {};
        },
        sign: (text, x, y, z, rotation = 0, width = 2.4) => { data.signs.push({ text, x: r2(x), y: r2(y), z: r2(z), rotation: r2(rotation), width }); },
        coin: (x, y, z) => { data.coins.push([r2(x), r2(y), r2(z)]); },
        gem: (x, y, z) => { data.gems.push([r2(x), r2(y), r2(z)]); },
        cluster: (x, top, z, count, alongX = true) => { data.clusters.push({ x: r2(x), top: r2(top), z: r2(z), count, alongX }); },
        autoCoins: () => undefined,
        visual: object => {
            const geometry = object.geometry?.parameters ?? {};
            const color = object.material?.color ? `#${object.material.color.getHexString()}` : '#888888';
            data.visuals.push({ x: r2(object.position.x), y: r2(object.position.y), z: r2(object.position.z),
                w: r2(geometry.width ?? 1), h: r2(geometry.height ?? 1), d: r2(geometry.depth ?? 1),
                rx: r2(object.rotation.x), ry: r2(object.rotation.y), rz: r2(object.rotation.z), color });
            return object;
        },
    };
    return { w, data };
}

// ---- --check: every room file built the game's way (wings/RoomJson.ts) through the same recorder, compared with the
// file: what the game builds is what the file (and the editor) says. Writes nothing. ----
if (process.argv.includes('--check')) {
    const { readdirSync } = await import('node:fs');
    const near = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.02 : JSON.stringify(a) === JSON.stringify(b);
    const same = (a, b) => {
        if (Array.isArray(a) || (a && typeof a === 'object')) {
            if (!b || typeof b !== 'object') return false;
            if (Array.isArray(a) && (!Array.isArray(b) || a.length !== b.length)) return false;
            const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter(k => a[k] !== undefined && a[k] !== null && b[k] !== undefined && b[k] !== null));
            return [...keys].every(k => same(a[k], b[k]));
        }
        return near(a, b);
    };
    let bad = 0, count = 0;
    for (const file of readdirSync(OUT).filter(f => f.endsWith('.json') && !f.startsWith('house') && f !== 'index.json')) {
        const room = JSON.parse(readFileSync(resolve(OUT, file), 'utf-8'));
        const { w, data } = recorder({ id: room.id, name: room.name });
        globalThis.__room = { hazard: hazard => data.hazards.push(hazard) };
        const result = mod.json(w, room);
        data.spawn = v3(result.spawn);
        count++;
        // (Stairs are built from their blocks: the stairs list itself is notes. A mover's speed is sampled: near enough.)
        const problems = [];
        for (const key of ['route', 'toys', 'blocks', 'hidden', 'floors', 'props', 'decor', 'gems', 'coins', 'clusters', 'signs', 'visuals', 'hazards', 'spawn', 'length', 'exitX']) {
            const a = key === 'route' ? room.route.map(({ z, ...r }) => r) : room[key];
            if (!same(a ?? [], data[key] ?? [])) problems.push(key);
        }
        if (room.movers.length !== data.movers.length || room.movers.some((m, i) => m.axis !== data.movers[i].axis
            || Math.abs(m.amount - data.movers[i].amount) > 0.05 || Math.abs(m.y - data.movers[i].y) > 0.05)) problems.push('movers');
        if (problems.length) { bad++; console.log(`${room.id}: differs in ${problems.join(', ')}`); }
    }
    await import('node:fs').then(fs => fs.rmSync(temp, { force: true }));
    console.log(`Checked ${count} rooms: ${bad ? `${bad} differ` : 'every one builds as its file says'}.`);
    process.exit(bad ? 1 : 0);
}

mkdirSync(OUT, { recursive: true });
const written = [];
// (A room saved from the editor (`edited: true`) is kept: --force rebakes it from code anyway (--force all, or --force <id>).)
const forceAt = process.argv.indexOf('--force');
const force = forceAt < 0 ? undefined : process.argv[forceAt + 1] ?? 'all';
const kept = [];
function write(id, data) {
    const file = resolve(OUT, `${id}.json`);
    if (existsSync(file) && force !== 'all' && force !== id && JSON.parse(readFileSync(file, 'utf-8')).edited) {
        kept.push(id);
        return false;
    }
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
    return true;
}
for (const room of ROOMS) {
    const { w, data } = recorder(room);
    globalThis.__room = { hazard: hazard => data.hazards.push(hazard) };
    const result = mod[room.id](w);
    // (The way in's height: House's tuned value (the landing before meets it), not always the first top.)
    data.start = room.start;
    data.spawn = v3(result.spawn);
    data.heading = r2(result.heading);
    if (write(room.id, data)) written.push(`${room.id} (${data.route.length} on the way, ${data.toys.length} off it, ${data.hazards.length} hazards)`);
}
// (The generated runs: through their builder (wings/Chunk.ts) too, the same recorder.)
mod.CHUNKS.forEach((chunk, i) => {
    const id = `run-${i + 1}`;
    const { w, data } = recorder({ id, name: chunk.name });
    data.source = 'generated';
    data.difficulty = chunk.difficulty;
    globalThis.__room = { hazard: hazard => data.hazards.push(hazard) };
    const result = mod.chunk(w, chunk);
    // (Chunk.ts builds the blocks, then the movers: the way through is by how far along each is.)
    const along = step => (step.kind === 'mover' ? data.movers[step.index].z : step.z);
    data.route.sort((a, b) => along(a) - along(b));
    data.spawn = v3(result.spawn);
    data.heading = r2(result.heading);
    if (write(id, data)) written.push(`${id} (${chunk.name}, difficulty ${chunk.difficulty}: ${data.route.length} on the way, ${data.movers.length} moving)`);
});
// (The index: the baked rooms in the game's order, then any the editor made, as they were.)
const baked = [...ROOMS.map(r => r.id), ...mod.CHUNKS.map((_c, i) => `run-${i + 1}`)];
const before = existsSync(resolve(OUT, 'index.json')) ? JSON.parse(readFileSync(resolve(OUT, 'index.json'), 'utf-8')) : [];
writeFileSync(resolve(OUT, 'index.json'), `${JSON.stringify([...baked, ...before.filter(id => !baked.includes(id))], null, 2)}\n`);
await import('node:fs').then(fs => fs.rmSync(temp, { force: true }));
console.log(`Baked ${written.length} rooms into games/lava/rooms:\n  ${written.join('\n  ')}`);
if (kept.length) console.log(`Kept (edited in the editor; --force <id> to rebake it): ${kept.join(', ')}`);
