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
//  - spinner: a wide platform, a spinner on it sweeping it, the key on the hub's top (jump the bars to the hub);
//  - climb: two posts off to the side, each a step up, the key on the higher;
//  - far: two small islands out towards the far wall, the key on the last.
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
const DETOUR_KINDS = ['climb', 'trampoline', 'far', 'spinner'];
const DETOURS = (args.detours ?? DETOUR_KINDS.join(',')).split(',').filter(kind => DETOUR_KINDS.includes(kind));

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
            if (kind === 'climb') {
                const post = { x: round(start.x + side * (start.w / 2 + 1.3 + 0.7)), z: round(start.z + (rand() - 0.5)), w: 1.4, d: 1.4, top: round(start.top + 0.8), color: 'green', path: false };
                const high = { x: round(post.x + side * (1.4 + 1.2)), z: round(post.z + (rand() < 0.5 ? -1 : 1) * 0.8), w: 1.4, d: 1.4, top: round(post.top + 0.8), color: 'purple', path: false };
                if (![post, high].every(p => inside(p) && clear(p))) continue;
                return { blocks: [post, high], key: [high.x, round(high.top + 1.1), high.z] };
            }
            if (kind === 'far') {
                const gap = lerp(1.4, 2, d);
                const one = { x: round(start.x + side * (start.w / 2 + gap + 0.8)), z: round(start.z + 0.6), w: 1.6, d: 1.6, top: round(start.top + 0.2), color: 'teal', path: false };
                const two = { x: round(one.x + side * (1.6 + gap)), z: round(one.z + 0.9), w: 1.6, d: 1.6, top: round(one.top + 0.3), color: 'purple', path: false };
                if (![one, two].every(p => inside(p) && clear(p))) continue;
                return { blocks: [one, two], key: [two.x, round(two.top + 1.1), two.z] };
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
export function generateRun(index, difficulty, { seed = SEED, detours = DETOURS, ramp = RAMPS, entryX = ENTRY_X } = {}) {
    return chunk(index, difficulty, seed, detours, Array.isArray(ramp) ? ramp.includes(index + 1) : ramp, entryX);
}

/** A boulder ramp (Boulders.ts): its width (rails outside it), the gap jumped onto its foot, the block on its top. */
const RAMP = { width: 4.4, rails: 0.4, gap: 1.3, onto: 0.3, landing: 2.6 };

/**
 * The sections a run is made of (a run: 2 to 4 of them, never the same twice in a row, the harder the more and the
 * meaner): each lays a few blocks of the way its own way.
 *  - islands: big blocks, wide gaps, nearly level: roomy and easy, a breather;
 *  - stones: the classic stepping stones, swinging side to side (some move, harder);
 *  - pillars: narrow posts climbing in a rhythm (up, up, down);
 *  - beams: long narrow planks, along then across the room, a zigzag;
 *  - ledges: blocks hugging a side wall, climbing along it;
 *  - bounce: a trampoline on the way, up to a block no jump reaches;
 *  - spinner: a big deck with a spinner on it to get across;
 *  - stomper: a wide block with a stomper over it (run under while it's up);
 *  - axe: a long block an axe swings across;
 *  - arrows: blocks with an arrow trap firing across the room over one.
 * Every jump stays within MAX_GAP and MAX_RISE (the bounce's: the trampoline's reach), hazards never on the first or the
 * last block. Off the way: a gem now and then (two at most: no clutter), the detour to the key.
 */
const SECTIONS = {
    islands: { from: 0, blocks: [2, 3] },
    stones: { from: 0, blocks: [3, 5] },
    pillars: { from: 0.15, blocks: [3, 5] },
    beams: { from: 0.2, blocks: [3, 4] },
    ledges: { from: 0.25, blocks: [3, 4] },
    bounce: { from: 0.1, blocks: [2, 2] },
    spinner: { from: 0.35, blocks: [1, 1] },
    stomper: { from: 0.3, blocks: [1, 1] },
    axe: { from: 0.45, blocks: [1, 1] },
    arrows: { from: 0.5, blocks: [2, 3] },
};
const HAZARD_SECTIONS = ['spinner', 'stomper', 'axe', 'arrows'];

/** The sections for a run at `d`: how many and which (hazards: none easy, up to two hard), shuffled, no repeats. */
function pickSections(d, rand) {
    const count = d < 0.2 ? 2 : d < 0.55 ? 3 : 4;
    const open = Object.entries(SECTIONS).filter(([, s]) => d >= s.from).map(([name]) => name);
    const hazards = open.filter(name => HAZARD_SECTIONS.includes(name));
    const plain = open.filter(name => !HAZARD_SECTIONS.includes(name));
    const most = d < 0.3 ? 0 : d < 0.65 ? 1 : 2;
    const pick = list => list.splice(Math.floor(rand() * list.length), 1)[0];
    const chosen = [];
    for (let i = 0; i < Math.min(most, hazards.length) && chosen.length < count - 1; i++) chosen.push(pick(hazards));
    while (chosen.length < count && plain.length) chosen.push(pick(plain));
    // (Easy: an island stretch first, a calm start.)
    for (let i = chosen.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [chosen[i], chosen[j]] = [chosen[j], chosen[i]]; }
    if (d < 0.3 && chosen.includes('islands')) chosen.sort((a, b) => (a === 'islands' ? -1 : b === 'islands' ? 1 : 0));
    // (Never a hazard first: the run's first steps are its warm-up.)
    for (let i = 0; i < chosen.length && HAZARD_SECTIONS.includes(chosen[0]); i++) chosen.push(chosen.shift());
    return chosen;
}

/** `entryX`: where the way in is across x (ENTRY_X after a turn; 0 after a straight corridor): the first block's there. */
function chunk(index, difficulty, seed = SEED, detours = DETOURS, withRamp = false, entryX = ENTRY_X) {
    const SEED = seed, DETOURS = detours;
    const rampRand = random(SEED * 1000 + index * 97 + 4241);
    const ramps = [];
    const rand = random(SEED * 1000 + index * 97 + 13);
    const d = difficulty;
    const dd = Math.min(d, 1);
    const start = { x: entryX, z: 1.8, w: 3.6, d: 3.2, top: 1, color: 'blue' };
    const blocks = [start];
    const movers = [];
    const gems = [];
    const hazards = { trampolines: [], spinners: [], stompers: [], axes: [], arrows: [] };
    let last = start;
    let colour = 1;
    const nextColour = () => COLORS[colour++ % COLORS.length];
    const wallX = w => HALF - w / 2 - WALL_CLEAR;
    /**
     * The next block of the way: `size` (w, d), its x aim, the gap and rise aimed at; fitted inside the walls, its rise
     * within reach (`reach`: the most it may rise), pulled in till the gap's within MAX_GAP; never over the one before.
     */
    const lay = ({ w, depth, x, gap, rise, reach = MAX_RISE, color = nextColour(), move = true }) => {
        w = round(clamp(w, 0.9, 6)); depth = round(clamp(depth, 0.9, 7));
        const top = round(clamp(last.top + clamp(rise, -0.9, reach), 0.6, 8));
        const next = { x: round(clamp(x, -wallX(w), wallX(w))), z: 0, w, d: depth, top, color };
        next.z = round(last.z + last.d / 2 + depth / 2 + clamp(gap, 0.4, MAX_GAP));
        while (gapBetween(last, next) > MAX_GAP && next.z > last.z + 0.5) next.z = round(next.z - 0.2);
        // (Still out of reach across: drawn in sideways too.)
        while (gapBetween(last, next) > MAX_GAP) next.x = round(next.x + Math.sign(last.x - next.x) * 0.2);
        // (Side by side after a big swing: never overlapping it.)
        // (Nor over any block laid before (the way crosses back over the room: a gem's block, say).)
        while ([...blocks, ...movers].some(b => crosses(area(b, 0.3), area(next)))) next.z = round(next.z + 0.2);
        // (Some move (harder: more): up and down, or side to side; not a hazard's block nor the first.)
        if (move && blocks.length > 1 && rand() < lerp(0, 0.3, dd)) {
            const axis = rand() < 0.5 ? 'y' : 'x';
            const room = HALF - next.w / 2 - WALL_CLEAR - Math.abs(next.x);
            movers.push({ ...next, axis, amount: round(axis === 'y' ? lerp(0.4, 0.8, dd) : clamp(lerp(0.8, 1.6, dd), 0.3, Math.max(0.3, room))),
                speed: round(lerp(0.6, 1.05, dd) * (0.85 + rand() * 0.3)) });
        } else blocks.push(next);
        last = next;
        return next;
    };
    /** Where a hit puts you back: the block before's top. */
    const back = b => [b.x, round(b.top), b.z];
    /**
     * Where the way's heading across the room: each section picks a side (the other side from where it is, now and then
     * the middle), its blocks drifting there by up to `amount` each (a little wobble): the way crosses the whole room, back
     * and forth, not a wiggle down one side.
     */
    let aim = 0;
    const swing = amount => last.x + clamp(aim - last.x, -amount, amount) + (rand() - 0.5) * 0.8;
    const sections = pickSections(d, rand);
    const target = round(lerp(20, 34, dd) + rand() * 4);
    for (const [k, name] of sections.entries()) {
        const [lo, hi] = SECTIONS[name].blocks;
        const count = lo + Math.floor(rand() * (hi - lo + 1));
        aim = rand() < 0.2 ? 0 : -(Math.sign(last.x) || (rand() < 0.5 ? -1 : 1)) * (3.2 + rand() * 2.4);
        // (The ramp, once, after the first section, when asked for.)
        if (withRamp && !ramps.length && k === 1 && !last.axis) {
            const run = round(lerp(7, 10, dd) + rampRand() * 1.5);
            const edge = HALF - RAMP.width / 2 - RAMP.rails - WALL_CLEAR;
            const x = round(clamp(last.x + (rampRand() * 2 - 1) * 1.2, -edge, edge));
            const fromZ = round(last.z + last.d / 2 + RAMP.gap);
            const fromTop = round(last.top + RAMP.onto);
            const toTop = round(Math.min(8, fromTop + lerp(1.8, 2.8, dd)));
            ramps.push({ x, width: RAMP.width, fromZ, toZ: round(fromZ + run), fromTop, toTop, foot: [last.x, last.top, last.z] });
            const landing = { x, z: round(fromZ + run + RAMP.landing / 2), w: RAMP.width, d: RAMP.landing, top: toTop, color: nextColour() };
            blocks.push(landing);
            last = landing;
        }
        for (let i = 0; i < count; i++) {
            // (Long enough: the rest of a plain section's blocks left out (a bounce's pair, a hazard's block kept whole).)
            if (i > 0 && last.z > target && !['bounce'].includes(name)) break;
            const before = last;
            switch (name) {
                case 'islands': {
                    const size = lerp(4.6, 3.4, dd) + rand() * 0.8;
                    lay({ w: size, depth: size - 0.4 + rand() * 0.8, x: swing(lerp(3, 4.5, dd)), gap: lerp(1.4, 2.1, dd) + rand() * 0.2, rise: rand() * 0.6 - 0.1 });
                    break;
                }
                case 'stones': {
                    const size = clamp(lerp(2.8, 1.5, dd) + (rand() - 0.5) * 0.5, 1.3, 3.4);
                    lay({ w: size, depth: size + (rand() - 0.5) * 0.4, x: swing(lerp(1.5, 4.2, dd)), gap: lerp(0.8, 2, dd) * (0.8 + rand() * 0.4),
                        rise: lerp(-0.15, -0.35, dd) + rand() * lerp(0.75, 1.3, dd) });
                    break;
                }
                case 'pillars': {
                    const size = lerp(1.9, 1.2, dd);
                    lay({ w: size, depth: size, x: swing(1.8), gap: lerp(0.7, 1.5, dd) + rand() * 0.3, rise: i % 3 === 2 ? -0.5 : lerp(0.6, 0.95, dd) });
                    break;
                }
                case 'beams': {
                    // (Along the room, then across it to the other side, and so on.)
                    const across = i % 2 === 1;
                    const thin = lerp(1.4, 1.05, dd), long = lerp(4.2, 5.5, dd);
                    const side = last.x > 0 ? -1 : 1;
                    lay({ w: across ? long : thin, depth: across ? thin : long, x: across ? last.x + side * (long / 2) : last.x + (rand() - 0.5),
                        gap: lerp(0.6, 1.4, dd), rise: rand() * 0.5, move: false });
                    break;
                }
                case 'ledges': {
                    const side = i === 0 ? (last.x >= 0 ? 1 : -1) : Math.sign(last.x) || 1;
                    const w = 1.7;
                    lay({ w, depth: lerp(2.8, 2, dd), x: side * wallX(w), gap: lerp(0.8, 1.6, dd), rise: lerp(0.5, 0.9, dd), move: false });
                    break;
                }
                case 'bounce': {
                    if (i === 0) {
                        const pad = lay({ w: 2.8, depth: 2.8, x: swing(2), gap: lerp(0.8, 1.4, dd), rise: rand() * 0.4, color: 'pink', move: false });
                        hazards.trampolines.push({ x: pad.x, z: pad.z, top: pad.top });
                    } else {
                        // (Up off the pad: higher than any jump, in the bounce's reach.)
                        lay({ w: 2.6, depth: 2.6, x: last.x + (rand() - 0.5) * 1.5, gap: 0.9, rise: TRAMPOLINE.height + TRAMPOLINE.reach - 0.4,
                            reach: TRAMPOLINE.height + TRAMPOLINE.reach - 0.35, color: 'purple', move: false });
                    }
                    break;
                }
                case 'spinner': {
                    const deck = lay({ w: 4.6, depth: 4.6, x: clamp(swing(2), -wallX(4.6), wallX(4.6)), gap: lerp(0.8, 1.3, dd), rise: rand() * 0.3, color: 'yellow', move: false });
                    hazards.spinners.push({ x: deck.x, z: deck.z, top: deck.top, armLength: 2.1, speed: round(lerp(0.9, 1.45, dd)) });
                    break;
                }
                case 'stomper': {
                    const block = lay({ w: 2.6, depth: 3.4, x: swing(2), gap: lerp(0.8, 1.3, dd), rise: rand() * 0.4, move: false });
                    hazards.stompers.push({ x: block.x, z: block.z, width: 2.2, depth: 2.2, top: block.top, phase: round(rand()), back: back(before) });
                    break;
                }
                case 'axe': {
                    const block = lay({ w: 2.2, depth: 4.2, x: swing(2), gap: lerp(0.8, 1.3, dd), rise: rand() * 0.3, move: false });
                    hazards.axes.push({ x: block.x, z: block.z, top: block.top, axis: 'x', phase: round(rand()), back: back(before) });
                    break;
                }
                case 'arrows': {
                    const block = lay({ w: 2.2, depth: 2.4, x: swing(3), gap: lerp(0.9, 1.6, dd), rise: rand() * 0.5 - 0.1, move: false });
                    if (i === 1) hazards.arrows.push({ at: [-7.8, round(block.top + 1.1), block.z], direction: 'x', range: 15.7,
                        period: round(lerp(4, 3.2, dd) + rand() * 0.6), offset: round(rand() * 2), back: back(before) });
                    break;
                }
            }
            // (A gem now and then off the way, a jump to the side: two at most.)
            const placed = blocks.at(-1);
            if (placed === last && gems.length < 2 && !['beams', 'ledges', 'spinner'].includes(name) && rand() < lerp(0.15, 0.25, dd)) {
                const side = last.x > 0 ? -1 : 1;
                const gx = clamp(last.x + side * (last.w / 2 + 1.1 + 0.9), -HALF + 1.4, HALF - 1.4);
                const gem = { x: round(gx), z: last.z, w: 1.8, d: 1.8, top: round(last.top + 0.6), color: 'purple', path: false };
                if (Math.abs(gem.x - last.x) > (gem.w + last.w) / 2 + 0.6 && [...blocks, ...movers].every(b => !crosses(area(b, 0.5), area(gem)))) {
                    blocks.push(gem);
                    gems.push([gem.x, round(gem.top + 1.1), gem.z]);
                }
            }
        }
        if (last.z > target && k >= 1) break;
    }
    // (The last block: a wide landing against the end wall, the way out's door over its middle (as the start's a wide
    // block at the way in): the goal, seen from the start.)
    const gap = clamp(lerp(0.6, 1.4, dd), 0.5, MAX_GAP);
    const from = last.z + last.d / 2 + gap;
    const LANDING = { w: 5.2, d: 3.6 };
    const length = round(Math.max(22, from + LANDING.d));
    const end = { x: round(clamp(last.x, -wallX(LANDING.w), wallX(LANDING.w))), z: round((from + length) / 2), w: LANDING.w, d: round(length - from), top: last.top, color: 'teal' };
    blocks.push(end);
    const run = { name: `RUN ${index + 1}`, entryX, difficulty: round(difficulty), length, start: start.top, end: end.top, exitX: end.x, blocks, movers, gems, sections };
    if (ramps.length) run.ramps = ramps;
    for (const [kind, list] of Object.entries(hazards)) if (list.length) run[kind] = list;
    // (The detour: its kind in turn (the other if there's no room for it); its key the last gem.)
    if (DETOURS.length) {
        const detourRand = random(SEED * 1000 + index * 97 + 7919);
        const kinds = [...DETOURS.slice(index % DETOURS.length), ...DETOURS.slice(0, index % DETOURS.length)];
        for (const kind of kinds) {
            const made = detour(kind, blocks, movers, length, detourRand, d, ramps);
            if (!made) continue;
            blocks.push(...made.blocks);
            if (made.trampolines) run.trampolines = [...(run.trampolines ?? []), ...made.trampolines];
            if (made.spinners) run.spinners = [...(run.spinners ?? []), ...made.spinners];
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
