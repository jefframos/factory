// build-climb.mjs: the MVP climb (levels/climb.json), laid out by numbers so every jump is one the bike makes:
//
//   the hub (the spawn, the bike) on a flat city plaza in front of a skyscraper → four laps of floating decks round
//   it up to its roof (the first area: lap 1 no jumping, lap 2 jumps, lap 3 a rail, lap 4 the double jump) → from the
//   roof on up, a tower of decks winding up in a square spiral (ramps, bumps, kickers, trampolines, rails, loops, jump
//   gaps) → the finish at the top ("space").
//
// Run once to make the level; from then on edit it in the level editor (npm run editor with GAME=bike). Running it again
// would throw those edits away, so it refuses to write over the level without --force.
//
//   node games/bike/tools/build-climb.mjs [--force]
//
// The numbers (the bike: games/character/vehicles/vehicles.json's stunt-bike: 13 m/s, crash landing 15 m/s; its jump the
// game's (game/BikeConfig JUMP): 9 m/s, 2 m high, a second as strong in the air; gravity 20 m/s²):
// - the first turn of the tower needs no jumping (ramps, bumps, a trampoline, a boosted kicker: gas and steering);
//   jumping comes in on the second, the double jump on the third.
// - kicker 2 high over 4 (26.6°) hit at ~15 m/s (its boost pad's 18 faded): lands well on, 1 m up over a gap of 5.
// - hop gap: `gap` 3-5 m, up to 1.5 m up: a jump at the edge at 13 m/s is 2 m up 0.45 s / 5.9 m on; not jumping, it
//   drops 1 m in those 4 m: into the next deck's face.
// - double jump gap: 9 m, 2.5 m up: over a single jump's 2 m; jumping again by its top clears it with ~1 m to spare.
// - trampoline (13 m/s up; 16 held): from 6 m on (its centre to the next deck's face) it clears a 3.5 m rise at 7-13 m/s;
//   landing it comes down at 12 m/s at most (under the 15 that crashes).
// - ramps up: 4 over 9 (24°), well under the 48° the mesh ground takes.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'levels', 'climb.json');
if (fs.existsSync(OUT) && !process.argv.includes('--force')) {
    console.error(`${path.relative(process.cwd(), OUT)} is there already (maybe edited since): --force to write over it.`);
    process.exit(1);
}

const r2 = (v) => Math.round(v * 100) / 100;

// ---------------------------------------------------------------- the city
// (Kenney's City Kit Commercial (CC0): games/bike/assets/models/city; all at one scale (a unit ~13 m). The game loads
// them (`props`: city/<model>.glb, each solid as its bounds; character/level/PropFit.ts).)
const CITY_SCALE = 12.9;
/** The skyscraper (its footprint 1.3 x 1.4 units, 5.5 high) the first area winds round, at the middle. */
const TOWER = { model: 'building-skyscraper-d', x: 0, z: 0, w: 1.3 * CITY_SCALE, d: 1.4 * CITY_SCALE, h: 5.5 * CITY_SCALE };
/** The way round it: corner decks' middles at (±RING, ±RING); a side's pieces fill the 2 RING - 10 between corners. */
const RING = 20;
const SIDE = 2 * RING - 10;

const level = {
    version: 1, name: 'climb',
    ground: { size: 900, color: '#9aa3ad', grid: false, x: 0, z: 0 },
    blocks: [], stairs: [], signs: [], ladders: [], movers: [], markers: [],
    pools: [], traps: [], ramps: [], bumps: [], loops: [], terrains: [], rails: [], boosts: [], grass: [],
    props: [],
};

// The hub: a plaza in front of the tower (its west side: the way round starts there, going +z), the bike on it.
const SPAWN = { x: -RING, z: -48 };
level.markers.push({ kind: 'spawn', x: SPAWN.x, y: 0, z: SPAWN.z, turns: 0 });
level.markers.push({ kind: 'vehicle', model: 'stunt-bike', x: SPAWN.x, y: 0, z: SPAWN.z, turns: 0 });
level.blocks.push({ x: -8, z: -40, w: 44, d: 26, h: 0.1, color: '#d9d4c7' });
for (const dz of [-2, 4]) level.bumps.push({ x: -2, z: -42 + dz, w: 6, length: 2.2, height: 0.3, turns: 0, base: 0.1 });
// (A sign's face is its +z side: turned half round, it faces the way ridden toward it.)
level.signs.push({ text: 'RIDE ROUND THE TOWER TO THE ROOF!', x: SPAWN.x, y: 4.6, z: -36, rotation: r2(Math.PI) });
// (The city round: other buildings, well out of the way round, none on the plaza's side.)
const BACKDROP = [
    ['building-skyscraper-a', 58, -10, 0], ['building-skyscraper-b', 62, 34, 1], ['building-skyscraper-c', 20, 66, 2],
    ['building-skyscraper-e', -30, 62, 3], ['building-n', -66, 20, 1], ['building-l', -64, -16, 0], ['building-m', 40, -58, 2],
    ['building-i', 76, 70, 0], ['building-j', -78, 60, 1], ['building-skyscraper-b', -24, 96, 0], ['building-skyscraper-a', 92, 4, 3],
    ['building-l', 30, 104, 1], ['building-m', -96, -30, 0], ['building-n', 70, -40, 3], ['building-j', -50, -70, 2],
];
for (const [model, x, z, turns] of BACKDROP) level.props.push({ model: `city/${model}.glb`, x, z, scale: CITY_SCALE, rotationY: turns * Math.PI / 2 });

// ---------------------------------------------------------------- the tower
// A cursor along the way: where it is (x, z), its deck's height (y), the way it goes (quarter turns: 0 +z, 1 +x...).
const DECK = { w: 8, thick: 1.2 };
// (Lava's toy blocks: its colours (lava/game/Wing.ts TOYS), rounded edges.)
const COLORS = ['#3a86ff', '#2ec27e', '#8f5bff', '#ffc93c', '#ff5fa2', '#1fc8d6'];
const ROUND = 0.3;
/** A colour lightened `k` of the way to white (a ramp: its deck's colour, lighter). */
const tint = (hex, k = 0.45) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('');
let colorIndex = 0;
const cur = { x: 0, z: 0, y: 0, turns: 0 };
const dir = (turns) => [[0, 1], [1, 0], [0, -1], [-1, 0]][((turns % 4) + 4) % 4];
/** A world point `u` along the way and `v` across it (+ to the right of +u... any side: v is symmetric here) from the cursor. */
const at = (u, v = 0) => {
    const [dx, dz] = dir(cur.turns);
    // (Across: the way turned a quarter.)
    const [ax, az] = dir(cur.turns + 1);
    return { x: cur.x + dx * u + ax * v, z: cur.z + dz * u + az * v };
};
/** An axis-aligned box from u0..u1 along the way, `w` across, its top at `top`, `thick` deep (base 0: a pillar). */
const deck = (u0, u1, { w = DECK.w, top = cur.y, thick = DECK.thick, color = COLORS[colorIndex % COLORS.length] } = {}) => {
    const a = at(u0, -w / 2), b = at(u1, w / 2);
    const base = Math.max(0, top - thick);
    level.blocks.push({ x: r2((a.x + b.x) / 2), z: r2((a.z + b.z) / 2), w: r2(Math.abs(b.x - a.x)), d: r2(Math.abs(b.z - a.z)),
        h: r2(top - base), ...(base > 0 ? { base: r2(base) } : {}), color, round: ROUND });
};
/** Each piece's start (for tests: PIECES=<file> writes them): its kind, where, the way, its deck's height. */
const pieces = [];
/** Hazard stripes across the end of the deck just laid (a jump's take-off: jump here): its `warning` edge, the way on. */
const stripes = () => { level.blocks[level.blocks.length - 1].warning = ['s', 'e', 'n', 'w'][cur.turns % 4]; };
const mark = (kind, extra = {}) => pieces.push({ kind, x: r2(cur.x), y: r2(cur.y), z: r2(cur.z), turns: cur.turns % 4, ...extra });
const advance = (u) => { const p = at(u); cur.x = p.x; cur.z = p.z; };
const checkpoint = (u) => { const p = at(u); level.markers.push({ kind: 'checkpoint', x: r2(p.x), y: r2(cur.y), z: r2(p.z), turns: cur.turns % 4 }); };
const sign = (text, u, v = 0, up = 3.8) => { const p = at(u, v); level.signs.push({ text, x: r2(p.x), y: r2(cur.y + up), z: r2(p.z), rotation: r2(cur.turns * Math.PI / 2 + Math.PI) }); };

// Pieces (each from the cursor, along the way; the cursor ends at its far end).
/** A plain deck `len` long; `extras(u0)` adds things on it. */
const flat = (len, extras) => { deck(0, len); extras?.(); advance(len); };
/** A ramp up `rise` over `len` (a deck under it), then the deck goes on that much higher. */
const rampUp = (rise = 4, len = 9) => {
    mark('ramp');
    deck(0, len);
    const m = at(len / 2);
    // (No back wall: it runs straight on into the next deck, as high as its top.)
    level.ramps.push({ x: r2(m.x), z: r2(m.z), w: DECK.w, length: len, height: rise, turns: cur.turns % 4, base: r2(cur.y), back: false, color: tint(COLORS[colorIndex % COLORS.length]) });
    advance(len);
    cur.y += rise;
};
/** Speed bumps on a deck: `count` across the way, `gap` apart. */
const bumps = (count = 3, gap = 4) => {
    mark('bumps');
    const len = count * gap + 4;
    deck(0, len);
    for (let i = 0; i < count; i++) {
        const p = at(3 + i * gap);
        level.bumps.push({ x: r2(p.x), z: r2(p.z), w: DECK.w - 1, length: 2.2, height: 0.32, turns: cur.turns % 4, base: r2(cur.y) });
    }
    advance(len);
};
/** A boosted kicker over a `gap`, landing `rise` up (see the top: the numbers). */
const kicker = (gap = 5, rise = 1, land = 16) => {
    mark('kicker');
    const run = 12;
    deck(0, run);
    const pad = at(run - 7.5);
    level.boosts.push({ x: r2(pad.x), z: r2(pad.z), w: 3, length: 3, turns: cur.turns % 4, speed: 18, base: r2(cur.y) });
    const k = at(run - 2);
    level.ramps.push({ x: r2(k.x), z: r2(k.z), w: 4, length: 4, height: 2, turns: cur.turns % 4, base: r2(cur.y), color: '#ff5d5d' });
    sign('JUMP!', run - 6, 0, 3.2);
    advance(run + gap);
    cur.y += rise;
    colorIndex++;
    deck(0, land);
    advance(land);
};
/** A trampoline sunk in a deck (its top 0.30 over it: ridden onto), the next deck `rise` up from 6 m past it. */
const trampoline = (rise = 3.5, land = 20) => {
    mark('trampoline');
    deck(0, 9);
    const p = at(3);
    level.traps.push({ kind: 'trampoline', x: r2(p.x), z: r2(p.z), base: r2(cur.y - 0.25), bounce: 13 });
    sign('BOUNCE UP!', 3, 0, 4.2);
    advance(9);
    cur.y += rise;
    colorIndex++;
    deck(0, land);
    advance(land);
};
/** A jump over a `gap` (the hop: SPACE / JUMP), the deck after `rise` up; `run` the deck to it. */
const hopGap = (gap = 4, rise = 1, run = 12, text = 'JUMP!', land = 10) => {
    mark('hop', { run });
    deck(0, run);
    stripes();
    sign(text, run - 4, 0, 3.4);
    advance(run + gap);
    cur.y += rise;
    colorIndex++;
    deck(0, land);
    advance(land);
};
/** A gap only a double jump makes (jump, then again in the air). */
const doubleGap = (gap = 9, rise = 2.5, run = 14, land = 12) => {
    mark('double', { run });
    deck(0, run);
    stripes();
    sign('DOUBLE JUMP!', run - 5, 0, 3.6);
    advance(run + gap);
    cur.y += rise;
    colorIndex++;
    deck(0, land);
    advance(land);
};
/** A rail over a `gap` (hop onto it), the deck after `rise` up. */
const rail = (gap = 10, rise = 1, land = 12) => {
    mark('rail');
    deck(0, 8);
    const from = at(8 + 1.2), to = at(8 + gap + 3);
    level.rails.push({ points: [{ x: r2(from.x), y: r2(cur.y + 0.55), z: r2(from.z) }, { x: r2(to.x), y: r2(cur.y + rise + 0.55), z: r2(to.z) }], posts: false, color: '#c0c7d1' });
    sign('HOP ONTO THE RAIL!', 3, 0, 3.4);
    advance(8 + gap);
    cur.y += rise;
    colorIndex++;
    deck(0, land);
    advance(land);
};
/** A loop on a wide deck (its own boost pad on the way in). */
const LOOP_V = Number(process.env.LOOP_V ?? 0);
const loop = () => {
    mark('loop');
    const len = 34;
    deck(0, len, { w: 16 });
    const p = at(8, LOOP_V);
    level.loops.push({ x: r2(p.x), z: r2(p.z), radius: 5, w: 5, shift: 5, turns: cur.turns % 4, base: r2(cur.y) });
    sign('LOOP!', 4, LOOP_V, 3.6);
    advance(len);
};
/** A square corner: a deck `size` across, then the way turns a quarter (to +turns). */
const corner = (size = 10, withCheckpoint = false) => {
    deck(0, size, { w: size });
    const middle = at(size / 2);
    if (withCheckpoint) { cur.x = middle.x; cur.z = middle.z; cur.turns++; checkpoint(0); cur.turns--; }
    cur.x = middle.x; cur.z = middle.z;
    cur.turns++;
    advance(size / 2);
    colorIndex++;
};

/** One side of a lap round the tower: its pieces, then a plain deck to its end (SIDE long in all). */
const side = (build) => {
    const from = { x: cur.x, z: cur.z };
    build();
    const used = Math.hypot(cur.x - from.x, cur.z - from.z);
    if (used > SIDE + 0.01) throw new Error(`A side of the tower's way is ${used.toFixed(1)} m: over its ${SIDE}`);
    if (used < SIDE - 0.01) flat(SIDE - used);
};

// The first area: round the tower. The start: a corner pad on the ground at its south-west corner (come at from the -x side: it turns the way to +z).
cur.x = -RING + 5; cur.z = -RING; cur.turns = 3; cur.y = 0.12;
const LAPS = [
    // (No jumping: gas and steering.)
    ['ROUND THE TOWER', [
        () => { rampUp(); bumps(2, 4); },
        () => trampoline(3.5, 18),
        () => { rampUp(); rampUp(); },
        () => kicker(4, 1, 12),
    ]],
    // (Jumping: a small first one, then a bigger.)
    ['NOW JUMP!', [
        () => { rampUp(); hopGap(3, 0.5, 8, 'JUMP! (SPACE)', 8); },
        () => hopGap(4, 1, 14, 'JUMP!', 10),
        () => trampoline(3.5, 18),
        () => { rampUp(); rampUp(); },
    ]],
    // (A rail; a jump up.)
    ['RAILS', [
        () => rail(8, 1, 12),
        () => { rampUp(); hopGap(4, 1.5, 8, 'JUMP!', 8); },
        () => { rampUp(); rampUp(); },
        () => kicker(4, 1, 12),
    ]],
    // (The double jump; the last side only to the middle of the front, where the way turns in onto the roof.)
    ['DOUBLE JUMP', [
        () => doubleGap(9, 2.5, 12, 8),
        () => { rampUp(); rampUp(); },
        () => { trampoline(3.5, 9); rampUp(); },
    ]],
];
for (const [lap, [name, sides]] of LAPS.entries()) {
    sides.forEach((build, index) => {
        // (Its corner first: the start's on the ground; each lap's first a checkpoint, and halfway round.)
        corner(10, lap > 0 && index % 2 === 0);
        if (index === 0) sign(name, 2, 0, 4.6);
        side(build);
    });
}
// (The front, to its middle: a ramp up to the roof's height, a corner there turning in, a bridge onto the roof.)
corner(10);
rampUp(4, 9);
flat(SIDE / 2 - 5 - 9);
corner(10, true);
const roof = cur.y;
// (The tower: as high as the roof deck, its top 0.1 under it; the deck over the roof, most of it.)
const towerScale = (roof - 0.1) / 5.5;
level.props.push({ model: `city/${TOWER.model}.glb`, x: TOWER.x, z: TOWER.z, scale: r2(towerScale) });
const half = { x: 1.3 * towerScale / 2, z: 1.4 * towerScale / 2 };
const bridge = Math.abs(cur.z - TOWER.z) - half.z + 0.6;
flat(bridge);
const pad = { w: r2(half.x * 2 * 0.94), d: r2(half.z * 2 * 0.94) };
level.blocks.push({ x: TOWER.x, z: TOWER.z, w: pad.w, d: pad.d, h: 0.6, base: r2(roof - 0.6), color: '#2b2f3a', round: 0.2 });
// (An H on it: a helipad.)
for (const [x, z, w, d] of [[-2, 0, 0.8, 5], [2, 0, 0.8, 5], [0, 0, 3.2, 0.8]]) level.blocks.push({ x, z, w, d, h: 0.04, base: r2(roof - 0.02), color: '#ffd23f', ledge: false });
level.markers.push({ kind: 'checkpoint', x: TOWER.x, y: r2(roof), z: TOWER.z - 4, turns: 0 });
level.signs.push({ text: 'THE ROOF!  NOW UP TO SPACE', x: TOWER.x, y: r2(roof + 5), z: TOWER.z, rotation: r2(Math.PI) });
console.log(`tower: roof ${roof.toFixed(1)} m (scale ${towerScale.toFixed(2)}), ${half.x.toFixed(1)} x ${half.z.toFixed(1)} half`);

// From the roof on up: the sky tower, from its far edge, going +z.
cur.x = TOWER.x; cur.z = TOWER.z + pad.d / 2; cur.turns = 0;
colorIndex++;
const SECTIONS = [
    ['JUMP TOWN', () => { rampUp(); hopGap(4, 1); corner(10); loop(); hopGap(4, 1); corner(10, true); trampoline(); rampUp(); corner(10); kicker(); corner(10, true); }],
    ['HIGH SKY', () => { rampUp(); hopGap(4, 1); corner(10); doubleGap(); corner(10, true); rail(10, 1); rampUp(); corner(10); trampoline(); hopGap(5, 1.5); corner(10, true); }],
    ['EDGE OF SPACE', () => { rampUp(); doubleGap(); corner(10); kicker(); hopGap(5, 1.5); corner(10, true); loop(); corner(10); rail(); doubleGap(9, 2.5); rampUp(); }],
];
for (const [name, build] of SECTIONS) {
    sign(name, 2, 0, 4.6);
    build();
}
// The top: a last boosted ramp up onto the finish deck.
rampUp(4, 9);
flat(20, () => {
    const p = at(12);
    level.markers.push({ kind: 'finish', x: r2(p.x), y: r2(cur.y), z: r2(p.z), turns: cur.turns % 4 });
    sign('SPACE!', 12, 0, 5.5);
});
console.log(`top: ${cur.y.toFixed(1)} m; ${level.blocks.length} blocks, ${level.ramps.length} ramps, ${level.markers.filter((m) => m.kind === 'checkpoint').length} checkpoints`);

if (process.env.PIECES) fs.writeFileSync(process.env.PIECES, JSON.stringify(pieces));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(level, null, 2)}\n`);
console.log(`wrote ${path.relative(process.cwd(), OUT)}`);
