// Chunk.ts: a generated run (game/chunks.ts, from tools/gen-chunks.mjs): its toy blocks, the moving ones, its gems; in at
// ENTRY_X, out through the end wall; a boulder ramp on the way in some. A detour (a trampoline up to a ledge, a spinner's platform) off the way to its key.

import * as THREE from 'three';
import { spinners, trampolines } from '../Traps';
import { ENTRY_X, TOYS, type Hazard, type WingKit, type WingResult } from '../Wing';
import { boulderRamp } from './BoulderRamp';
import type { ChunkDef } from './ChunkDef';

const color = (name: string): string => TOYS[name as keyof typeof TOYS] ?? TOYS.blue;

export function build(w: WingKit, chunk: ChunkDef): WingResult {
    w.walls(chunk.length, { end: chunk.exitX }, chunk.name);
    for (const block of chunk.blocks) {
        if (block.path === false) w.toy(block.x, block.z, block.w, block.d, block.top, color(block.color));
        else w.hop(block.x, block.z, block.w, block.d, block.top, color(block.color));
    }
    for (const mover of chunk.movers) {
        const { x, z, top, amount, speed, axis } = mover;
        const middle = top - 0.4;
        w.moving(new THREE.Vector3(mover.w, 0.8, mover.d), (t, out) => axis === 'y'
            ? out.set(x, middle + Math.sin(t * speed) * amount, z)
            : out.set(x + Math.sin(t * speed) * amount, middle, z));
    }
    for (const [x, y, z] of chunk.gems) w.gem(x, y, z);
    const hazards: Hazard[] = [];
    for (const { foot, ...ramp } of chunk.ramps ?? []) hazards.push(boulderRamp(w, ramp, foot));
    if (chunk.trampolines?.length) hazards.push(trampolines(w, chunk.trampolines));
    if (chunk.spinners?.length) hazards.push(spinners(w, chunk.spinners));
    w.decor('lamp_standing', 6.8, 0, 2);
    w.decor('pictureframe_large_A', -7.8, 3, chunk.length / 2, 1, false);
    const first = chunk.blocks[0];
    return { spawn: w.world(first?.x ?? ENTRY_X, first?.top ?? chunk.start, first?.z ?? 1.8), heading: w.heading(0), hazards };
}
