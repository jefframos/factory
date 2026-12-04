// Playroom.ts: the last wing downstairs. In from the left onto a big toy block, then blocks stepping down to the right, toy
// stairs up to the teal block at the ramp's foot; a jump over the gap onto the ramp, boulders dropping out of a hole in the
// ceiling and rolling down it; the summit on top, and over on the yellow block the trophy. Then on along a ledge to a
// doorway high in the left wall: the corridor and the stairs up to the next floor (UPSTAIRS), shut till the attic's built. The other way: a tall purple tower to climb (a gem), down
// a line of blocks, then (no boulders) blocks stepping up the left side to the yellow one.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Boulders, type Ramp } from '../Boulders';
import { COLORS, CEILING, HALF, TOYS, WALL, ENTRY_X, type WingKit, type WingResult } from '../Wing';
import { UPSTAIRS } from '../House';

const LENGTH = 36;
const RAMP: Ramp = { x: 3.8, width: 4.4, fromZ: 22.2, toZ: 32.4, fromTop: 3.1, toTop: 5.5 };

export function build(w: WingKit): WingResult {
    const hole = UPSTAIRS.hole;
    const sides = { from: hole.z - hole.width / 2, to: hole.z + hole.width / 2 };
    w.walls(LENGTH, false, 'PLAYROOM', { hole: { ...sides, bottom: hole.sill, top: hole.sill + hole.height } });
    w.hop(ENTRY_X, 2, 4.4, 3, 4.2, TOYS.blue, true);
    w.hop(-0.6, 5.6, 2.2, 2.2, 3.2, TOYS.yellow, true);
    w.hop(2.4, 8.2, 2.2, 2.2, 2.2, TOYS.pink);
    w.hop(5, 11, 2.4, 2.4, 1.2, TOYS.green);
    // (Toy stairs up, each step low enough to walk.)
    w.stairs(5, 12.2, 5, 2.4, 0.34, 1, TOYS.purple, 1.2);
    w.hop(3.8, 18.8, 4.8, 3.2, 2.9, TOYS.teal);
    w.cluster(5, 2.9, 14.7, 3, false);

    // ---- the ramp: steps under it (each a hair, so it walks like a slope), a slab on them, rails and legs to see ----
    const count = 24;
    const run = (RAMP.toZ - RAMP.fromZ) / count;
    const rise = (RAMP.toTop - RAMP.fromTop) / count;
    const steps = [];
    for (let i = 0; i < count; i++) steps.push(w.hidden(RAMP.x, RAMP.fromZ + run * (i + 0.5), RAMP.width, run, RAMP.fromTop + rise * (i + 0.5)));
    const topAt = (z: number) => RAMP.fromTop + THREE.MathUtils.clamp((z - RAMP.fromZ) / (RAMP.toZ - RAMP.fromZ), 0, 1) * (RAMP.toTop - RAMP.fromTop);
    w.path(steps, (RAMP.fromTop + RAMP.toTop) / 2, (x, z) => topAt(w.local(x, z).y));
    w.arc();
    const slabLength = Math.hypot(RAMP.toZ - RAMP.fromZ, RAMP.toTop - RAMP.fromTop);
    const slope = Math.atan2(RAMP.toTop - RAMP.fromTop, RAMP.toZ - RAMP.fromZ);
    const middle = { y: (RAMP.fromTop + RAMP.toTop) / 2, z: (RAMP.fromZ + RAMP.toZ) / 2 };
    const slab = new THREE.Mesh(new THREE.BoxGeometry(RAMP.width, 0.35, slabLength), w.kit.material(TOYS.teal));
    slab.position.set(RAMP.x, middle.y - 0.175, middle.z);
    slab.rotation.x = -slope;
    slab.castShadow = slab.receiveShadow = true;
    w.visual(slab);
    for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.3, slabLength, 2, 0.08), w.kit.material(TOYS.yellow));
        rail.position.set(RAMP.x + side * (RAMP.width / 2 + 0.11), middle.y + 0.05, middle.z);
        rail.rotation.x = -slope;
        w.visual(rail);
    }
    for (const z of [25, 30]) {
        const height = topAt(z) - 0.3;
        const leg = new THREE.Mesh(new RoundedBoxGeometry(1.2, height, 1.2, 2, 0.2), w.kit.material(TOYS.yellow));
        leg.position.set(RAMP.x, height / 2, z);
        leg.castShadow = true;
        w.visual(leg);
    }
    // (Coins up the ramp's sides: in the boulders' way.)
    [25, 28, 31].forEach((z, i) => w.coin(RAMP.x + (i === 1 ? 1.5 : -1.5), topAt(z) + 0.95, z));
    const boulders = new Boulders(RAMP, w.frame, w.world(3.8, 2.9, 18.8));

    // ---- the summit, and over on the yellow block the gold trophy and the way home ----
    w.hop(RAMP.x, 34, 4.4, 3.2, 5.5, TOYS.purple);
    w.hop(-0.6, 33.8, 3.2, 3.2, 5.5, TOYS.yellow, true);
    w.gem(RAMP.x, 7.1, 34);

    // (The other way: off the landing, climb the purple tower (a gem), then down a line of blocks to the teal one.)
    w.toy(-6, 5, 2.2, 2.2, 5.6, TOYS.purple);
    w.gem(-6, 7.2, 5);
    w.toy(-5.8, 9, 2, 2, 3, TOYS.green);
    w.toy(-4.8, 12.6, 2, 2, 2.4, TOYS.pink);
    w.toy(-2.2, 15.6, 2, 2, 2.6, TOYS.blue);
    w.toy(-0.2, 18.6, 2, 2, 2.8, TOYS.yellow);
    w.cluster(-5.8, 3, 9, 2, false);
    w.cluster(-2.2, 2.6, 15.6, 2);
    w.cluster(-0.2, 2.8, 18.6, 2, false);
    // (Up the left side, each a jump higher, to the trophy's block: the long way round the boulders.)
    w.toy(-2.6, 21.6, 2.2, 2.2, 3.5, TOYS.green);
    w.toy(-5.2, 24.4, 2.2, 2.2, 4.2, TOYS.blue);
    w.toy(-5.2, 27.8, 2.2, 2.2, 4.9, TOYS.pink);
    const nearHole = w.toy(-3.2, 31, 2.2, 2, 5.5, TOYS.teal);
    w.cluster(-5.2, 4.2, 24.4, 2, false);
    w.gem(-5.2, 6.3, 27.8);

    w.decor('lamp_standing', 7, 0, 10);
    w.decor('pictureframe_large_A', 7.8, 3, 20, 3, false);
    w.decor('pictureframe_large_A', 0, 3.5, LENGTH - 0.05, 2, false);
    // ---- upstairs: off the trophy's block onto the teal one, along a ledge into the doorway, the corridor's stairs ----
    w.path([nearHole], hole.sill);
    const inside = -HALF, outside = -HALF - WALL, end = outside - UPSTAIRS.length;
    // (The ledge: from the wall to the teal block (its edge at x -4.3).)
    w.hop((inside - 4.3) / 2, hole.z, -4.3 - inside, 2.4, hole.sill, TOYS.purple);
    const corridor = (from: number, to: number, top: number) =>
        w.path([w.block((from + to) / 2, hole.z, from - to, hole.width, top, COLORS.floor)], top);
    corridor(inside, outside - UPSTAIRS.flat, hole.sill);
    const stepRise = (UPSTAIRS.landing - hole.sill) / UPSTAIRS.steps;
    let at = outside - UPSTAIRS.flat;
    for (let i = 0; i < UPSTAIRS.steps; i++, at -= UPSTAIRS.run) corridor(at, at - UPSTAIRS.run, hole.sill + stepRise * (i + 1));
    // (The landing runs on through the attic's wall, into its doorway.)
    corridor(at, end, UPSTAIRS.landing);
    for (const z of [sides.from - WALL / 2, sides.to + WALL / 2]) w.shell((outside + end) / 2, z, outside - end, WALL, 14, COLORS.wall);
    w.shell((outside + end) / 2, hole.z, outside - end, hole.width + WALL * 2, 0.3, COLORS.ceiling, UPSTAIRS.landing + 4.5).name = CEILING;
    w.cluster((outside + end) / 2, (hole.sill + UPSTAIRS.landing) / 2, hole.z, 3);
    const door = w.door(-HALF - WALL / 2, hole.z, WALL * 0.8, hole.width, hole.height, hole.sill);

    return { trophy: w.world(-1.2, 5.5, 33.2), spawn: w.world(-1, 5.5, 33.8), heading: w.heading(Math.PI),
        hazards: [boulders], door };
}
