// SafeRoom.ts: a safe room between two runs: where the way turns (the only place it does). A wooden floor over the whole
// room (no lava to fall in), level with the way in (the room before's last top); stairs up the middle, `rise` high, to a
// landing across the far end; on the landing the trophy and the big checkpoint pad by the way out: on through the right
// wall at the far end (an L to the right), or back along the left wall on a raised walk to its doorway near the way in (an
// L to the left), or straight on through the end wall's middle. The rooms before and after can sit at other heights: the stairs make up the difference (the house
// climbs, room by room).

import * as THREE from 'three';
import { COLORS, DOOR, HALF, LEFT_DOOR, TOYS, type WingKit, type WingResult } from '../Wing';
import { SAFE_LENGTH, type SafeRoomDef } from './SafeRoomDef';

/** How long the stairs run (their steps share it), and the landing's start (along z). */
const STAIRS = { from: 4.6, length: 6.4, width: 3.4, colors: [TOYS.yellow, TOYS.blue] };

/**
 * No two safe rooms alike (picked by the wing's number, so the same room always looks the same): the stairs (one up the
 * middle, a grand wide one, or twin flights with a planter between), a nook of furniture against each side wall of the
 * floor below (a lounge, a library, a kitchenette, a store, a garden), windows high up, wall lamps, banners in the
 * room's colours by the picture, and a low rail along the landing's edge.
 */
type Stairs = 'middle' | 'wide' | 'twin';
type Nook = 'lounge' | 'library' | 'kitchen' | 'store' | 'garden';
const NOOKS: readonly Nook[] = ['lounge', 'library', 'kitchen', 'store', 'garden'];
/* (The furniture the nooks use is loaded with every safe room: House.ts SAFE_MODELS.) */
/** The floor below's nooks: along z from..to, against the side walls. */
const NOOK = { from: 5.7, to: 10.7 };

function hash(n: number): number {
    let h = (n * 2654435761) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    return (h ^ (h >>> 13)) >>> 0;
}

/** The lamps' glow, the windows' sky: shared. */
let glow: THREE.MeshStandardMaterial | undefined;
let sky: THREE.MeshStandardMaterial | undefined;

export function build(w: WingKit, def: SafeRoomDef): WingResult {
    const { floor, rise, turn } = def;
    const top = floor + rise;
    // (The way out's door stands on the landing.)
    w.sill = top;
    w.walls(SAFE_LENGTH, turn === 'none' ? false : turn === 'straight' ? { end: 0 } : turn, 'SAFE ROOM');
    const landingFrom = STAIRS.from + STAIRS.length;
    // (The floor, the way in's side of it.)
    w.path(w.entryFloor(0, HALF * 2, landingFrom, floor, def.entryX), floor);
    // (Its look: by its number. Twin flights don't fit beside the left turn's raised walk.)
    const seed = hash(w.wing);
    const styles: Stairs[] = turn === 'left' ? ['middle', 'wide'] : ['middle', 'wide', 'twin'];
    const stairs = styles[seed % styles.length];
    const flights: [number, number][] = stairs === 'twin' ? [[-3.2, 2.6], [3.2, 2.6]] : stairs === 'wide' ? [[0, 8]] : [[0, STAIRS.width]];
    // (The stairs: each step under 0.3 high, walked up.)
    const count = Math.max(1, Math.ceil(rise / 0.3));
    const run = STAIRS.length / count;
    const colors = stairs === 'wide' ? [w.theme.wainscot, COLORS.floor] : STAIRS.colors;
    for (const [x, width] of flights) {
        for (let i = 0; i < count; i++) {
            const stepTop = floor + rise * (i + 1) / count;
            w.path([w.block(x, STAIRS.from + run * (i + 0.5), width, run, stepTop, colors[i % 2])], stepTop);
        }
    }
    if (stairs === 'twin') {
        w.decor('pot_A', 0, floor, STAIRS.from + STAIRS.length / 2, 0);
        w.decor('cactus_medium_A', 0, floor + 0.45, STAIRS.from + STAIRS.length / 2, 0, false);
    }
    // (The landing across the far end.)
    w.path([w.block(0, (landingFrom + SAFE_LENGTH) / 2, HALF * 2, SAFE_LENGTH - landingFrom, top, COLORS.floor)], top);
    let spawn: THREE.Vector3, heading: number, pad: THREE.Vector2;
    if (turn === 'straight') {
        // (On through the end wall: the pad before its doorway, facing it.)
        pad = new THREE.Vector2(0, SAFE_LENGTH - 2.6);
        spawn = w.world(pad.x, top, pad.y);
        heading = w.heading(0);
    } else if (turn !== 'left') {
        const z = SAFE_LENGTH - (DOOR.from + DOOR.to) / 2;
        pad = new THREE.Vector2(4.4, z);
        spawn = w.world(pad.x, top, pad.y);
        heading = w.heading(Math.PI / 2);
    } else {
        // (The raised walk back along the left wall to the doorway.)
        const walkWidth = 3.4;
        w.path([w.block(-HALF + walkWidth / 2, (LEFT_DOOR.from - 0.4 + landingFrom) / 2, walkWidth, landingFrom - LEFT_DOOR.from + 0.4,
            top, COLORS.floor)], top);
        pad = new THREE.Vector2(-HALF + walkWidth / 2, (LEFT_DOOR.from + LEFT_DOOR.to) / 2);
        spawn = w.world(pad.x, top, pad.y);
        heading = w.heading(-Math.PI / 2);
    }
    // (The big checkpoint pad: seen only, a glowing ring on the floor.)
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.5, 40), new THREE.MeshBasicMaterial({
        color: '#ffd84a', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pad.x, top + 0.02, pad.y);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshBasicMaterial({
        color: '#ffb02e', transparent: true, opacity: 0.35, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(pad.x, top + 0.015, pad.y);
    ring.renderOrder = disc.renderOrder = 2;
    w.visual(disc);
    w.visual(ring);

    // (The rug (3 by 2) across the floor between the way in and the stairs: clear of the wall, not out through the doorway.)
    w.decor('rug_rectangle_A', 0, floor, 2.4, 0, false);
    w.decor('lamp_standing', HALF - 1, top, SAFE_LENGTH - 1);
    // (The picture on the end wall: not where the straight way on's door is.)
    if (turn !== 'straight') w.decor('pictureframe_large_A', 0, top + 3, SAFE_LENGTH - 0.05, 2, false);
    dress(w, floor, top, turn, flights, seed);
    // (The checkpoint's area: the whole landing, from just below its top step: a big target, never missed.)
    const gate = new THREE.Box3().setFromPoints([w.world(-HALF, top - 0.6, landingFrom - 0.8), w.world(HALF, top + 4, SAFE_LENGTH)]);
    // (Two stands on the landing, on the side away from the trophy and the way on: something to get in every safe room.)
    const side = turn === 'left' ? 5.2 : -5.2;
    const stands = [w.world(side, top, landingFrom + 1.8), w.world(side, top, landingFrom + 5)];
    const trophy = turn === 'straight' ? w.world(3.4, top, landingFrom + 2.8) : w.world(turn === 'right' ? 1 : -2.2, top, landingFrom + (turn === 'right' ? 4 : 2.8));
    return { trophy, spawn, heading, gate, stands };
}

/** The room's dressing: nooks, windows, lamps, banners, the landing's rail. */
function dress(w: WingKit, floor: number, top: number, turn: SafeRoomDef['turn'], flights: [number, number][], seed: number): void {
    const theme = w.theme;
    const landingFrom = STAIRS.from + STAIRS.length;
    // (The nooks: one each side (not the left under the left turn's raised walk), two different kinds.)
    const first = NOOKS[(seed >>> 3) % NOOKS.length];
    const second = NOOKS[((seed >>> 3) + 1 + ((seed >>> 7) % (NOOKS.length - 1))) % NOOKS.length];
    if (turn !== 'left') nook(w, -1, first, floor);
    nook(w, 1, second, floor);
    // (Windows high on the side walls (not where the left turn's door is), a soft sky in them.)
    sky ??= new THREE.MeshStandardMaterial({ color: '#cfeeff', emissive: '#8fd3ff', emissiveIntensity: 0.6, roughness: 0.3 });
    for (const sign of turn === 'left' ? [1] : [-1, 1]) {
        const x = sign * (HALF - 0.04), y = floor + 5.2, z = 7.8;
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.2, 2.6), sky);
        pane.position.set(x, y, z);
        w.visual(pane);
        for (const [h, d, dy, dz] of [[0.16, 2.9, 1.18, 0], [0.16, 2.9, -1.18, 0], [2.5, 0.16, 0, 1.38], [2.5, 0.16, 0, -1.38], [0.1, 2.6, 0, 0], [2.2, 0.1, 0, 0]]) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, d), w.kit.material(theme.wainscot));
            bar.position.set(x - sign * 0.04, y + dy, z + dz);
            w.visual(bar);
        }
    }
    // (Wall lamps: a glowing shade on a bracket, both side walls, over the floor below and over the landing.)
    glow ??= new THREE.MeshStandardMaterial({ color: '#ffe3a1', emissive: '#ffb347', emissiveIntensity: 1.1, roughness: 0.5 });
    for (const sign of [-1, 1]) for (const [z, y] of [[2.2, floor + 3.2], [SAFE_LENGTH - 1.1, top + 3]]) {
        if (turn === 'left' && sign < 0 && z < 9) continue;
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.12), w.kit.material('#3b3f47'));
        bracket.position.set(sign * (HALF - 0.2), y, z);
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.42, 12), glow);
        shade.position.set(sign * (HALF - 0.42), y + 0.2, z);
        w.visual(bracket);
        w.visual(shade);
    }
    // (Banners either side of the picture on the end wall (of the doorway, going straight on): the room's colours, a stripe.)
    for (const x of turn === 'straight' ? [-4.9, 4.9] : [-3.2, 3.2]) {
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 3.4, 0.05), w.kit.material(theme.wainscot));
        cloth.position.set(x, top + 3.4, SAFE_LENGTH - 0.06);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 0.06), w.kit.material(theme.line === theme.wall ? '#ffd34d' : theme.line));
        stripe.position.set(x, top + 3.4, SAFE_LENGTH - 0.07);
        const rod = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.1), w.kit.material('#c9a227'));
        rod.position.set(x, top + 5.15, SAFE_LENGTH - 0.1);
        w.visual(cloth);
        w.visual(stripe);
        w.visual(rod);
    }
    // (A low rail along the landing's edge, open where the stairs come up (and the left turn's walk joins).)
    const open: [number, number][] = flights.map(([x, width]) => [x - width / 2 - 0.1, x + width / 2 + 0.1]);
    if (turn === 'left') open.push([-HALF, -4.3]);
    open.sort((a, b) => a[0] - b[0]);
    let from = -HALF;
    const rail = (a: number, b: number) => {
        if (b - a < 0.3) return;
        w.block((a + b) / 2, landingFrom + 0.12, b - a, 0.2, 0.9, theme.wainscot, top);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.1, 0.32), w.kit.material('#c9a227'));
        cap.position.set((a + b) / 2, top + 0.95, landingFrom + 0.12);
        w.visual(cap);
    };
    for (const [a, b] of open) { rail(from, a); from = Math.max(from, b); }
    rail(from, HALF);
}

/** A nook of furniture against side wall `sign` (-1: left, 1: right) of the floor below, facing the room. */
function nook(w: WingKit, sign: number, kind: Nook, floor: number): void {
    const turns = sign < 0 ? 1 : 3;
    const wall = (depth: number) => sign * (HALF - depth / 2 - 0.08);
    const mid = (NOOK.from + NOOK.to) / 2;
    switch (kind) {
        case 'lounge':
            w.decor('couch', wall(1.6), floor, mid, turns);
            w.decor('table_low', wall(1.6) - sign * 1.9, floor, mid, turns);
            w.decor('rug_rectangle_A', wall(1.6) - sign * 1.6, floor, mid, turns, false);
            break;
        case 'library':
            w.decor('cabinet_medium_decorated', wall(1), floor, NOOK.from + 1, turns);
            w.decor('cabinet_medium_decorated', wall(1), floor, NOOK.from + 3.1, turns);
            w.decor('book_set', wall(1), floor + 2.07, NOOK.from + 1, turns, false);
            w.decor('desk', wall(1.5) - sign * 1.4, floor, NOOK.to - 0.9, turns === 1 ? 0 : 2);
            w.decor('chair_desk_A', wall(1.5) - sign * 1.4, floor, NOOK.to - 2.1, turns === 1 ? 0 : 2);
            break;
        case 'kitchen':
            w.decor('kitchencounter_straight_A', wall(2), floor, NOOK.from + 1, turns);
            w.decor('kitchencounter_sink', wall(2), floor, NOOK.from + 3, turns);
            w.decor('chair_stool', wall(2) - sign * 1.6, floor, NOOK.from + 1, 0);
            w.decor('chair_stool', wall(2) - sign * 1.6, floor, NOOK.from + 3, 0);
            break;
        case 'store':
            w.decor('crate', wall(2), floor, NOOK.from + 1.1, turns);
            w.decor('crate', wall(2), floor + 0.8, NOOK.from + 1.1, turns + 1);
            w.decor('crate', wall(2), floor, NOOK.from + 3.3, turns);
            w.decor('pot_A', wall(1) - sign * 1.8, floor, NOOK.from + 2.2, 0);
            break;
        case 'garden':
            w.decor('cactus_medium_A', wall(1), floor, NOOK.from + 0.6, 0);
            w.decor('cactus_medium_A', wall(1), floor, NOOK.to - 0.6, 0);
            w.decor('armchair', wall(1.6), floor, mid, turns);
            w.decor('table_small', wall(1.6), floor, mid + 1.5, 0);
            w.decor('pot_A', wall(1.4), floor, mid - 1.6, turns);
            break;
    }
}
