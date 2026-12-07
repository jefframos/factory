#!/usr/bin/env node
// gen-chunks.mjs: generates the lava course's level chunks past the sky hub, easy to hard, into game/chunks.ts.
//
//   node games/lava/tools/gen-chunks.mjs [--count 6] [--seed 7] [--from 0.1] [--to 1]
//
// Each chunk is one run (a long lava room, in at ENTRY_X, out through its end wall), its difficulty going from `from` (the
// first) to `to` (the last). Difficulty sets: the room's length, the toy blocks' size (smaller), the gaps (wider), how far
// the way swings side to side, how much it climbs per jump, and how many blocks move. The same seed always gives the same
// chunks. The output is plain data, made to be hand-edited after; House.ts puts a safe room (a checkpoint, a trophy,
// stairs, a turn) after each one. Coins are laid by the game (WingKit.autoCoins).
//
// Limits (the player's base jump: jumpSpeed 7, gravity 20, speed about 4.5: about 1.2 up, 3 across): a gap is never wider
// than MAX_GAP, a step up never more than MAX_RISE.

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1]]);
    return pairs;
}, []));
const COUNT = Number(args.count ?? 6);
const SEED = Number(args.seed ?? 7);
const FROM = Number(args.from ?? 0.1);
const TO = Number(args.to ?? 1);
if (!(COUNT >= 1) || ![SEED, FROM, TO].every(Number.isFinite)) throw new Error('Bad arguments');

/** The room (Wing.ts): half its width, the way in's middle across x. */
const HALF = 7.85, ENTRY_X = -3.65, WALL_CLEAR = 0.45;
const MAX_GAP = 2.3, MAX_RISE = 1;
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

function chunk(index, difficulty) {
    const rand = random(SEED * 1000 + index * 97 + 13);
    const d = difficulty;
    const length = round(26 + d * 12 + rand() * 4);
    const start = { x: ENTRY_X, z: 1.8, w: 3.6, d: 3.2, top: 1, color: 'blue' };
    const blocks = [start];
    const movers = [];
    const gems = [];
    let last = start;
    let colour = 1;
    // (Room left for the last block, on to the end wall.)
    while (last.z + last.d / 2 < length - 7) {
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
    return { name: `RUN ${index + 1}`, difficulty: round(difficulty), length, start: start.top, end: end.top, exitX, blocks, movers, gems };
}

const chunks = Array.from({ length: COUNT }, (_, i) => chunk(i, COUNT === 1 ? FROM : lerp(FROM, TO, i / (COUNT - 1))));
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../game/chunks.ts');
const body = `// chunks.ts: GENERATED by tools/gen-chunks.mjs (--count ${COUNT} --seed ${SEED} --from ${FROM} --to ${TO}); fine to hand-edit
// after. The runs past the sky hub, easy to hard (wings/Chunk.ts builds one; House.ts puts a safe room after each).

import type { ChunkDef } from './wings/ChunkDef';

export const CHUNKS: readonly ChunkDef[] = ${JSON.stringify(chunks, null, 4)};
`;
writeFileSync(out, body);
for (const c of chunks) {
    console.log(`${c.name}: difficulty ${c.difficulty}, ${c.length} m, ${c.blocks.length} blocks, ${c.movers.length} moving, ${c.gems.length} gems, ${c.start} -> ${c.end} high`);
}
console.log(`Wrote ${out}`);
