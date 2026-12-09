#!/usr/bin/env node
// fill-house.mjs: fills the house (games/lava/rooms/house.json, 50 rooms) with layouts, spread on the difficulty curve.
//
//   node games/lava/tools/fill-house.mjs [--seed 1] [--features 20]
//
// - Feature rooms (`--features`, 20): the hand-made rooms (baked: living, kitchen, bedroom, playroom, attic, tower) and
//   variants of them, the bedroom most (5 bedrooms in all). A variant (seeded) is some of:
//     calm:   its hazards slower or fewer;
//     fierce: a stomper or a swinging axe added over a wide block on the way (timing: never a block you can't cross);
//     detour: a trampoline up to a ledge, or a spinner's platform, off the way to the room's key (its last gem).
// - Runner rooms: the rest, from tools/gen-chunks.mjs (the generated runs), many tried at many difficulties, the ones
//   nearest the curve kept.
// - Placed: the living room first, the tower last (the summit); feature rooms 3rd and 5th of each stretch of 5 (the peak
//   before each teleporter is one); each room nearest its aim (score.js targetScore), no theme twice running among the
//   feature rooms, no hazard kind twice running where it can be helped. Turns right, left... (a zigzag: no overlaps),
//   stairs 2 up, a teleporter after every 5th, the summit last.
// Writes the new layouts (rooms/<id>.json, `filled: true`), the index, and house.json (the old one kept as
// house.backup.json). Run it again: its old layouts go (but any edited in the editor since), new ones come.

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateRun } from './gen-chunks.mjs';
import { HOUSE_CURVE, features, routeSteps, scoreRoom, targetScore } from '../web/public/score.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1]]);
    return pairs;
}, []));
const SEED = Number(args.seed ?? 1);
const FEATURES = Number(args.features ?? 20);
const HOUSE_SIZE = HOUSE_CURVE.rooms, EVERY = HOUSE_CURVE.every;
/** The warm-up: no feature rooms in it (generated runs at the curve's easy end). */
const WARM_UP = HOUSE_CURVE.easy?.rooms ?? 0;

const ROOMS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'rooms');
const HALF = 7.85, WALL_CLEAR = 0.45, MAX_GAP = 2.3, JUMP_UP = 1.2;
const TOYS = { blue: '#3a86ff', green: '#2ec27e', purple: '#8f5bff', yellow: '#ffc93c', pink: '#ff5fa2', teal: '#1fc8d6' };
/** How many variants of each hand-made room (the bedroom most: five bedrooms). */
const VARIANTS = { bedroom: 5, kitchen: 3, playroom: 4, attic: 3, tower: 3, living: 1 };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

const read = file => JSON.parse(readFileSync(file, 'utf-8'));
const write = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const round = v => Math.round(v * 100) / 100;
function random(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ---- the layouts there are; the last fill's go ----
const indexFile = join(ROOMS, 'index.json');
let index = read(indexFile);
const removed = [];
for (const id of [...index]) {
    const file = join(ROOMS, `${id}.json`);
    if (!existsSync(file)) continue;
    const data = read(file);
    if (data.filled && !data.edited) {
        rmSync(file);
        removed.push(id);
    }
}
index = index.filter(id => !removed.includes(id));
const base = Object.fromEntries(Object.keys(VARIANTS).map(id => [id, read(join(ROOMS, `${id}.json`))]));

// ---- feature rooms: variants of the hand-made ones ----
/** A box on a room's floor plan: its footprint, `margin` out. */
const area = (b, margin = 0) => ({ minX: b.x - b.w / 2 - margin, maxX: b.x + b.w / 2 + margin, minZ: b.z - b.d / 2 - margin, maxZ: b.z + b.d / 2 + margin });
const crosses = (a, b) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
const gapBetween = (a, b) => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2), Math.max(0, Math.abs(a.z - b.z) - (a.d + b.d) / 2));

/** Everything solid in a room as boxes (x, z, w, d, top): the way, blocks, furniture, movers over their travel. */
function solids(room) {
    const boxes = routeSteps(room).flatMap(s => s.boxes.map(b => ({ x: b.x, z: b.z, w: b.w, d: b.d, top: b.y1 })));
    for (const s of routeSteps(room)) {
        const r = s.reach;
        boxes.push({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ, top: r.high });
    }
    for (const t of room.toys) boxes.push({ x: t.x, z: t.z, w: t.w, d: t.d, top: t.top });
    for (const list of ['blocks', 'hidden']) for (const b of room[list]) boxes.push({ x: b.x, z: b.z, w: b.w, d: b.d, top: (b.base ?? 0) + b.h });
    for (const p of room.props) boxes.push({ x: p.x, z: p.z, w: 1.2, d: 1.2, top: p.top ?? p.y + 0.8 });
    // (Hazards: 3 m round, kept clear.)
    for (const h of room.hazards) for (const d of h.defs ?? []) {
        const [x, z] = d.at ? [d.at[0], d.at[2]] : [d.x, d.z];
        if (x !== undefined) boxes.push({ x, z, w: 3, d: 3, top: 0 });
    }
    return boxes;
}

/** A detour (`kind`) off a block on the way, to a new key spot (the room's last gem): its pieces added; false: no room. */
function addDetour(room, kind, rand) {
    const steps = routeSteps(room).filter(s => s.step.kind === 'hop');
    const from = steps.filter(s => s.step.z > room.length * 0.2 && s.step.z < room.length * 0.8);
    for (let i = from.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [from[i], from[j]] = [from[j], from[i]]; }
    const others = solids(room);
    const clear = p => others.every(o => !crosses(area(p, 0.6), area(o)));
    const inside = p => Math.abs(p.x) + p.w / 2 <= HALF - WALL_CLEAR && p.z - p.d / 2 > 1 && p.z + p.d / 2 < room.length - 1.5;
    for (const s of from) {
        const start = s.step;
        for (const side of start.x > 0 ? [-1, 1] : [1, -1]) {
            if (kind === 'trampoline') {
                const size = 2.8;
                const pad = { x: round(start.x + side * (start.w / 2 + 1.2 + size / 2)), z: start.z, w: size, d: size, top: start.top };
                const ledge = { x: pad.x, z: round(pad.z + size / 2 + 1.4), w: 1.8, d: 1.8, top: round(pad.top + 2.45) };
                if (![pad, ledge].every(p => inside(p) && clear(p))) continue;
                if ([...others, pad].some(o => gapBetween(o, ledge) <= MAX_GAP + 0.3 && ledge.top - o.top <= JUMP_UP + 0.3)) continue;
                room.toys.push({ ...pad, color: TOYS.pink, base: 0 }, { ...ledge, color: TOYS.purple, base: 0 });
                room.hazards.push({ kind: 'trampolines', defs: [{ x: pad.x, z: pad.z, top: pad.top, side: true }] });
                room.gems.push([ledge.x, round(ledge.top + 1.1), ledge.z]);
                return true;
            }
            const size = 4.6;
            const deck = { x: round(start.x + side * (start.w / 2 + 1.2 + size / 2)), z: start.z, w: size, d: size, top: start.top };
            if (!inside(deck) || !clear(deck)) continue;
            room.toys.push({ ...deck, color: TOYS.yellow, base: 0 });
            room.hazards.push({ kind: 'spinners', defs: [{ x: deck.x, z: deck.z, top: deck.top, armLength: 2.1, speed: round(1.1 + rand() * 0.5), side: true }] });
            room.gems.push([deck.x, round(deck.top + 1.9), deck.z]);
            return true;
        }
    }
    return false;
}

/** Calm: arrows slower, every other def of a hazard with more than one gone. */
function calm(room) {
    for (const h of room.hazards) {
        if (h.kind === 'arrows') for (const d of h.defs) d.period = round(d.period * 1.35);
        if (h.defs && h.defs.length > 1 && h.kind !== 'trampolines' && h.kind !== 'spinners') h.defs = h.defs.filter((_d, i) => i % 2 === 0);
    }
}

/** Fierce: up to `most` of a stomper, an axe or an arrow trap over wide blocks on the way (not the first two nor the last;
 * 4 m clear of other hazards; never a block you can't cross: they're timed). */
function fierce(room, rand, most = 2) {
    const steps = routeSteps(room);
    const spots = room.hazards.flatMap(h => (h.defs ?? []).map(d => (d.at ? [d.at[0], d.at[2]] : [d.x, d.z])));
    let added = 0;
    for (let i = 2; i < steps.length - 2 && added < most; i++) {
        const s = steps[i];
        if (s.step.kind !== 'hop' || Math.min(s.step.w, s.step.d) < 1.4 || rand() < 0.25) continue;
        if (spots.some(([x, z]) => Math.hypot(x - s.step.x, z - s.step.z) < 4)) continue;
        const before = steps[i - 1].at;
        const back = [round(before[0]), round(before[1]), round(before[2])];
        const pick = rand();
        const kind = pick < 0.35 ? 'stompers' : pick < 0.7 ? 'axes' : 'arrows';
        // (Arrows: from the left wall right across, chest high over the block.)
        const def = kind === 'stompers'
            ? { x: s.step.x, z: s.step.z, width: round(Math.min(2.2, s.step.w)), depth: round(Math.min(2.2, s.step.d)), top: s.step.top, phase: round(rand()), back }
            : kind === 'axes' ? { x: s.step.x, z: s.step.z, top: s.step.top, axis: 'x', phase: round(rand()), back }
                : { at: [-7.8, round(s.step.top + 1.1), s.step.z], direction: 'x', range: 15.7, period: round(3.6 + rand()), offset: round(rand() * 2), back };
        let h = room.hazards.find(x => x.kind === kind);
        if (!h) room.hazards.push(h = { kind, defs: [] });
        h.defs.push(def);
        spots.push([s.step.x, s.step.z]);
        added++;
    }
    return added > 0;
}

const rand = random(SEED * 7717 + 3);
/** The recipes, mildest first: calm; calm with a detour; fierce 1, 2 (with a detour or not). Never more than two traps
 * added: a hand-made room has its own, more makes it a clutter. */
const RECIPES = [{ calm: true }, { calm: true, detour: true }, { fierce: 1 }, { fierce: 1, detour: true }, { fierce: 2 }, { fierce: 2, detour: true }];
const pool = [];
for (const theme of Object.keys(VARIANTS)) {
    pool.push({ id: theme, theme, data: base[theme], fresh: false, score: scoreRoom(base[theme]).score });
    RECIPES.forEach((recipe, k) => {
        const room = structuredClone(base[theme]);
        const changes = [];
        if (recipe.calm) { calm(room); changes.push('calm'); }
        if (recipe.fierce && fierce(room, rand, recipe.fierce)) changes.push(`fierce ${recipe.fierce}`);
        if (recipe.detour && addDetour(room, rand() < 0.5 ? 'trampoline' : 'spinner', rand)) changes.push('detour');
        if (!changes.length) return;
        delete room.edited;
        Object.assign(room, { source: 'feature', filled: true, variant: changes, from: theme });
        pool.push({ id: `${theme}~${k}`, theme, data: room, fresh: true, score: scoreRoom(room).score });
    });
}
// (Each theme's share: the room itself and its variants (VARIANTS more): five bedrooms, three of the others.)
const share = Object.fromEntries(Object.entries(VARIANTS).map(([theme, count]) => [theme, count + 1]));
// ---- runner rooms: many tried, scored ----
const TOYS_BY_NAME = TOYS;
/** A generated run as a room (what bake-rooms records of wings/Chunk.ts). */
function runRoom(chunk, id, name) {
    const hex = c => TOYS_BY_NAME[c] ?? c;
    const path = chunk.blocks.filter(b => b.path !== false);
    const room = {
        version: 1, id, name, source: 'generated', filled: true, difficulty: chunk.difficulty, detour: chunk.detour ?? null, sections: chunk.sections ?? [],
        length: chunk.length, exit: 'end', exitX: chunk.exitX, spawn: [path[0].x, path[0].top, path[0].z], heading: 0,
        route: [], toys: [], blocks: [], hidden: [], floors: [], stairs: [], props: [],
        decor: [{ name: 'lamp_standing', x: 6.8, y: 0, z: 2, turns: 0, solid: true }, { name: 'pictureframe_large_A', x: -7.8, y: 3, z: round(chunk.length / 2), turns: 1, solid: false }],
        movers: chunk.movers.map(m => ({ x: m.x, y: round(m.top - 0.4), z: m.z, w: m.w, h: 0.8, d: m.d, axis: m.axis, amount: m.amount, speed: m.speed, model: null, turns: 0, color: TOYS.teal })),
        gems: chunk.gems, coins: [], clusters: [], signs: [], visuals: [], hazards: [],
    };
    room.route = [...path.map(b => ({ kind: 'hop', x: b.x, z: b.z, w: b.w, d: b.d, top: b.top, color: hex(b.color) })),
        ...room.movers.map((_m, index) => ({ kind: 'mover', index }))]
        .sort((a, b) => (a.kind === 'mover' ? room.movers[a.index].z : a.z) - (b.kind === 'mover' ? room.movers[b.index].z : b.z));
    room.toys = chunk.blocks.filter(b => b.path === false).map(b => ({ x: b.x, z: b.z, w: b.w, d: b.d, top: b.top, color: hex(b.color), base: 0 }));
    // (A boulder ramp: as bake-rooms records wings/BoulderRamp.ts: 24 hidden steps as one stretch of the way, its slab,
    // rails and legs to see, the boulders.)
    for (const { foot, ...ramp } of chunk.ramps ?? []) {
        const count = 24, run = (ramp.toZ - ramp.fromZ) / count, rise = (ramp.toTop - ramp.fromTop) / count;
        const first = room.hidden.length;
        for (let i = 0; i < count; i++) {
            room.hidden.push({ x: ramp.x, z: round(ramp.fromZ + run * (i + 0.5)), w: ramp.width, d: round(run), h: round(ramp.fromTop + rise * (i + 0.5)), base: 0 });
        }
        room.route.push({ kind: 'path', top: round((ramp.fromTop + ramp.toTop) / 2), z: ramp.fromZ,
            colliders: Array.from({ length: count }, (_c, i) => ({ list: 'hidden', index: first + i })) });
        const slab = Math.hypot(ramp.toZ - ramp.fromZ, ramp.toTop - ramp.fromTop), slope = Math.atan2(ramp.toTop - ramp.fromTop, ramp.toZ - ramp.fromZ);
        const mid = { y: (ramp.fromTop + ramp.toTop) / 2, z: (ramp.fromZ + ramp.toZ) / 2 };
        const box = (x, y, z, w, h, d, rx, color) => room.visuals.push({ x: round(x), y: round(y), z: round(z), w, h: round(h), d: round(d), rx: round(rx), ry: 0, rz: 0, color });
        box(ramp.x, mid.y - 0.175, mid.z, ramp.width, 0.35, slab, -slope, TOYS.teal);
        for (const side of [-1, 1]) box(ramp.x + side * (ramp.width / 2 + 0.11), mid.y + 0.05, mid.z, 0.22, 0.3, slab, -slope, TOYS.yellow);
        for (const t of [0.28, 0.76]) {
            const height = ramp.fromTop + t * (ramp.toTop - ramp.fromTop) - 0.3;
            box(ramp.x, height / 2, ramp.fromZ + t * (ramp.toZ - ramp.fromZ), 1.2, height, 1.2, 0, TOYS.yellow);
        }
        room.hazards.push({ kind: 'boulders', ramp, foot });
    }
    if (room.route.some(s => s.kind === 'path')) {
        const zOf = s => s.kind === 'mover' ? room.movers[s.index].z : s.z;
        room.route.sort((a, b) => zOf(a) - zOf(b));
        for (const s of room.route) if (s.kind === 'path') delete s.z;
    }
    if (chunk.trampolines) room.hazards.push({ kind: 'trampolines', defs: chunk.trampolines });
    if (chunk.spinners) room.hazards.push({ kind: 'spinners', defs: chunk.spinners });
    if (chunk.stompers) room.hazards.push({ kind: 'stompers', defs: chunk.stompers });
    if (chunk.axes) room.hazards.push({ kind: 'axes', defs: chunk.axes });
    if (chunk.arrows) room.hazards.push({ kind: 'arrows', defs: chunk.arrows });
    return room;
}
/** The way in after a turn (Wing.ts ENTRY_X); a room's, by the turn of the corridor before it (house.json's, kept). */
const ENTRY_X = -3.65;
const turnsBefore = existsSync(join(ROOMS, 'house.json')) ? new Map(read(join(ROOMS, 'house.json')).rooms.map(r => [r.n, r.turn])) : new Map();
const entryOf = n => (turnsBefore.get(n - 1) ?? 'right') === 'straight' ? 0 : ENTRY_X;
const runs = [];
let made = 0;
// (Each run made for both ways in: after a turn (the first block at ENTRY_X) and after a straight corridor (the middle);
// a room gets one made for the way its corridor before comes in.)
for (const entryX of [ENTRY_X, 0]) {
    made = 0;
    for (const seed of [SEED * 11 + 1, SEED * 11 + 2, SEED * 11 + 3, SEED * 11 + 4]) {
        for (let step = 1; step <= 30; step++) {
            const chunk = generateRun(made, step * 0.05, { seed, entryX });
            runs.push({ chunk, score: scoreRoom(runRoom(chunk, 'x', 'x')).score });
            // (From a quarter of the way up: the same run with a boulder ramp too (boulders: easy to read, the players' favourite).)
            if (step >= 5) {
                const ramped = generateRun(made, step * 0.05, { seed, ramp: true, entryX });
                if (ramped.ramps) runs.push({ chunk: ramped, score: scoreRoom(runRoom(ramped, 'x', 'x')).score });
            }
            made++;
        }
    }
}

// ---- placing ----
const slots = Array.from({ length: HOUSE_SIZE }, (_r, i) => ({ n: i + 1, target: targetScore(i + 1) }));
const isFeature = n => n === 1 || n === HOUSE_SIZE || (n > WARM_UP && (n % EVERY === 0 || n % EVERY === 3));
const featureSlots = slots.filter(s => isFeature(s.n));
const placed = new Map();
const taken = new Set();
const left = Object.fromEntries(Object.entries(share));
const take = (n, f) => { placed.set(n, f); taken.add(f); left[f.theme]--; };
// (The living room itself first; the hardest tower last.)
take(1, pool.find(f => f.id === 'living'));
take(HOUSE_SIZE, pool.filter(f => f.theme === 'tower').sort((a, b) => b.score - a.score)[0]);
// (The rest: the hardest aims first (hard rooms are scarce), each the nearest room left whose theme still has a share.)
for (const s of featureSlots.filter(s => !placed.has(s.n)).sort((a, b) => b.target - a.target)) {
    const pick = pool.filter(f => !taken.has(f) && left[f.theme] > 0)
        .sort((a, b) => Math.abs(a.score - s.target) - Math.abs(b.score - s.target))[0];
    take(s.n, pick);
}
// (The variants picked, named in the house's order: BEDROOM II, III...)
const numbered = {};
for (const n of [...placed.keys()].sort((a, b) => a - b)) {
    const f = placed.get(n);
    if (!f.fresh) continue;
    numbered[f.theme] = (numbered[f.theme] ?? 1) + 1;
    f.id = `${f.theme}-${numbered[f.theme]}`;
    Object.assign(f.data, { id: f.id, name: `${base[f.theme].name} ${ROMAN[numbered[f.theme]]}` });
}
const feature = [...placed.values()];
const order = featureSlots.map(s => s.n);
for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < order.length - 1; i++) {
        const here = placed.get(order[i]), before = placed.get(order[i - 1]);
        if (here.theme !== before.theme) continue;
        // (The nearest other slot (not the first or last) whose room's theme fits on both sides.)
        let best;
        for (let j = 1; j < order.length - 1; j++) {
            if (j === i) continue;
            const other = placed.get(order[j]);
            const fitsHere = other.theme !== before.theme && other.theme !== placed.get(order[i + 1])?.theme;
            const fitsThere = here.theme !== placed.get(order[j - 1])?.theme && here.theme !== placed.get(order[j + 1])?.theme;
            if (!fitsHere || !fitsThere) continue;
            const cost = Math.abs(other.score - slots[order[i] - 1].target) + Math.abs(here.score - slots[order[j] - 1].target);
            if (!best || cost < best.cost) best = { j, cost };
        }
        if (best) { placed.set(order[i], placed.get(order[best.j])); placed.set(order[best.j], here); }
    }
}
// (The runs: each slot in turn, the unused run nearest its aim; a hazard kind the room before had costs a little.)
const used = new Set();
let runNumber = 0;
for (const s of slots) {
    if (placed.has(s.n)) continue;
    const before = placed.get(s.n - 1);
    const beforeTags = before ? features(before.data ?? before.room) : [];
    let best;
    const entry = entryOf(s.n);
    for (const [i, run] of runs.entries()) {
        if (used.has(i) || run.chunk.entryX !== entry) continue;
        // (The warm-up: no traps yet (a bounce is fine): jumps only.)
        if (s.n <= WARM_UP && (run.chunk.sections ?? []).some(name => ['spinner', 'stomper', 'axe', 'arrows'].includes(name))) continue;
        const room = runRoom(run.chunk, 'x', 'x');
        const repeat = features(room).filter(tag => tag !== 'movers' && beforeTags.includes(tag)).length;
        // (Its sections: the same as the room before's costs too (no two rooms alike running).)
        const sameSections = (run.chunk.sections ?? []).filter(name => (before?.data?.sections ?? []).includes(name)).length;
        const cost = Math.abs(run.score - s.target) + repeat * 0.6 + sameSections * 0.5;
        if (!best || cost < best.cost) best = { i, cost };
    }
    used.add(best.i);
    runNumber++;
    const id = `gen-${String(s.n).padStart(2, '0')}`;
    const room = runRoom(runs[best.i].chunk, id, `RUN ${runNumber}`);
    placed.set(s.n, { id, theme: 'run', data: room, fresh: true, score: runs[best.i].score });
}

// ---- writing ----
for (const f of placed.values()) {
    if (!f.fresh) continue;
    const file = join(ROOMS, `${f.id}.json`);
    // (One edited in the editor since: kept as it is (its place in the house goes to it).)
    if (existsSync(file) && read(file).edited) continue;
    write(file, f.data);
    if (!index.includes(f.id)) index.push(f.id);
}
write(indexFile, index);
const houseFile = join(ROOMS, 'house.json');
// (The turns and rises set in the editor are kept: only new rooms get the zigzag.)
const oldPlan = existsSync(houseFile) ? read(houseFile) : undefined;
if (oldPlan) write(join(ROOMS, 'house.backup.json'), oldPlan);
const kept = new Map((oldPlan?.rooms ?? []).map(r => [r.n, r]));
write(houseFile, {
    version: 1,
    rooms: slots.map((s, i) => ({ n: s.n, layout: placed.get(s.n).id, turn: kept.get(s.n)?.turn ?? (i % 2 === 0 ? 'right' : 'left'),
        rise: kept.get(s.n)?.rise ?? 2, teleporter: s.n % EVERY === 0 && s.n < HOUSE_SIZE, summit: s.n === HOUSE_SIZE })),
});

// ---- the summary: each stretch of 5, each room's score against its aim ----
const fitOf = (score, target) => (Math.abs(score - target) <= 1 ? 'on' : Math.abs(score - target) <= 2 ? 'near' : 'off');
const counts = { on: 0, near: 0, off: 0 };
const lines = [];
for (let from = 1; from <= HOUSE_SIZE; from += EVERY) {
    const parts = [];
    for (let n = from; n < from + EVERY; n++) {
        const f = placed.get(n);
        const score = f.score ?? scoreRoom(f.data).score;
        counts[fitOf(score, slots[n - 1].target)]++;
        parts.push(`${n} ${f.id} ${score.toFixed(1)}/${slots[n - 1].target.toFixed(1)}`);
    }
    lines.push(parts.join(' | '));
}
console.log(lines.join('\n'));
console.log(`Fit: ${counts.on} on, ${counts.near} near, ${counts.off} off. Feature rooms ${featureSlots.length} (${feature.filter(f => f.fresh).length} new variants), runs ${runNumber} (of ${runs.length} tried). Removed ${removed.length} old.`);
