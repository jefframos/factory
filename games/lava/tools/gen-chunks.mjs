#!/usr/bin/env node
// gen-chunks.mjs: generates the lava course's level chunks past the sky hub, easy to hard, into game/chunks.ts.
//
//   node games/lava/tools/gen-chunks.mjs [--count 6] [--seed 7] [--from 0.1] [--to 1] [--detours trampoline,spinner|none] [--ramps on|2,4,6]
//
// Each chunk is one run (a long lava room, in at ENTRY_X, out through its end wall), its difficulty going from `from` (the
// first) to `to` (the last). Difficulty sets: the room's length, the toy blocks' size (smaller), the gaps (wider), how far
// the way swings side to side, how much it climbs per jump, and how many blocks move. The same seed always gives the same
// chunks. The output is plain data, made to be hand-edited after; House.ts puts a safe room (a checkpoint, a trophy,
// stairs, a turn) after each one. Coins are laid by the game (WingKit.autoCoins).
//
// A detour in each run (`--detours`: which kinds, taken in turn; none: no detours): off the way, a jump from a block on it,
// to the run's key (its last gem: the game puts the key there when the run has one), never needed to get through:
//  - trampoline: a platform with a trampoline, and a ledge too high to jump to (from anywhere on the way) but a bounce's
//    reach from the pad: the key on the ledge;
//  - spinner: a wide platform, a spinner on it sweeping it, the key on the hub's top (jump the bars to the hub).
// Its own random numbers: the runs' ways are the same with or without it.
//
// A boulder ramp (`--ramps on`; tools/fill-house.mjs asks for it in some): a third of the way on, a jump onto its foot,
// up it dodging boulders rolling down (Boulders.ts, three lanes, one at a time), a block at its top; the run grows to fit.
//
// Limits (the player's base jump: jumpSpeed 7, gravity 20, speed about 4.5: about 1.2 up, 3 across): a gap is never wider
// than MAX_GAP, a step up never more than MAX_RISE.

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// (Run as a command: its arguments; imported (tools/fill-house.mjs): `generateRun` alone, the defaults here.)
const MAIN = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

const args = !MAIN ? {} : Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1]]);
    return pairs;
}, []));
const COUNT = Number(args.count ?? 6);
const SEED = Number(args.seed ?? 7);
const FROM = Number(args.from ?? 0.1);
const TO = Number(args.to ?? 1);
if (!(COUNT >= 1) || ![SEED, FROM, TO].every(Number.isFinite)) throw new Error('Bad arguments');
/** `--ramps on`: every run; `--ramps 2,4`: those runs (numbers from 1). */
const RAMPS = args.ramps === 'on' ? true : (args.ramps ?? '').split(',').filter(Boolean).map(Number);
const DETOURS = (args.detours ?? 'trampoline,spinner').split(',').filter(kind => kind === 'trampoline' || kind === 'spinner');

/** The room (Wing.ts): half its width, the way in's middle across x. */
const HALF = 7.85, ENTRY_X = -3.65, WALL_CLEAR = 0.45;
const MAX_GAP = 2.3, MAX_RISE = 1;
/** A plain jump's height (m): jumpSpeed 7, gravity 20. The trampoline's pad height and its bounce's (LavaConfig
 * TRAMPOLINES: 9.5 m/s, about 2.25 m over the pad); the spinner's hub (SPINNERS). */
const JUMP_UP = 1.2;
const TRAMPOLINE = { height: 0.55, reach: 2.25 };
const HUB = { height: 0.9 };
const COLORS = ['blue', 'yellow', 'pink', 'green', 'teal', 'purple'];

function random(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const lerp = (a, b, t) => a + (b - a) * t;
const round = (v) => Math.round(v * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The gap between two blocks' tops (edge to edge, flat). */
function gapBetween(a, b) {
    const dx = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2);
    const dz = Math.max(0, Math.abs(a.z - b.z) - (a.d + b.d) / 2);
    return Math.hypot(dx, dz);
}

/** A block's footprint, `margin` out (a mover's over its travel). */
function area(b, margin = 0) {
    const ax = b.axis === 'x' ? b.amount : 0;
    return { minX: b.x - b.w / 2 - ax - margin, maxX: b.x + b.w / 2 + ax + margin, minZ: b.z - b.d / 2 - margin, maxZ: b.z + b.d / 2 + margin };
}
const crosses = (a, b) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
/** A block's highest top (a mover's at the top of its travel). */
const highest = b => b.top + (b.axis === 'y' ? b.amount : 0);

/**
 * A detour of `kind` off a block on the way: its blocks (off the way), its trampolines or spinners, the key's spot; or
 * undefined (no room anywhere). Clear of every block and mover (0.6 m round); inside the walls; a jump (1.2 m) from the
 * block it starts at.
 */
function detour(kind, blocks, movers, length, rand, d, ramps = []) {
    const way = blocks.filter(b => b.path !== false);
    const from = way.filter((b, i) => i > 0 && i < way.length - 1 && b.z > length * 0.2 && b.z < length * 0.75);
    // (Shuffled: anywhere along, not always the first that fits.)
    for (let i = from.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [from[i], from[j]] = [from[j], from[i]]; }
    // (A ramp as a block over its footprint (rails too), at its top.)
    const rampAreas = ramps.map(r => ({ x: r.x, z: (r.fromZ + r.toZ) / 2, w: r.width + RAMP.rails * 2, d: r.toZ - r.fromZ, top: r.toTop }));
    const others = [...blocks, ...movers, ...rampAreas];
    const clear = piece => others.every(o => !crosses(area(piece, 0.6), area(o)));
    const inside = piece => Math.abs(piece.x) + piece.w / 2 <= HALF - WALL_CLEAR && piece.z + piece.d / 2 < length - 1.5;
    for (const start of from) {
        for (const side of start.x > 0 ? [-1, 1] : [1, -1]) {
            if (kind === 'trampoline') {
                const size = 2.8;
                const pad = { x: round(start.x + side * (start.w / 2 + 1.2 + size / 2)), z: start.z, w: size, d: size, top: start.top, color: 'pink', path: false };
                const ledge = { x: pad.x, z: round(pad.z + size / 2 + 0.5 + 0.9), w: 1.8, d: 1.8, top: round(pad.top + TRAMPOLINE.height + TRAMPOLINE.reach - 0.35), color: 'purple', path: false };
                if (![pad, ledge].every(p => inside(p) && clear(p))) continue;
                // (Only the bounce gets there: nothing on the way (nor the pad's block) a jump below it, in reach.)
                const jumpable = [...others, pad].some(o => gapBetween(o, ledge) <= MAX_GAP + 0.3 && ledge.top - highest(o) <= JUMP_UP + 0.3);
                if (jumpable) continue;
                return { blocks: [pad, ledge], trampolines: [{ x: pad.x, z: pad.z, top: pad.top, side: true }], key: [ledge.x, round(ledge.top + 1.1), ledge.z] };
            }
            if (kind === 'spinner') {
                const size = 4.6;
                const deck = { x: round(start.x + side * (start.w / 2 + 1.2 + size / 2)), z: start.z, w: size, d: size, top: start.top, color: 'yellow', path: false };
                if (!inside(deck) || !clear(deck)) continue;
                return { blocks: [deck], spinners: [{ x: deck.x, z: deck.z, top: deck.top, armLength: 2.1, speed: round(lerp(1, 1.6, d)), side: true }],
                    key: [deck.x, round(deck.top + HUB.height + 1), deck.z] };
            }
        }
    }
    return undefined;
}

/** One run: number `index` (its name, and its random numbers with `seed`), at `difficulty` (0 easy, 1 hard; past 1 harder
 * still: every limit above holds), with a detour of `detours`' kinds (in turn by index). */
export function generateRun(index, difficulty, { seed = SEED, detours = DETOURS, ramp = RAMPS } = {}) {
    return chunk(index, difficulty, seed, detours, Array.isArray(ramp) ? ramp.includes(index + 1) : ramp);
}

/** A boulder ramp (Boulders.ts): its width (rails outside it), the gap jumped onto its foot, the block on its top. */
const RAMP = { width: 4.4, rails: 0.4, gap: 1.3, onto: 0.3, landing: 2.6 };

function chunk(index, difficulty, seed = SEED, detours = DETOURS, withRamp = false) {
    const SEED = seed, DETOURS = detours;
    // (Its own numbers: the blocks before it are the same as the run without one.)
    const rampRand = random(SEED * 1000 + index * 97 + 4241);
    const ramps = [];
    const rand = random(SEED * 1000 + index * 97 + 13);
    const d = difficulty;
    let length = round(26 + d * 12 + rand() * 4);
    const start = { x: ENTRY_X, z: 1.8, w: 3.6, d: 3.2, top: 1, color: 'blue' };
    const blocks = [start];
    const movers = [];
    const gems = [];
    let last = start;
    let colour = 1;
    // (Room left for the last block, on to the end wall.)
    while (last.z + last.d / 2 < length - 7) {
        // (The boulder ramp, once, a third of the way on: a jump onto its foot, walk up it dodging the boulders, a block at
        // its top. Not off a moving block (a hit puts you back on the one before).)
        if (withRamp && !ramps.length && blocks.length > 1 && !last.axis && last.z > length * 0.25) {
            const run = round(lerp(7, 10, Math.min(d, 1)) + rampRand() * 1.5);
            const edge = HALF - RAMP.width / 2 - RAMP.rails - WALL_CLEAR;
            const x = round(clamp(last.x + (rampRand() * 2 - 1) * 1.2, -edge, edge));
            const fromZ = round(last.z + last.d / 2 + RAMP.gap);
            const fromTop = round(last.top + RAMP.onto);
            const toTop = round(Math.min(9, fromTop + lerp(1.8, 2.8, Math.min(d, 1))));
            const ramp = { x, width: RAMP.width, fromZ, toZ: round(fromZ + run), fromTop, toTop, foot: [last.x, last.top, last.z] };
            ramps.push(ramp);
            // (Grown longer to fit it and still leave room after.)
            length = Math.max(length, round(ramp.toZ + RAMP.landing + 9));
            const landing = { x, z: round(ramp.toZ + RAMP.landing / 2), w: RAMP.width, d: RAMP.landing, top: toTop, color: COLORS[colour++ % COLORS.length] };
            blocks.push(landing);
            last = landing;
            continue;
        }
        const size = clamp(lerp(3, 1.5, d) + (rand() - 0.5) * 0.5, 1.3, 3.4);
        const depth = clamp(size + (rand() - 0.5) * 0.4, 1.3, 3.4);
        const gap = clamp(lerp(0.7, 2, d) * (0.8 + rand() * 0.4), 0.5, MAX_GAP);
        const swing = (rand() * 2 - 1) * lerp(1.5, 4.2, d);
        const x = clamp(last.x + swing, -HALF + size / 2 + WALL_CLEAR, HALF - size / 2 - WALL_CLEAR);
        // (Mostly up: the house climbs; now and then a drop.)
        const rise = clamp(lerp(-0.15, -0.35, d) + rand() * lerp(0.75, 1.35, d), -0.8, MAX_RISE);
        const top = clamp(last.top + rise, 0.6, 7);
        let z = last.z + last.d / 2 + depth / 2 + gap;
        const next = { x: round(x), z: round(z), w: round(size), d: round(depth), top: round(top), color: COLORS[colour++ % COLORS.length] };
        // (Swung far across, the gap's wider than meant: pull it in along z till it's in reach.)
        while (gapBetween(last, next) > MAX_GAP && next.z > last.z + 0.5) next.z = round(next.z - 0.2);
        z = next.z;
        // (Some blocks move (harder: more): up and down, or side to side across the gap's line.)
        if (blocks.length > 1 && rand() < lerp(0, 0.4, d)) {
            const axis = rand() < 0.5 ? 'y' : 'x';
            const room = HALF - next.w / 2 - WALL_CLEAR - Math.abs(next.x);
            movers.push({ ...next, axis, amount: round(axis === 'y' ? lerp(0.4, 0.9, d) : clamp(lerp(0.8, 1.8, d), 0.3, Math.max(0.3, room))),
                speed: round(lerp(0.6, 1.1, d) * (0.85 + rand() * 0.3)) });
        } else blocks.push(next);
        // (A gem now and then on a side block a jump off the way.)
        if (rand() < lerp(0.25, 0.4, d)) {
            const side = next.x > 0 ? -1 : 1;
            const gx = clamp(next.x + side * (next.w / 2 + 1.1 + 0.9), -HALF + 1.4, HALF - 1.4);
            const gem = { x: round(gx), z: round(z), w: 1.8, d: 1.8, top: round(next.top + 0.6), color: 'purple' };
            if (Math.abs(gem.x - next.x) > (gem.w + next.w) / 2 + 0.6) {
                blocks.push({ ...gem, path: false });
                gems.push([gem.x, round(gem.top + 1.1), gem.z]);
            }
        }
        last = next;
    }
    // (The last block: on to the end wall, the way out's doorway over its middle.)
    const exitX = round(clamp(last.x, -HALF + 2.4, HALF - 2.4));
    const gap = clamp(lerp(0.6, 1.4, d), 0.5, MAX_GAP);
    const from = last.z + last.d / 2 + gap;
    const end = { x: exitX, z: round((from + length) / 2), w: 3.2, d: round(length - from), top: last.top, color: 'teal' };
    if (end.d < 1.6) { end.d = 1.6; end.z = round(length - 0.8); }
    blocks.push(end);
    const run = { name: `RUN ${index + 1}`, difficulty: round(difficulty), length, start: start.top, end: end.top, exitX, blocks, movers, gems };
    if (ramps.length) run.ramps = ramps;
    // (The detour: its kind in turn (the other if there's no room for it); its key the last gem.)
    if (DETOURS.length) {
        const detourRand = random(SEED * 1000 + index * 97 + 7919);
        const kinds = [...DETOURS.slice(index % DETOURS.length), ...DETOURS.slice(0, index % DETOURS.length)];
        for (const kind of kinds) {
            const made = detour(kind, blocks, movers, length, detourRand, d, ramps);
            if (!made) continue;
            blocks.push(...made.blocks);
            if (made.trampolines) run.trampolines = made.trampolines;
            if (made.spinners) run.spinners = made.spinners;
            gems.push(made.key);
            run.detour = kind;
            break;
        }
    }
    return run;
}

if (MAIN) {
    const chunks = Array.from({ length: COUNT }, (_, i) => generateRun(i, COUNT === 1 ? FROM : lerp(FROM, TO, i / (COUNT - 1))));
    const out = resolve(dirname(fileURLToPath(import.meta.url)), '../game/chunks.ts');
    const body = `// chunks.ts: GENERATED by tools/gen-chunks.mjs (--count ${COUNT} --seed ${SEED} --from ${FROM} --to ${TO}${args.ramps ? ` --ramps ${args.ramps}` : ''}); fine to hand-edit
// after. The runs past the sky hub, easy to hard (wings/Chunk.ts builds one; House.ts puts a safe room after each).

import type { ChunkDef } from './wings/ChunkDef';

export const CHUNKS: readonly ChunkDef[] = ${JSON.stringify(chunks, null, 4)};
`;
    writeFileSync(out, body);
    for (const c of chunks) {
        console.log(`${c.name}: difficulty ${c.difficulty}, ${c.length} m, ${c.blocks.length} blocks, ${c.movers.length} moving, ${c.gems.length} gems, ${c.start} -> ${c.end} high, detour: ${c.detour ?? 'none'}`);
    }
    console.log(`Wrote ${out}`);
}
