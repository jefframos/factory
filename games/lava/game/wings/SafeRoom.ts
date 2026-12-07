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
const STAIRS = { from: 2.2, length: 6.4, width: 3.4, colors: [TOYS.yellow, TOYS.blue] };

export function build(w: WingKit, def: SafeRoomDef): WingResult {
    const { floor, rise, turn } = def;
    const top = floor + rise;
    w.walls(SAFE_LENGTH, turn === 'none' ? false : turn === 'straight' ? { end: 0 } : turn, 'SAFE ROOM');
    const landingFrom = STAIRS.from + STAIRS.length;
    // (The floor, the way in's side of it.)
    w.path(w.entryFloor(0, HALF * 2, landingFrom, floor, def.entryX), floor);
    // (The stairs: each step under 0.3 high, walked up.)
    const count = Math.max(1, Math.ceil(rise / 0.3));
    const run = STAIRS.length / count;
    for (let i = 0; i < count; i++) {
        const stepTop = floor + rise * (i + 1) / count;
        w.path([w.block(0, STAIRS.from + run * (i + 0.5), STAIRS.width, run, stepTop, STAIRS.colors[i % 2])], stepTop);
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

    w.decor('rug_rectangle_A', 0, floor, 1.2, 1, false);
    w.decor('lamp_standing', HALF - 1, top, SAFE_LENGTH - 1);
    w.decor('lamp_standing', -HALF + 1, floor, 1);
    w.decor('pictureframe_large_A', 0, top + 3, SAFE_LENGTH - 0.05, 2, false);
    // (The checkpoint's area: the whole landing, from just below its top step: a big target, never missed.)
    const gate = new THREE.Box3().setFromPoints([w.world(-HALF, top - 0.6, landingFrom - 0.8), w.world(HALF, top + 4, SAFE_LENGTH)]);
    // (Two stands on the landing, on the side away from the trophy and the way on: something to get in every safe room.)
    const side = turn === 'left' ? 5.2 : -5.2;
    const stands = [w.world(side, top, landingFrom + 1.8), w.world(side, top, landingFrom + 5)];
    const trophy = turn === 'straight' ? w.world(3.4, top, 11.4) : w.world(turn === 'right' ? 1 : -2.2, top, turn === 'right' ? 12.6 : 11.4);
    return { trophy, spawn, heading, gate, stands };
}
